import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Enable `unaccent` + `pg_trgm` so product name lookups can do
 * accent-insensitive substring + similarity matching. Janete May 26:
 * "AI is not using registered products/services" — the cause was that
 * `findByName` did exact equality (`LOWER(name) = LOWER(query)`), so
 * "instalação de ar condicionado" missed when the user asked for
 * "ar-condicionado" or "ar condicionado".
 *
 * Both extensions ship with the official Postgres image; we just
 * weren't enabling them yet.
 */
export class AddFuzzyProductMatch1779100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS unaccent`);
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Extension drops are intentionally NOT run on rollback — other
    // future migrations / queries may grow to depend on them and a
    // blind DROP would break them. They're cheap to leave installed.
  }
}
