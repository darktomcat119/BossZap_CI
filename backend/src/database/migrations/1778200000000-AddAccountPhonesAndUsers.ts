import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Multi-user / multi-phone per account (Janete's May 2026 ask: 3 phones
 * on the same account + separate dashboard logins for Junior and team).
 *
 * Adds two new tables (`account_phones`, `account_users`) and two new
 * columns on `plans` for tier-based caps. The existing
 * `subscribers.phone` / `subscribers.email` / `subscribers.password_hash`
 * columns are kept as denormalized "primary" values so legacy callers
 * keep working through the transition; the new tables are the source of
 * truth for lookups going forward.
 *
 * Backfill: every existing subscriber with a phone gets one
 * `account_phones` row (is_primary=true, status=active). Every subscriber
 * with an email+password gets one `account_users` row with role=owner.
 */
export class AddAccountPhonesAndUsers1778200000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── account_phones ───────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_phones (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subscriber_id UUID NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        phone VARCHAR(20) NOT NULL,
        label VARCHAR(100),
        is_primary BOOLEAN NOT NULL DEFAULT FALSE,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        invited_by_user_id UUID,
        confirmation_token VARCHAR(64),
        invited_at TIMESTAMPTZ,
        activated_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_account_phones_phone
        ON account_phones(phone)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_account_phones_subscriber
        ON account_phones(subscriber_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_account_phones_confirmation_token
        ON account_phones(confirmation_token) WHERE confirmation_token IS NOT NULL
    `);

    // ── account_users ────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        subscriber_id UUID NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        email VARCHAR(255) NOT NULL,
        password_hash VARCHAR(255),
        name VARCHAR(255),
        role VARCHAR(20) NOT NULL DEFAULT 'member',
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        invited_by_user_id UUID,
        invite_token VARCHAR(64),
        invite_expires_at TIMESTAMPTZ,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_account_users_email
        ON account_users(email)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_account_users_subscriber
        ON account_users(subscriber_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_account_users_invite_token
        ON account_users(invite_token) WHERE invite_token IS NOT NULL
    `);

    // ── plan tier caps ───────────────────────────────────────────────
    // Defaults: 1 phone / 1 user, so legacy plans don't suddenly become
    // multi-user. We'll bump the paid tiers below.
    await queryRunner.query(
      `ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_phones_per_account INT NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_users_per_account INT NOT NULL DEFAULT 1`,
    );

    // Bump existing paid plans so Janete's current account gets multi
    // without a manual UPDATE. Free/trial stays at 1+1; anything paid
    // gets 3 phones + 3 dashboard users.
    await queryRunner.query(`
      UPDATE plans
      SET max_phones_per_account = 3, max_users_per_account = 3
      WHERE price_monthly > 0
    `);

    // ── Backfill account_phones from subscribers.phone ───────────────
    await queryRunner.query(`
      INSERT INTO account_phones (subscriber_id, phone, label, is_primary, status, activated_at)
      SELECT
        s.id,
        s.phone,
        'Principal',
        TRUE,
        'active',
        s.created_at
      FROM subscribers s
      WHERE s.phone IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM account_phones ap WHERE ap.phone = s.phone
        )
    `);

    // ── Backfill account_users from subscribers.email/password_hash ──
    // Only subscribers with both email AND password become users. Others
    // (onboarding-only, no dashboard credentials) are skipped — they'll
    // get a row when they first set a password.
    await queryRunner.query(`
      INSERT INTO account_users (subscriber_id, email, password_hash, name, role, status, last_login_at)
      SELECT
        s.id,
        LOWER(s.email),
        s.password_hash,
        s.owner_name,
        'owner',
        'active',
        NULL
      FROM subscribers s
      WHERE s.email IS NOT NULL
        AND s.password_hash IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM account_users au WHERE au.email = LOWER(s.email)
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE plans DROP COLUMN IF EXISTS max_users_per_account`,
    );
    await queryRunner.query(
      `ALTER TABLE plans DROP COLUMN IF EXISTS max_phones_per_account`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS account_users`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_phones`);
  }
}
