import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Public share token for budgets — lets a subscriber send a customer a
 * link to view the orçamento in the browser (no login). The token is a
 * long random string ("secret URL" auth, the standard pattern); it's
 * generated on demand the first time a budget is shared.
 */
export class AddBudgetShareToken1777900000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE budgets ADD COLUMN IF NOT EXISTS share_token VARCHAR(64) NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_budgets_share_token
        ON budgets (share_token) WHERE share_token IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS uq_budgets_share_token`);
    await queryRunner.query(
      `ALTER TABLE budgets DROP COLUMN IF EXISTS share_token`,
    );
  }
}
