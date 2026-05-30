import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Janete May 26 ask: "campo para chave pix" + Final-block "CNPJ field".
 * PIX is the dominant payment channel in Brazil — these need to land
 * before launch so quotes look professional and customers can pay.
 *
 * Fields:
 *   - pix_key            the PIX value itself (CPF/CNPJ/phone/email/random key)
 *   - pix_key_type       which kind of key (drives validation + display)
 *   - bank_name          primary bank for context ("Nubank", "Itaú", etc.)
 *   - cnpj               18-char formatted CNPJ (XX.XXX.XXX/XXXX-XX),
 *                        optional — many MEIs only have CPF
 *
 * All nullable so existing rows are untouched. The PDF renderer and
 * onboarding flow read these going forward.
 */
export class AddPixCnpjBankFields1779000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS pix_key VARCHAR(255)`,
    );
    await queryRunner.query(
      `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS pix_key_type VARCHAR(20)`,
    );
    await queryRunner.query(
      `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS cnpj VARCHAR(18)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE subscribers DROP COLUMN IF EXISTS cnpj`,
    );
    await queryRunner.query(
      `ALTER TABLE subscribers DROP COLUMN IF EXISTS bank_name`,
    );
    await queryRunner.query(
      `ALTER TABLE subscribers DROP COLUMN IF EXISTS pix_key_type`,
    );
    await queryRunner.query(
      `ALTER TABLE subscribers DROP COLUMN IF EXISTS pix_key`,
    );
  }
}
