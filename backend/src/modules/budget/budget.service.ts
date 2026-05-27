import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Budget } from '../../database/entities/budget.entity';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { DocumentStatusLog } from '../../database/entities/document-status-log.entity';
import { CreateBudgetDto, BudgetItemDto } from './dto/create-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { PdfGeneratorService } from './pdf-generator.service';
import { signS3GetUrl } from '../../common/s3.util';
import { EventsGateway } from '../websocket/events.gateway';

export interface BudgetFilters {
  documentType?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
}

export interface PaginatedBudgets {
  budgets: Budget[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class BudgetService {
  private readonly logger = new Logger(BudgetService.name);

  constructor(
    @InjectRepository(Budget)
    private readonly budgetRepo: Repository<Budget>,
    @InjectRepository(Subscriber)
    private readonly subscriberRepo: Repository<Subscriber>,
    @InjectRepository(DocumentStatusLog)
    private readonly statusLogRepo: Repository<DocumentStatusLog>,
    private readonly pdfGeneratorService: PdfGeneratorService,
    private readonly events: EventsGateway,
  ) {}

  async create(subscriberId: string, data: CreateBudgetDto): Promise<Budget> {
    const documentType = data.document_type ?? 'budget';

    const documentNumber = await this.getNextDocumentNumber(
      subscriberId,
      documentType,
    );

    // Compute item totals server-side so we never trust the LLM's math.
    const items = data.items.map((item: BudgetItemDto) => ({
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total: this.round2(item.quantity * item.unit_price),
    }));

    const subtotal = this.round2(
      items.reduce((sum, item) => sum + item.total, 0),
    );

    // Discount precedence (audit fix #6, May 2026):
    //   1. target_total — user said "quero que o total seja 3.800";
    //      server computes discount = subtotal − target. This is the
    //      safest path because GPT is unreliable at this arithmetic.
    //   2. discount_amount (fixed BRL).
    //   3. discount_percentage (resolved to amount from subtotal).
    let discount: number | null = null;
    const targetTotal =
      typeof data.target_total === 'number' && data.target_total >= 0
        ? this.round2(data.target_total)
        : null;
    if (targetTotal !== null && targetTotal <= subtotal) {
      discount = this.round2(subtotal - targetTotal);
    } else if (
      typeof data.discount_amount === 'number' &&
      data.discount_amount > 0
    ) {
      discount = this.round2(data.discount_amount);
    } else if (
      typeof data.discount_percentage === 'number' &&
      data.discount_percentage > 0 &&
      data.discount_percentage <= 100
    ) {
      discount = this.round2((subtotal * data.discount_percentage) / 100);
    }

    // Cap discount to never produce a negative total (defensive — GPT
    // could conceivably extract "desconto de R$ 1000" on a R$ 200 budget).
    if (discount !== null && discount > subtotal) discount = subtotal;

    const totalAmount = this.round2(subtotal - (discount ?? 0));

    const budget = this.budgetRepo.create({
      subscriber_id: subscriberId,
      document_type: documentType,
      document_number: documentNumber,
      client_id: data.client_id ?? null,
      client_name: data.client_name ?? null,
      client_phone: data.client_phone ?? null,
      client_email: data.client_email ?? null,
      description: data.description ?? null,
      items,
      subtotal_amount: subtotal,
      discount_amount: discount,
      total_amount: totalAmount,
      status: 'draft',
      // Service orders get a work-status lifecycle; budgets don't.
      service_status:
        documentType === 'service_order'
          ? (data.service_status ?? 'pending')
          : null,
      scheduled_start: data.scheduled_start ?? null,
      scheduled_end: data.scheduled_end ?? null,
      valid_until: data.valid_until ?? null,
      notes: data.notes ?? null,
    });

    const saved = await this.budgetRepo.save(budget);
    this.logger.log(
      `Budget ${documentNumber} created for subscriber ${subscriberId} ` +
        `subtotal=${subtotal} discount=${discount ?? 0} total=${totalAmount}`,
    );
    // Live update for any open Documents page / dashboard / notifications
    // bell. Best-effort: websocket failure must not break the create.
    try {
      this.events.emitBudgetCreated(subscriberId, saved);
    } catch {
      /* websocket optional */
    }
    return saved;
  }

  /** Round to 2 decimal places for currency math (BRL is 2-decimal). */
  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  async findAll(
    subscriberId: string,
    filters: BudgetFilters,
  ): Promise<PaginatedBudgets> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.budgetRepo
      .createQueryBuilder('budget')
      .where('budget.subscriber_id = :subscriberId', {
        subscriberId,
      });

    if (filters.documentType) {
      qb.andWhere('budget.document_type = :documentType', {
        documentType: filters.documentType,
      });
    }

    if (filters.status) {
      qb.andWhere('budget.status = :status', {
        status: filters.status,
      });
    }

    if (filters.startDate && filters.endDate) {
      qb.andWhere('budget.created_at BETWEEN :startDate AND :endDate', {
        startDate: filters.startDate,
        endDate: filters.endDate,
      });
    } else if (filters.startDate) {
      qb.andWhere('budget.created_at >= :startDate', {
        startDate: filters.startDate,
      });
    } else if (filters.endDate) {
      qb.andWhere('budget.created_at <= :endDate', {
        endDate: filters.endDate,
      });
    }

    qb.orderBy('budget.created_at', 'DESC').skip(skip).take(limit);

    const [budgets, total] = await qb.getManyAndCount();

    return {
      budgets,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findById(subscriberId: string, budgetId: string): Promise<Budget> {
    const budget = await this.budgetRepo.findOne({
      where: { id: budgetId, subscriber_id: subscriberId },
    });

    if (!budget) {
      throw new NotFoundException('Orçamento não encontrado.');
    }

    return budget;
  }

  async updateStatus(
    subscriberId: string,
    budgetId: string,
    status: string,
  ): Promise<Budget> {
    const budget = await this.findById(subscriberId, budgetId);
    const fromStatus = budget.status;
    budget.status = status;
    const saved = await this.budgetRepo.save(budget);
    if (fromStatus !== status) {
      await this.logTransition(subscriberId, saved.id, {
        action: 'status_change',
        from_type: saved.document_type,
        to_type: saved.document_type,
        from_status: fromStatus,
        to_status: status,
      });
    }
    return saved;
  }

  /**
   * Edit an orçamento or OS that's still mutable. Items are mutable
   * while the document is a `budget` in `draft` or `sent`. Once it
   * becomes an OS — or once a budget is `accepted`/`rejected` — the
   * subscriber must explicitly revert/reopen first. This is the
   * gate Janete asked for: "quando é gerado a ordem de serviço, não é
   * possivel mais fazer nenhum tipo de alteração" should now be
   * recoverable via the estorno flow rather than silently allowed.
   */
  async update(
    subscriberId: string,
    budgetId: string,
    data: UpdateBudgetDto,
  ): Promise<Budget> {
    const budget = await this.findById(subscriberId, budgetId);

    // Auto-reopen `rejected` budgets on edit (Janete's May 18 report:
    // her edit attempts silently failed because the row had drifted to
    // `rejected` between modal-open and modal-save). "Edit a rejected
    // quote" = "Let me try again with adjustments" — the most natural
    // mental model. Track the auto-transition in the audit log so the
    // history modal still shows what happened.
    let reopened = false;
    if (budget.document_type === 'budget' && budget.status === 'rejected') {
      reopened = true;
    }
    // `accepted` stays gated — it's a commitment, so reverting to draft
    // requires the explicit "estornar" flow, not a silent edit.
    if (budget.document_type === 'budget' && budget.status === 'accepted') {
      throw new BadRequestException(
        'Orçamentos aceitos não podem ser editados. Mova para "Rascunho" ou "Enviado" primeiro.',
      );
    }
    if (budget.document_type === 'service_order') {
      throw new BadRequestException(
        'Ordens de serviço não podem ser editadas diretamente. Estorne para orçamento primeiro.',
      );
    }
    if (reopened) {
      budget.status = 'draft';
    }

    // Patch mutable fields. Items + discount require recomputing the
    // totals server-side (same math as create), so we route those
    // through the same private helper.
    if (data.items) {
      const recomputed = this.computeItemsAndTotals(
        data.items as BudgetItemDto[],
        {
          discount_amount: data.discount_amount,
          discount_percentage: data.discount_percentage,
          target_total: (data as Record<string, unknown>).target_total as
            | number
            | undefined,
        },
      );
      budget.items = recomputed.items;
      budget.subtotal_amount = recomputed.subtotal;
      budget.discount_amount = recomputed.discount;
      budget.total_amount = recomputed.total;
    }
    if (data.client_id !== undefined) budget.client_id = data.client_id ?? null;
    if (data.client_name !== undefined)
      budget.client_name = data.client_name ?? null;
    if (data.client_phone !== undefined)
      budget.client_phone = data.client_phone ?? null;
    if (data.client_email !== undefined)
      budget.client_email = data.client_email ?? null;
    if (data.description !== undefined)
      budget.description = data.description ?? null;
    if (data.notes !== undefined) budget.notes = data.notes ?? null;
    if (data.valid_until !== undefined)
      budget.valid_until = data.valid_until ?? null;
    if (data.scheduled_start !== undefined)
      budget.scheduled_start = data.scheduled_start ?? null;
    if (data.scheduled_end !== undefined)
      budget.scheduled_end = data.scheduled_end ?? null;

    // A cached PDF no longer matches the edited content — drop it so
    // the next download / share regenerates fresh.
    budget.pdf_url = null;

    const saved = await this.budgetRepo.save(budget);
    if (reopened) {
      await this.logTransition(subscriberId, saved.id, {
        action: 'status_change',
        from_type: saved.document_type,
        to_type: saved.document_type,
        from_status: 'rejected',
        to_status: 'draft',
        reason: 'Reaberto automaticamente para edição.',
      });
    }
    await this.logTransition(subscriberId, saved.id, {
      action: 'edit',
      from_type: saved.document_type,
      to_type: saved.document_type,
      from_status: saved.status,
      to_status: saved.status,
    });
    return saved;
  }

  /**
   * Promote an `accepted` orçamento into a service order. Number
   * convention: append `-OS` to the existing document_number so
   * customers see one family per orçamento (ORC-042 → ORC-042-OS).
   * Links both sides (`converted_from_budget_id` / `..._to_...`) for
   * the timeline view.
   */
  async convertToOS(
    subscriberId: string,
    budgetId: string,
  ): Promise<Budget> {
    const budget = await this.findById(subscriberId, budgetId);

    if (budget.document_type !== 'budget') {
      throw new BadRequestException(
        'Apenas orçamentos podem ser convertidos em ordens de serviço.',
      );
    }
    if (budget.status !== 'accepted') {
      throw new BadRequestException(
        'Marque o orçamento como "Aceito" antes de gerar a OS.',
      );
    }

    const fromType = budget.document_type;
    const fromStatus = budget.status;

    budget.document_type = 'service_order';
    budget.service_status = 'pending';
    if (budget.document_number && !budget.document_number.endsWith('-OS')) {
      // Strip any prior "-R{n}" revision suffix before appending -OS
      // so a re-converted revision is ORC-042-OS again (not
      // ORC-042-R1-OS).
      const baseNumber = budget.document_number.replace(/-R\d+$/, '');
      budget.document_number = `${baseNumber}-OS`;
    }
    budget.pdf_url = null; // stale; will regen on next read

    const saved = await this.budgetRepo.save(budget);
    await this.logTransition(subscriberId, saved.id, {
      action: 'convert_to_os',
      from_type: fromType,
      to_type: 'service_order',
      from_status: fromStatus,
      to_status: saved.status,
      from_service_status: null,
      to_service_status: 'pending',
    });
    return saved;
  }

  /**
   * Estornar uma OS de volta para orçamento editável. Appends `-R{n}`
   * to the document_number so the document family stays traceable:
   * ORC-042-OS → ORC-042-R1 → (re-convert) ORC-042-OS → ORC-042-R2.
   *
   * If the OS is already in `completed` service_status, `force` must
   * be true and `reason` is required — that case represents a real
   * business reversal, not a one-click action.
   */
  async revertToBudget(
    subscriberId: string,
    budgetId: string,
    opts: { reason?: string; force?: boolean } = {},
  ): Promise<Budget> {
    const budget = await this.findById(subscriberId, budgetId);

    if (budget.document_type !== 'service_order') {
      throw new BadRequestException(
        'Apenas ordens de serviço podem ser estornadas para orçamento.',
      );
    }
    if (budget.service_status === 'completed' && !opts.force) {
      throw new BadRequestException(
        'OS já concluída. Confirme o estorno com motivo para prosseguir.',
      );
    }
    if (budget.service_status === 'completed' && !opts.reason) {
      throw new BadRequestException(
        'Informe o motivo do estorno de uma OS concluída.',
      );
    }

    const fromType = budget.document_type;
    const fromStatus = budget.status;
    const fromServiceStatus = budget.service_status;

    budget.document_type = 'budget';
    budget.status = 'draft'; // reopens for editing
    budget.service_status = null;
    budget.revision_count = (budget.revision_count ?? 0) + 1;
    if (budget.document_number) {
      const baseNumber = budget.document_number
        .replace(/-OS$/, '')
        .replace(/-R\d+$/, '');
      budget.document_number = `${baseNumber}-R${budget.revision_count}`;
    }
    budget.pdf_url = null;

    const saved = await this.budgetRepo.save(budget);
    await this.logTransition(subscriberId, saved.id, {
      action: 'revert_to_budget',
      from_type: fromType,
      to_type: 'budget',
      from_status: fromStatus,
      to_status: 'draft',
      from_service_status: fromServiceStatus,
      to_service_status: null,
      reason: opts.reason ?? null,
    });
    return saved;
  }

  /** Audit-log entries for a single budget, newest first. */
  async getHistory(
    subscriberId: string,
    budgetId: string,
  ): Promise<DocumentStatusLog[]> {
    // findById verifies subscriber scope; we read from the log table
    // by budget_id afterwards.
    await this.findById(subscriberId, budgetId);
    return this.statusLogRepo.find({
      where: { budget_id: budgetId },
      order: { created_at: 'DESC' },
      take: 100,
    });
  }

  /**
   * Shared totals math for both `create` and `update`. Kept private so
   * the LLM-trust rules from create (server recomputes everything) are
   * enforced identically on edits.
   */
  private computeItemsAndTotals(
    rawItems: BudgetItemDto[],
    discountInput: {
      discount_amount?: number;
      discount_percentage?: number;
      target_total?: number;
    },
  ): {
    items: Array<{
      description: string;
      quantity: number;
      unit_price: number;
      total: number;
    }>;
    subtotal: number;
    discount: number | null;
    total: number;
  } {
    const items = rawItems.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total: this.round2(item.quantity * item.unit_price),
    }));
    const subtotal = this.round2(items.reduce((s, it) => s + it.total, 0));
    let discount: number | null = null;
    // Same target_total-first precedence as the create() path
    // (audit fix #6, May 2026).
    const targetTotal =
      typeof discountInput.target_total === 'number' &&
      discountInput.target_total >= 0
        ? this.round2(discountInput.target_total)
        : null;
    if (targetTotal !== null && targetTotal <= subtotal) {
      discount = this.round2(subtotal - targetTotal);
    } else if (
      typeof discountInput.discount_amount === 'number' &&
      discountInput.discount_amount > 0
    ) {
      discount = this.round2(discountInput.discount_amount);
    } else if (
      typeof discountInput.discount_percentage === 'number' &&
      discountInput.discount_percentage > 0 &&
      discountInput.discount_percentage <= 100
    ) {
      discount = this.round2((subtotal * discountInput.discount_percentage) / 100);
    }
    if (discount !== null && discount > subtotal) discount = subtotal;
    const total = this.round2(subtotal - (discount ?? 0));
    return { items, subtotal, discount, total };
  }

