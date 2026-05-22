import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Orçamento ⇄ Ordem-de-Serviço lifecycle (Mega Print feedback, May 2026).
 *
 * Adds traceability columns to `budgets` so a converted OS can be
 * reverted back to an editable orçamento, and creates a small audit
 * log (`document_status_log`) so the team can see who flipped what
 * and when. Janete asked for this explicitly: "caso alguém erre na
 * geração dessa ordem e precise estornar ou excluir".
 *
 * Numbering rule (Kenta confirmed): same number, suffix `-OS` on
 * convert. On estorno we append `-R1`, `-R2`, … so the customer keeps
 * seeing one family per orçamento.
 */
export class AddBudgetOSLifecycle1778000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Self-reference: links a converted OS back to its source budget
    // (and the other direction, in case we ever want to walk forward
    // from a budget to its OS). ON DELETE SET NULL because soft-delete
    // is the norm here — a hard delete shouldn't cascade through the
    // lineage.
    await queryRunner.query(`
      ALTER TABLE budgets
        ADD COLUMN IF NOT EXISTS converted_from_budget_id UUID NULL,
        ADD COLUMN IF NOT EXISTS converted_to_budget_id   UUID NULL,
        ADD COLUMN IF NOT EXISTS revision_count           INT  NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE budgets
        ADD CONSTRAINT fk_budgets_converted_from
        FOREIGN KEY (converted_from_budget_id)
        REFERENCES budgets(id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE budgets
        ADD CONSTRAINT fk_budgets_converted_to
        FOREIGN KEY (converted_to_budget_id)
        REFERENCES budgets(id) ON DELETE SET NULL
    `);

    // Audit trail. One row per status / type transition. The
    // subscriber_id duplication is intentional: lets us scope queries
    // without joining budgets back to subscribers when the budget
    // itself is soft-deleted.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS document_status_log (
        id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subscriber_id       UUID NOT NULL,
        budget_id           UUID NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
        action              VARCHAR(32) NOT NULL,
        from_type           VARCHAR(32),
        to_type             VARCHAR(32),
        from_status         VARCHAR(32),
        to_status           VARCHAR(32),
        from_service_status VARCHAR(32),
        to_service_status   VARCHAR(32),
        reason              TEXT,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_doc_status_log_budget
        ON document_status_log (budget_id, created_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_doc_status_log_subscriber
        ON document_status_log (subscriber_id, created_at DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS document_status_log`);
    await queryRunner.query(
      `ALTER TABLE budgets DROP CONSTRAINT IF EXISTS fk_budgets_converted_from`,
    );
    await queryRunner.query(
      `ALTER TABLE budgets DROP CONSTRAINT IF EXISTS fk_budgets_converted_to`,
    );
    await queryRunner.query(`
      ALTER TABLE budgets
        DROP COLUMN IF EXISTS converted_from_budget_id,
        DROP COLUMN IF EXISTS converted_to_budget_id,
        DROP COLUMN IF EXISTS revision_count
    `);
  }
}
