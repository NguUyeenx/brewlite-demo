import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Order, OrderStatus } from '../orders/order.entity';
import { FulfillmentService } from './fulfillment.service';
import { FulfillmentQueryDto } from './operations.dto';

describe('FulfillmentService', () => {
  const orderId = '00000000-0000-4000-8000-000000000099';

  it('lists queue orders and status totals inside a REPEATABLE READ snapshot', async () => {
    const sampleOrder = {
      id: orderId,
      userId: 'user-1',
      status: OrderStatus.PAID,
      totalAmount: 45000,
      items: [],
      reservations: [],
      user: { fullName: 'Khách hàng A' },
      createdAt: new Date('2026-11-15T00:00:00Z'),
      updatedAt: new Date('2026-11-15T00:01:00Z'),
    } as unknown as Order;

    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(async () => [
        { status: OrderStatus.PAID, count: '2' },
        { status: OrderStatus.PREPARING, count: '1' },
      ]),
    };
    const orderRepo = {
      findAndCount: jest.fn(async () => [[sampleOrder], 1]),
      createQueryBuilder: jest.fn(() => qb),
    };
    const manager = { getRepository: jest.fn(() => orderRepo) };
    const transaction = jest.fn(async (_iso: string, cb: (m: typeof manager) => Promise<unknown>) => cb(manager));
    const service = new FulfillmentService({ transaction } as unknown as DataSource);

    const query = Object.assign(new FulfillmentQueryDto(), { page: 1, pageSize: 12 });
    const result = await service.list(query);

    expect(transaction).toHaveBeenCalledWith('REPEATABLE READ', expect.any(Function));
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({ id: orderId, customerName: 'Khách hàng A', status: OrderStatus.PAID });
    expect(result.counts).toEqual({ PAID: 2, PREPARING: 1, READY: 0, COMPLETED: 0 });
  });

  it('advances paid orders strictly step by step (PAID -> PREPARING -> READY -> COMPLETED)', async () => {
    const order = {
      id: orderId,
      userId: 'user-1',
      status: OrderStatus.PAID,
      totalAmount: 45000,
      items: [],
      reservations: [],
      user: { fullName: 'Khách hàng A' },
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Order;

    const orderRepo = {
      findOne: jest.fn(async () => order),
      update: jest.fn(async (_id: string, patch: { status: OrderStatus }) => {
        order.status = patch.status;
      }),
      findOneOrFail: jest.fn(async () => order),
    };
    const manager = { getRepository: jest.fn(() => orderRepo) };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new FulfillmentService(dataSource);

    await expect(service.transition(orderId, OrderStatus.READY)).rejects.toMatchObject({
      response: { code: 'INVALID_ORDER_TRANSITION' },
    });

    const step1 = await service.transition(orderId, OrderStatus.PREPARING);
    expect(step1.status).toBe(OrderStatus.PREPARING);

    const step2 = await service.transition(orderId, OrderStatus.READY);
    expect(step2.status).toBe(OrderStatus.READY);

    const step3 = await service.transition(orderId, OrderStatus.COMPLETED);
    expect(step3.status).toBe(OrderStatus.COMPLETED);

    await expect(service.transition(orderId, OrderStatus.PREPARING)).rejects.toBeInstanceOf(ConflictException);
  });

  it('throws NotFoundException when the target order does not exist', async () => {
    const orderRepo = { findOne: jest.fn(async () => null) };
    const manager = { getRepository: jest.fn(() => orderRepo) };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new FulfillmentService(dataSource);

    await expect(service.transition(orderId, OrderStatus.PREPARING)).rejects.toBeInstanceOf(NotFoundException);
  });
});
