import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Avatar/photo URL for clients in the CRM. Stored as the bare S3 key
 * (the bucket has Block Public Access on, so the read helper signs a
 * fresh GET URL on every fetch — same pattern as subscriber logos).
 *
 * Janete asked for "tirar a foto pelo WhatsApp" (May 2026 feedback):
 * the AI flow lets her say "foto da Maria" + attach a photo and the
 * bot stores it here, so the Clientes page can show real photos
 * instead of generic letter circles.
 */
export class AddClientAvatar1778100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE clients DROP COLUMN IF EXISTS avatar_url`,
    );
  }
}
