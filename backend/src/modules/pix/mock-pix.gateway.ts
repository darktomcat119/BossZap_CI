import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  PixGateway,
  PixChargeRequest,
  PixChargeResult,
  PixWebhookEvent,
  PixEventStatus,
} from './pix-gateway.interface';

/**
 * Stand-in Pix gateway for development / pre-launch. Issues a fake (but
 * plausibly-shaped) "copia e cola" string so the budget→Pix flow and the
 * AI flow can be tested end-to-end. The webhook simply trusts a
 * `{ chargeId, status }` body — handy for simulating a payment with a
 * curl. Replace with a real PSP adapter by binding it to PIX_GATEWAY in
 * PixModule.
 */
@Injectable()
export class MockPixGateway implements PixGateway {
  readonly name = 'mock';
  private readonly logger = new Logger(MockPixGateway.name);

  async createCharge(req: PixChargeRequest): Promise<PixChargeResult> {
    const chargeId = `mock_${randomUUID()}`;
    const expiresAt = new Date(
      Date.now() + (req.expiresInMinutes ?? 60 * 24) * 60_000,
    );
    // Not a valid CRC — purely for shape; a real gateway returns the
    // real EMV string. Includes the charge id so a tester can correlate.
    const copiaECola =
      `00020126580014BR.GOV.BCB.PIX0136${chargeId}` +
      `52040000530398654${this.fmtAmount(req.amount)}5802BR5913BOSSZAP TESTE` +
      `6009SAO PAULO62070503***6304MOCK`;
    this.logger.log(
      `[mock] charge ${chargeId} for ${req.amount} ("${req.description}")`,
    );
    return { chargeId, copiaECola, qrImageUrl: null, expiresAt };
  }

  parseWebhook(payload: unknown): PixWebhookEvent | null {
    const p = payload as { chargeId?: string; status?: string } | null;
    if (!p?.chargeId) return null;
    const status = (p.status ?? 'paid') as PixEventStatus;
    if (!['paid', 'expired', 'cancelled', 'pending'].includes(status)) {
      return null;
    }
    return { chargeId: p.chargeId, status };
  }

  private fmtAmount(n: number): string {
    const cents = String(Math.round((Number(n) || 0) * 100));
    return cents.length.toString().padStart(2, '0') + cents;
  }
}
