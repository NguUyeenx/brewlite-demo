import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Order, OrderStatus } from '../orders/order.entity';
import { ProductImage } from '../products/product-image.entity';
import { Product } from '../products/product.entity';
import { User, UserRole } from '../users/user.entity';
import { CatalogAdminService } from './catalog-admin.service';
import { CatalogQueryDto } from './operations.dto';

describe('CatalogAdminService', () => {
  const productId = '00000000-0000-4000-8000-000000000001';

  it('lists catalog items with stock counters in a REPEATABLE READ snapshot', async () => {
    const product = { id: productId, name: 'Cà phê Muối', basePrice: 40000, stock: 4, imageUrl: null } as Product;
    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      getRawOne: jest.fn(async () => ({ total: '9', inStock: '8', lowStock: '2', outOfStock: '1' })),
    };
    const repo = {
      findAndCount: jest.fn(async () => [[product], 1]),
      createQueryBuilder: jest.fn(() => qb),
    };
    const manager = { getRepository: jest.fn(() => repo) };
    const transaction = jest.fn(async (_iso: string, cb: (m: typeof manager) => Promise<unknown>) => cb(manager));
    const service = new CatalogAdminService({ transaction } as unknown as DataSource);

    const query = Object.assign(new CatalogQueryDto(), { page: 1, pageSize: 12, stockStatus: 'low_stock' as const });
    const result = await service.list(query);

    expect(transaction).toHaveBeenCalledWith('REPEATABLE READ', expect.any(Function));
    expect(result.counts).toEqual({ total: 9, inStock: 8, lowStock: 2, outOfStock: 1 });
    expect(result.items).toEqual([product]);
  });

  it('rejects duplicate normalized product names on create', async () => {
    const repo = {
      find: jest.fn(async () => [{ id: productId, name: 'Cà phê Muối' }]),
    };
    const manager = {
      query: jest.fn(async () => []),
      getRepository: jest.fn(() => repo),
    };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new CatalogAdminService(dataSource);

    await expect(
      service.create({ name: '  cà phê muối  ', basePrice: 40000, stock: 20, imageUrl: null }),
    ).rejects.toMatchObject({ response: { code: 'PRODUCT_NAME_CONFLICT' } });
  });

  it('verifies uploaded product image references on create', async () => {
    const uploadedId = '11111111-2222-4333-8444-555555555555';
    const imageUrl = `/products/images/${uploadedId}`;
    const productRepo = {
      find: jest.fn(async () => []),
      create: jest.fn((value: Partial<Product>) => Object.assign(new Product(), value)),
      save: jest.fn(async (entity: Product) => Object.assign(new Product(), entity, { id: productId })),
    };
    const imageRepo = {
      exists: jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
    };
    const manager = {
      query: jest.fn(async () => []),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Product) return productRepo;
        if (entity === ProductImage) return imageRepo;
        throw new Error('Unexpected repository');
      }),
    };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new CatalogAdminService(dataSource);

    const created = await service.create({ name: 'Bạc xỉu đá', basePrice: 38000, stock: 15, imageUrl });
    expect(created).toMatchObject({ name: 'Bạc xỉu đá', imageUrl });
    expect(imageRepo.exists).toHaveBeenCalledWith({ where: { id: uploadedId } });

    await expect(
      service.create({ name: 'Trà đào', basePrice: 35000, stock: 10, imageUrl }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates product stock and pricing under pessimistic lock and rejects missing products', async () => {
    const existing = { id: productId, name: 'Cà phê Muối', basePrice: 40000, stock: 4, imageUrl: null } as Product;
    const qb = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn(async () => existing),
    };
    const repo = {
      createQueryBuilder: jest.fn(() => qb),
      find: jest.fn(async () => [{ id: productId, name: 'Cà phê Muối' }]),
      save: jest.fn(async (entity: Product) => entity),
    };
    const manager = {
      query: jest.fn(async () => []),
      getRepository: jest.fn(() => repo),
    };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new CatalogAdminService(dataSource);

    const updated = await service.update(productId, { stock: 25, basePrice: 42000 });
    expect(updated).toMatchObject({ stock: 25, basePrice: 42000 });

    qb.getOne.mockResolvedValueOnce(null as never);
    await expect(service.update(productId, { stock: 10 })).rejects.toBeInstanceOf(NotFoundException);

    qb.getOne.mockResolvedValueOnce(existing);
    repo.find.mockResolvedValueOnce([
      { id: productId, name: 'Cà phê Muối' },
      { id: '00000000-0000-4000-8000-000000000002', name: 'Trà Tắc' },
    ]);
    await expect(service.update(productId, { name: 'trà tắc' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('computes overview revenue, queue counts, accounts, and low-stock items', async () => {
    const orderQb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(async () => [
        { status: OrderStatus.PAID, count: '2', totalAmount: '90000' },
        { status: OrderStatus.COMPLETED, count: '3', totalAmount: '150000' },
        { status: OrderStatus.CANCELLED, count: '1', totalAmount: '35000' },
      ]),
    };
    const userQb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(async () => [
        { role: UserRole.CUSTOMER, total: '5', active: '4' },
        { role: UserRole.STAFF, total: '2', active: '2' },
        { role: UserRole.ADMIN, total: '1', active: '1' },
      ]),
    };
    const productQb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      getRawOne: jest.fn(async () => ({ total: '9', lowStockCount: '1', outOfStockCount: '1' })),
    };
    const productRepo = {
      createQueryBuilder: jest.fn(() => productQb),
      find: jest.fn(async () => [{ id: productId, name: 'Cold Brew', stock: 0, basePrice: 40000 }]),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Order) return { createQueryBuilder: () => orderQb };
        if (entity === User) return { createQueryBuilder: () => userQb };
        if (entity === Product) return productRepo;
        throw new Error('Unexpected repository');
      }),
    };
    const dataSource = {
      transaction: jest.fn(async (_iso: string, cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new CatalogAdminService(dataSource);

    const overview = await service.overview();
    expect(overview.revenuePaid).toBe(240000);
    expect(overview.activeQueueCount).toBe(2);
    expect(overview.accounts).toEqual({
      total: 8,
      active: 7,
      byRole: { CUSTOMER: 5, STAFF: 2, ADMIN: 1 },
    });
    expect(overview.inventory.lowStockCount).toBe(1);
    expect(overview.inventory.outOfStockCount).toBe(1);
    expect(overview.inventory.lowStockItems).toHaveLength(1);
  });
});
