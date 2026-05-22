import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BudgetPayment } from '../../database/entities/budget-payment.entity';
import { Budget } from '../../database/entities/budget.entity';
import { PIX_GATEWAY, PixGateway } from './pix-gateway.interface';

@Injectable()
export class PixService {
  private readonly logger = new Logger(PixService.name);

  constructor(
    @InjectRepository(BudgetPayment)
    private readonly paymentRepo: Repository<BudgetPayment>,
    @InjectRepository(Budget)
    private readonly budgetRepo: Repository<Budget>,
    @Inject(PIX_GATEWAY) private readonly gateway: PixGateway,
  ) {}

  /**
   * Create (or reuse) a pending Pix charge for a budget. Idempotent
   * while a charge is still pending — repeated calls return the same
   * "copia e cola".
   */
  async createChargeForBudget(
    subscriberId: string,
    budgetId: string,
  ): Promise<BudgetPayment> {
    const budget = await this.budgetRepo.findOne({
      where: { id: budgetId, subscriber_id: subscriberId },
    });
    if (!budget) throw new NotFoundException('Orçamento não encontrado.');
    if (Number(budget.total_amount) <= 0) {
      throw new BadRequestException(
        'Não é possível cobrar um orçamento sem valor.',
      );
    }

    const existing = await this.paymentRepo.findOne({
      where: { budget_id: budgetId, status: 'pending' },
      order: { created_at: 'DESC' },
    });
    if (existing) return existing;

    const res = await this.gateway.createCharge({
      amount: Number(budget.total_amount),
      description: `Orçamento ${budget.document_number ?? budget.id.slice(0, 8)}`,
      externalRef: budget.id,
      payerName: budget.client_name ?? undefined,
    });

    const payment = this.paymentRepo.create({
      subscriber_id: subscriberId,
      budget_id: budgetId,
      amount: Number(budget.total_amount),
      gateway: this.gateway.name,
      gateway_charge_id: res.chargeId,
      status: 'pending',
      copia_e_cola: res.copiaECola,
      qr_url: res.qrImageUrl,
      expires_at: res.expiresAt,
    });
    const saved = await this.paymentRepo.save(payment);
    this.logger.log(
      `Pix charge ${res.chargeId} created for budget ${budgetId} (${this.gateway.name})`,
    );
    return saved;
  }

  /** Latest charge for a budget (any status), or null. */
  async getChargeForBudget(
    subscriberId: string,
    budgetId: string,
  ): Promise<BudgetPayment | null> {
    return this.paymentRepo.findOne({
      where: { budget_id: budgetId, subscriber_id: subscriberId },
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Handle a gateway webhook. On "paid" we also flip the parent budget
   * to `accepted` — the client paid, so they accepted the quote.
   */
  async handleWebhook(
    payload: unknown,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<void> {
    const evt = this.gateway.parseWebhook(payload, headers);
    if (!evt) {
      this.logger.debug('Pix webhook ignored (not a charge-status event)');
      return;
    }
    const payment = await this.paymentRepo.findOne({
      where: { gateway_charge_id: evt.chargeId },
    });
    if (!payment) {
      this.logger.warn(`Pix webhook: no payment for charge ${evt.chargeId}`);
      return;
    }
    if (evt.status === 'paid') {
      if (payment.status !== 'paid') {
        payment.status = 'paid';
        payment.paid_at = new Date();
        await this.paymentRepo.save(payment);
        await this.budgetRepo.update(
          { id: payment.budget_id },
          { status: 'accepted' },
        );
        this.logger.log(
          `Pix charge ${evt.chargeId} paid → budget ${payment.budget_id} accepted`,
        );
      }
    } else if (evt.status === 'expired' || evt.status === 'cancelled') {
      payment.status = evt.status;
      await this.paymentRepo.save(payment);
    }
  }
}