  /** Append one row to document_status_log. Never throws — best effort. */
  private async logTransition(
    subscriberId: string,
    budgetId: string,
    entry: {
      action: string;
      from_type?: string | null;
      to_type?: string | null;
      from_status?: string | null;
      to_status?: string | null;
      from_service_status?: string | null;
      to_service_status?: string | null;
      reason?: string | null;
    },
  ): Promise<void> {
    try {
      await this.statusLogRepo.save(
        this.statusLogRepo.create({
          subscriber_id: subscriberId,
          budget_id: budgetId,
          action: entry.action,
          from_type: entry.from_type ?? null,
          to_type: entry.to_type ?? null,
          from_status: entry.from_status ?? null,
          to_status: entry.to_status ?? null,
          from_service_status: entry.from_service_status ?? null,
          to_service_status: entry.to_service_status ?? null,
          reason: entry.reason ?? null,
        }),
      );
    } catch (err) {
      // Audit logging is auxiliary — never block the primary action.
      this.logger.warn(
        `Failed to write document_status_log for budget ${budgetId}: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Get (creating if needed) the public share token for a budget. The
   * caller turns it into a URL on the frontend (it knows the locale).
   */
  async getOrCreateShareToken(
    subscriberId: string,
    budgetId: string,
  ): Promise<string> {
    const budget = await this.findById(subscriberId, budgetId);
    if (!budget.share_token) {
      // 24 random bytes → ~32-char url-safe string.
      const { randomBytes } = await import('crypto');
      budget.share_token = randomBytes(24).toString('base64url');
      await this.budgetRepo.save(budget);
    }
    return budget.share_token;
  }

  /**
   * Read-only budget for the public share page. Looked up by the
   * unguessable token (no subscriber scoping — the token IS the auth).
   * Returns the budget + the issuing business's branding, with a freshly
   * signed PDF URL if one exists.
   */
  async getPublicBudget(token: string): Promise<{
    budget: Budget;
    business: {
      name: string | null;
      logo_url: string | null;
      address: string | null;
      phone: string | null;
      email: string | null;
    };
  }> {
    const budget = await this.budgetRepo.findOne({
      where: { share_token: token },
    });
    if (!budget) throw new NotFoundException('Orçamento não encontrado.');
    const subscriber = await this.subscriberRepo.findOne({
      where: { id: budget.subscriber_id },
    });
    budget.pdf_url = await signS3GetUrl(budget.pdf_url);
    return {
      budget,
      business: {
        name: subscriber?.business_name ?? null,
        logo_url: subscriber ? await signS3GetUrl(subscriber.logo_url) : null,
        address: subscriber?.address ?? null,
        phone: subscriber?.phone ?? null,
        email: subscriber?.email ?? null,
      },
    };
  }

  /** Move a service order through its work lifecycle. */
  async updateServiceStatus(
    subscriberId: string,
    budgetId: string,
    serviceStatus: string,
  ): Promise<Budget> {
    const budget = await this.findById(subscriberId, budgetId);
    if (budget.document_type !== 'service_order') {
      throw new NotFoundException('Ordem de serviço não encontrada.');
    }
    const fromServiceStatus = budget.service_status;
    budget.service_status = serviceStatus;
    const saved = await this.budgetRepo.save(budget);
    if (fromServiceStatus !== serviceStatus) {
      await this.logTransition(subscriberId, saved.id, {
        action: 'service_status_change',
        from_type: 'service_order',
        to_type: 'service_order',
        from_service_status: fromServiceStatus,
        to_service_status: serviceStatus,
      });
    }
    return saved;
  }

  /**
   * Service-order board: orders grouped by work status (count + total),
   * for the Ordens de Serviço dashboard page.
   */
  async getServiceBoard(
    subscriberId: string,
  ): Promise<{
    stages: Record<string, { count: number; total: number }>;
  }> {
    const STAGES = ['pending', 'in_progress', 'completed', 'cancelled'];
    const rows = await this.budgetRepo
      .createQueryBuilder('b')
      .select("COALESCE(b.service_status, 'pending')", 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(b.total_amount), 0)', 'total')
      .where('b.subscriber_id = :subscriberId', { subscriberId })
      .andWhere("b.document_type = 'service_order'")
      .groupBy("COALESCE(b.service_status, 'pending')")
      .getRawMany<{ status: string; count: string; total: string }>();

    const stages: Record<string, { count: number; total: number }> = {};
    for (const s of STAGES) stages[s] = { count: 0, total: 0 };
    for (const r of rows) {
      const key = STAGES.includes(r.status) ? r.status : 'pending';
      stages[key] = {
        count: stages[key].count + parseInt(r.count, 10),
        total: stages[key].total + parseFloat(r.total),
      };
    }
    return { stages };
  }

  async delete(subscriberId: string, budgetId: string): Promise<void> {
    const budget = await this.findById(subscriberId, budgetId);
    // Soft delete: keeps the row for audit + accidental-recovery, while
    // TypeORM's @DeleteDateColumn excludes it from default find()s so
    // the user-facing experience is identical to a hard delete.
    await this.budgetRepo.softRemove(budget);
  }

  /**
   * Still-open budgets (draft/sent) whose validity expires within the
   * next `withinDays` days. Used by the reminders cron.
   */
  async findExpiringSoon(
    subscriberId: string,
    withinDays: number,
  ): Promise<Budget[]> {
    const today = new Date().toISOString().slice(0, 10);
    const limit = new Date();
    limit.setDate(limit.getDate() + withinDays);
    const limitStr = limit.toISOString().slice(0, 10);

    return this.budgetRepo
      .createQueryBuilder('b')
      .where('b.subscriber_id = :subscriberId', { subscriberId })
      .andWhere("b.status IN ('draft', 'sent')")
      .andWhere('b.valid_until IS NOT NULL')
      .andWhere('b.valid_until >= :today', { today })
      .andWhere('b.valid_until <= :limit', { limit: limitStr })
      .orderBy('b.valid_until', 'ASC')
      .getMany();
  }

  async getPendingSummary(
    subscriberId: string,
  ): Promise<{ count: number; total: number }> {
    const result = await this.budgetRepo
      .createQueryBuilder('budget')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(budget.total_amount), 0)', 'total')
      .where('budget.subscriber_id = :subscriberId', { subscriberId })
      .andWhere('budget.status IN (:...statuses)', {
        statuses: ['draft', 'sent'],
      })
      .getRawOne<{ count: string; total: string }>();

    return {
      count: parseInt(result?.count ?? '0', 10),
      total: parseFloat(result?.total ?? '0'),
    };
  }

  /**
   * Pipeline view: budgets grouped by status (count + total value) plus
   * a few conversion metrics. Optional date window filters on created_at.
   * Used by the Pipeline dashboard page.
   */
  async getPipeline(
    subscriberId: string,
    range?: { startDate?: string; endDate?: string },
  ): Promise<{
    stages: Record<string, { count: number; total: number }>;
    metrics: {
      total_count: number;
      pipeline_value: number; // still open: draft + sent
      won_value: number; // accepted
      win_rate: number; // accepted / (accepted + rejected), 0..1
      avg_ticket: number; // won_value / accepted_count
    };
  }> {
    const STAGES = ['draft', 'sent', 'accepted', 'rejected'];

    const qb = this.budgetRepo
      .createQueryBuilder('b')
      .select('b.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(b.total_amount), 0)', 'total')
      .where('b.subscriber_id = :subscriberId', { subscriberId });

    if (range?.startDate)
      qb.andWhere('b.created_at >= :startDate', { startDate: range.startDate });
    if (range?.endDate)
      qb.andWhere('b.created_at <= :endDate', { endDate: range.endDate });

    const rows = await qb
      .groupBy('b.status')
      .getRawMany<{ status: string; count: string; total: string }>();

    const stages: Record<string, { count: number; total: number }> = {};
    for (const s of STAGES) stages[s] = { count: 0, total: 0 };
    for (const r of rows) {
      const key = STAGES.includes(r.status) ? r.status : 'draft';
      stages[key] = {
        count: stages[key].count + parseInt(r.count, 10),
        total: stages[key].total + parseFloat(r.total),
      };
    }

    const totalCount = STAGES.reduce((n, s) => n + stages[s].count, 0);
    const pipelineValue = this.round2(
      stages.draft.total + stages.sent.total,
    );
    const wonValue = this.round2(stages.accepted.total);
    const acceptedCount = stages.accepted.count;
    const rejectedCount = stages.rejected.count;
    const decided = acceptedCount + rejectedCount;
    const winRate = decided > 0 ? acceptedCount / decided : 0;
    const avgTicket =
      acceptedCount > 0 ? this.round2(wonValue / acceptedCount) : 0;

    return {
      stages,
      metrics: {
        total_count: totalCount,
        pipeline_value: pipelineValue,
        won_value: wonValue,
        win_rate: winRate,
        avg_ticket: avgTicket,
      },
    };
  }

  async generatePdf(subscriberId: string, budgetId: string): Promise<string> {
    const budget = await this.findById(subscriberId, budgetId);

    const subscriber = await this.subscriberRepo.findOne({
      where: { id: subscriberId },
    });

    if (!subscriber) {
      throw new NotFoundException('Conta não encontrada.');
    }

    const pdfBuffer = await this.pdfGeneratorService.generateBudgetPdf(
      budget,
      subscriber,
    );

    const docNum = budget.document_number ?? budget.id.substring(0, 8);
    const filename = `${docNum}-${Date.now()}.pdf`;

    // Store the bare S3 key; the bucket has Block Public Access on and a
    // pre-signed URL can't outlive 7 days, so we sign a fresh GET URL on
    // every read (see findById / findAll). Return one now for the caller
    // (the WhatsApp send / download link uses it immediately).
    const key = await this.uploadPdfToS3(pdfBuffer, subscriberId, filename);

    budget.pdf_url = key;
    await this.budgetRepo.save(budget);

    const signed = (await signS3GetUrl(key)) ?? key;
    this.logger.log(`PDF generated for budget ${budgetId}: key=${key}`);
    return signed;
  }

  /**
   * Turn a budget's stored `pdf_url` (a bare S3 key) into a freshly
   * signed GET URL. Call this only on objects headed straight to the
   * client — never before a `.save()`, or the signed URL gets persisted.
   */
  async withSignedPdf(budget: Budget): Promise<Budget> {
    if (budget.pdf_url) budget.pdf_url = await signS3GetUrl(budget.pdf_url);
    return budget;
  }

  private async getNextDocumentNumber(
    subscriberId: string,
    documentType: string,
  ): Promise<string> {
    const prefix = documentType === 'service_order' ? 'OS' : 'ORC';

    const count = await this.budgetRepo.count({
      where: {
        subscriber_id: subscriberId,
        document_type: documentType,
      },
    });

    const nextNumber = count + 1;
    return `${prefix}-${String(nextNumber).padStart(3, '0')}`;
  }

  private async uploadPdfToS3(
    buffer: Buffer,
    subscriberId: string,
    filename: string,
  ): Promise<string> {
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');

    const s3Region = process.env.AWS_REGION ?? 'sa-east-1';
    const s3Bucket = process.env.AWS_S3_BUCKET ?? 'bosszap-files';

    const key = `subscribers/${subscriberId}/documents/${filename}`;

    const s3 = new S3Client({ region: s3Region });

    await s3.send(
      new PutObjectCommand({
        Bucket: s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: 'application/pdf',
      }),
    );

    // Return the bare key — callers sign on read (see signBudgetPdf).
    return key;
  }
}
