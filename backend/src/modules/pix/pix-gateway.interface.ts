/**
 * Provider-agnostic Pix gateway port. Every Brazilian PSP (Asaas,
 * Mercado Pago, Pagar.me, Gerencianet, …) exposes the same essentials:
 * create a charge → get back a charge id + an EMV "copia e cola" string
 * (+ optionally a QR image) + an expiry; and a webhook that fires when
 * the charge is paid/expired/cancelled.
 *
 * Swapping providers is just providing a different implementation of
 * this interface for the PIX_GATEWAY token in PixModule — no callers
 * change. The mock implementation lets the whole flow (UI + AI) be
 * exercised before a real PSP account exists.
 */

export interface PixChargeRequest {
  amount: number;
  description: string;
  /** Minutes until the charge expires. Defaults are provider-specific. */
  expiresInMinutes?: number;
  /** Our own reference (the budget id) — providers echo it back. */
  externalRef?: string;
  /** Optional payer hints (some providers use them for the receipt). */
  payerName?: string;
  payerDocument?: string;
}

export interface PixChargeResult {
  chargeId: string;
  /** EMV BR Code string the payer pastes into their bank app. */
  copiaECola: string;
  /** URL of a QR image, if the provider returns one. */
  qrImageUrl: string | null;
  expiresAt: Date | null;
}

export type PixEventStatus = 'paid' | 'expired' | 'cancelled' | 'pending';

export interface PixWebhookEvent {
  chargeId: string;
  status: PixEventStatus;
}

export interface PixGateway {
  /** Short identifier persisted on the payment row ('mock', 'asaas', …). */
  readonly name: string;
  createCharge(req: PixChargeRequest): Promise<PixChargeResult>;
  /**
   * Validate + parse a webhook callback. Returns null if the payload
   * isn't a charge-status event we care about (or fails verification).
   */
  parseWebhook(
    payload: unknown,
    headers: Record<string, string | string[] | undefined>,
  ): PixWebhookEvent | null;
}

export const PIX_GATEWAY = Symbol('PIX_GATEWAY');
