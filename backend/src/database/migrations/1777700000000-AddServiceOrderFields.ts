import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Service-order ("ordem de serviço") lifecycle fields on the budgets
 * table. A service order is a budget with document_type='service_order';
 * once it exists it has a *work* status distinct from the quote status
 * (draft/sent/accepted/rejected):
 *   pending → in_progress → completed   (or cancelled at any point)
 * plus optional scheduled start/end dates for the job.
 *
 * Regular budgets keep service_status NULL.
 */
export class AddServiceOrderFields1777700000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE budgets
      ADD COLUMN IF NOT EXISTS service_status VARCHAR(20) NULL,
      ADD COLUMN IF NOT EXISTS scheduled_start DATE NULL,
      ADD COLUMN IF NOT EXISTS scheduled_end DATE NULL
    `);

    // Existing service orders: give them an initial work status.
    await queryRunner.query(`
      UPDATE budgets
      SET service_status = 'pending'
      WHERE document_type = 'service_order' AND service_status IS NULL
    `);

    // List/board queries filter by (subscriber, document_type, status).
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_budgets_service_status
        ON budgets (subscriber_id, document_type, service_status)
        WHERE document_type = 'service_order'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_budgets_service_status`);
    await queryRunner.query(`
      ALTER TABLE budgets
      DROP COLUMN IF EXISTS scheduled_end,
      DROP COLUMN IF EXISTS scheduled_start,
      DROP COLUMN IF EXISTS service_status
    `);
  }
}
