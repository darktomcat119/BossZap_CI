import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Subscriber-level brand color (Janete May 26 ask: "main report color",
 * "PDF color", "visual identity"). One hex string per account, used by
 * the PDF generator for the Total Geral box and accent strokes; the
 * dashboard can also pick it up later for badges/buttons.
 *
 * Defaulting to NULL so existing subscribers' PDFs render identically
 * to before this migration — the renderer falls back to the legacy
 * brand orange (#F89F0E) when primary_color is unset, matching the
 * baked header PNG. Once the user picks a color in profile, the Total
 * Geral box and accent strokes switch to it.
 */
export class AddSubscriberPrimaryColor1779200000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS primary_color VARCHAR(7)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE subscribers DROP COLUMN IF EXISTS primary_color`,
    );
  }
}
