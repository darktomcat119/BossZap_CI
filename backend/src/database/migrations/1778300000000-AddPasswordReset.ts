import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Password-reset token columns on account_users. Janete's May 21 ask:
 * "esqueci minha senha não tem no login" — forgot-password is missing
 * from the subscriber dashboard. We don't have SMTP wired yet so the
 * delivery channel is WhatsApp (reset link → account's primary phone).
 *
 * Kept separate from the existing invite_token columns so the two
 * flows can't interfere with each other: a pending invite vs. an
 * established user resetting their password are different states.
 */
export class AddPasswordReset1778300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE account_users ADD COLUMN IF NOT EXISTS password_reset_token VARCHAR(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE account_users ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMPTZ`,
    );
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_account_users_password_reset_token
        ON account_users(password_reset_token)
        WHERE password_reset_token IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_account_users_password_reset_token`,
    );
    await queryRunner.query(
      `ALTER TABLE account_users DROP COLUMN IF EXISTS password_reset_expires_at`,
    );
    await queryRunner.query(
      `ALTER TABLE account_users DROP COLUMN IF EXISTS password_reset_token`,
    );
  }
}
