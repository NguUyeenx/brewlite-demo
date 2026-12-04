import { QueryRunner } from 'typeorm';
import { AddRolesAndFulfillment1764000000000 } from './1764000000000-add-roles-and-fulfillment';

describe('AddRolesAndFulfillment migration', () => {
  it('adds user roles, sessionVersion, fulfillment order statuses, and queue index', async () => {
    const statements: string[] = [];
    const queryRunner = {
      query: jest.fn(async (sql: string) => {
        statements.push(sql);
        return [];
      }),
    } as unknown as QueryRunner;

    await new AddRolesAndFulfillment1764000000000().up(queryRunner);

    expect(statements.some((sql) => sql.includes('users_role_enum'))).toBe(true);
    expect(statements.some((sql) => sql.includes('sessionVersion'))).toBe(true);
    expect(statements.some((sql) => sql.includes("ADD VALUE 'PREPARING'"))).toBe(true);
    expect(statements.some((sql) => sql.includes('orders_status_updated_idx'))).toBe(true);
  });

  it('refuses to roll back while roles, locks, or fulfillment statuses are in use', async () => {
    const queryRunner = {
      query: jest.fn().mockResolvedValue([{ present: true }]),
    } as unknown as QueryRunner;

    await expect(new AddRolesAndFulfillment1764000000000().down(queryRunner)).rejects.toThrow(
      'Roles or fulfillment are in use.',
    );
  });
});
