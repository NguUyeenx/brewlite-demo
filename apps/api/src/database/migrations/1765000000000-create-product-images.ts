import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProductImages1765000000000 implements MigrationInterface {
  name = 'CreateProductImages1765000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_images" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "mime_type" character varying(32) NOT NULL,
        "size_bytes" integer NOT NULL,
        "data" bytea NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_images" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_images_mime" CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
        CONSTRAINT "CHK_product_images_size" CHECK ("size_bytes" > 0 AND "size_bytes" <= 2097152)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [inUse] = (await queryRunner.query(`
      SELECT EXISTS (
        SELECT 1 FROM "product" WHERE "imageUrl" LIKE '/products/images/%'
      ) AS "present"
    `)) as { present: boolean }[];
    if (inUse?.present) {
      throw new Error(
        'Uploaded product images are referenced by active products. Restore a compatible backup before reverting this migration.',
      );
    }
    await queryRunner.query(`DROP TABLE IF EXISTS "product_images"`);
  }
}
