import { QueryRunner } from 'typeorm';
import { CreateProductImages1765000000000 } from './1765000000000-create-product-images';

describe('CreateProductImages migration', () => {
  it('creates product_images table with bytea payload, MIME check, and 2 MB limit', async () => {
    const statements: string[] = [];
    const queryRunner = {
      query: jest.fn(async (sql: string) => {
        statements.push(sql);
        return [];
      }),
    } as unknown as QueryRunner;

    await new CreateProductImages1765000000000().up(queryRunner);

    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('CREATE TABLE IF NOT EXISTS "product_images"');
    expect(statements[0]).toContain('"data" bytea NOT NULL');
    expect(statements[0]).toContain("'image/webp'");
    expect(statements[0]).toContain('2097152');
  });

  it('refuses rollback while products reference uploaded images and drops when unused', async () => {
    const queryRunner = {
      query: jest.fn().mockResolvedValueOnce([{ present: true }]),
    } as unknown as QueryRunner;

    await expect(new CreateProductImages1765000000000().down(queryRunner)).rejects.toThrow(
      'Uploaded product images are referenced by active products.',
    );

    const dropStatements: string[] = [];
    const unusedRunner = {
      query: jest.fn(async (sql: string) => {
        dropStatements.push(sql);
        return [{ present: false }];
      }),
    } as unknown as QueryRunner;

    await new CreateProductImages1765000000000().down(unusedRunner);
    expect(dropStatements.some((sql) => sql.includes('DROP TABLE IF EXISTS "product_images"'))).toBe(
      true,
    );
  });
});
