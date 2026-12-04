import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRolesAndFulfillment1764000000000 implements MigrationInterface {
  name = 'AddRolesAndFulfillment1764000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "users_role_enum" AS ENUM ('CUSTOMER', 'STAFF', 'ADMIN')`);
    await queryRunner.query(`ALTER TABLE "users"
      ADD COLUMN "role" "users_role_enum" NOT NULL DEFAULT 'CUSTOMER',
      ADD COLUMN "isActive" boolean NOT NULL DEFAULT true,
      ADD COLUMN "sessionVersion" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TYPE "orders_status_enum" ADD VALUE 'PREPARING'`);
    await queryRunner.query(`ALTER TYPE "orders_status_enum" ADD VALUE 'READY'`);
    await queryRunner.query(`ALTER TYPE "orders_status_enum" ADD VALUE 'COMPLETED'`);
    await queryRunner.query(`CREATE INDEX "orders_status_updated_idx" ON "orders" ("status", "updatedAt" DESC)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [inUse] = await queryRunner.query(`
      SELECT EXISTS (SELECT 1 FROM "orders" WHERE "status" IN ('PREPARING', 'READY', 'COMPLETED'))
        OR EXISTS (SELECT 1 FROM "users" WHERE "role" <> 'CUSTOMER' OR NOT "isActive" OR "sessionVersion" <> 0)
        AS "present"`) as { present: boolean }[];
    if (inUse.present) {
      throw new Error('Roles or fulfillment are in use. Restore a compatible backup before reverting this migration.');
    }
    await queryRunner.query(`DROP INDEX "orders_status_updated_idx"`);
    await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(`ALTER TYPE "orders_status_enum" RENAME TO "orders_status_enum_previous"`);
    await queryRunner.query(`CREATE TYPE "orders_status_enum" AS ENUM ('PENDING', 'PAID', 'PAYMENT_FAILED', 'CANCELLED')`);
    await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" TYPE "orders_status_enum" USING "status"::text::"orders_status_enum", ALTER COLUMN "status" SET DEFAULT 'PENDING'`);
    await queryRunner.query(`DROP TYPE "orders_status_enum_previous"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "sessionVersion", DROP COLUMN "isActive", DROP COLUMN "role"`);
    await queryRunner.query(`DROP TYPE "users_role_enum"`);
  }
}
