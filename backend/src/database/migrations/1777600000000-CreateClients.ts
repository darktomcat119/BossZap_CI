import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Clientes (CRM): the people/companies a subscriber sells to. Today
 * client info is re-typed into every orçamento; this gives it one home
 * so the AI can answer "dados da Maria" / "quanto a Maria me deve" and
 * the dashboard can show a per-client history.
 *
 * `document` holds CPF or CNPJ (free-form — we don't enforce the format
 * here so users in edge cases aren't blocked). Soft-deleted via
 * `deleted_at` so budgets/orders that referenced a client keep resolving.
 */
export class CreateClients1777600000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS clients (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subscriber_id UUID NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        name          VARCHAR(200) NOT NULL,
        phone         VARCHAR(30) NULL,
        email         VARCHAR(255) NULL,
        document      VARCHAR(30) NULL,
        address       TEXT NULL,
        notes         TEXT NULL,
        is_active     BOOLEAN NOT NULL DEFAULT TRUE,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at    TIMESTAMPTZ NULL
      )
    `);

    // "list this subscriber's active clients" and "find by name" — both
    // subscriber-scoped. Partial on deleted_at keeps the index lean.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_subscriber
        ON clients (subscriber_id)
        WHERE deleted_at IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_subscriber_name_lower
        ON clients (subscriber_id, LOWER(name))
        WHERE deleted_at IS NULL
    `);
    // Lookup by phone (the AI often only has the phone number from a chat).
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_subscriber_phone
        ON clients (subscriber_id, phone)
        WHERE deleted_at IS NULL
    `);

    // Soft-link budgets to clients. Nullable + ON DELETE SET NULL so an
    // existing budget never breaks if its client row is removed, and so
    // the legacy free-text client fields on budgets keep working.
    await queryRunner.query(`
      ALTER TABLE budgets
      ADD COLUMN IF NOT EXISTS client_id UUID NULL
        REFERENCES clients(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_budgets_client
        ON budgets (client_id)
        WHERE client_id IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_budgets_client`);
    await queryRunner.query(
      `ALTER TABLE budgets DROP COLUMN IF EXISTS client_id`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS idx_clients_subscriber_phone`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_clients_subscriber_name_lower`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS idx_clients_subscriber`);
    await queryRunner.query(`DROP TABLE IF EXISTS clients`);
  }
}
