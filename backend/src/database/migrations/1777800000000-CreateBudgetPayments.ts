import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pix charges raised against a budget ("Pix por orçamento"). One budget
 * can have several charge attempts over time (expired/cancelled then a
 * fresh one); `status` tracks each. When a charge is paid we also flip
 * the parent budget to `accepted`.
 *
 * `gateway` records which provider issued the charge ('mock' until a
 * real one is wired). `copia_e_cola` is the EMV BR Code string the
 * payer pastes into their bank app; `qr_url` an optional QR image.
 */
export class CreateBudgetPayments1777800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS budget_payments (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subscriber_id     UUID NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        budget_id         UUID NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
        amount            DECIMAL(12, 2) NOT NULL,
        gateway           VARCHAR(30) NOT NULL DEFAULT 'mock',
        gateway_charge_id VARCHAR(200) NULL,
        status            VARCHAR(20) NOT NULL DEFAULT 'pending',
        copia_e_cola      TEXT NULL,
        qr_url            VARCHAR(500) NULL,
        expires_at        TIMESTAMPTZ NULL,
        paid_at           TIMESTAMPTZ NULL,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_budget_payments_budget ON budget_payments (budget_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_budget_payments_subscriber ON budget_payments (subscriber_id)
    `);
    // Webhook lookups go by the gateway's charge id.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_budget_payments_charge ON budget_payments (gateway_charge_id)
        WHERE gateway_charge_id IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS budget_payments`);
  }
}
