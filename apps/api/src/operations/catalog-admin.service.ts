import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Between, DataSource, EntityManager, FindOptionsWhere, LessThanOrEqual, MoreThan, Raw } from 'typeorm';
import { Order, OrderStatus } from '../orders/order.entity';
import { extractUploadedProductImageId } from '../products/dto/product-image-url.validator';
import { ProductImage } from '../products/product-image.entity';
import { Product } from '../products/product.entity';
import { User, UserRole } from '../users/user.entity';
import { CatalogQueryDto, CreateProductDto, UpdateProductDto } from './operations.dto';

export const LOW_STOCK_THRESHOLD = 5;

function normalizeProductName(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

async function assertUploadedImageExists(
  manager: EntityManager,
  imageUrl: string | null | undefined,
): Promise<void> {
  if (!imageUrl) return;
  const imageId = extractUploadedProductImageId(imageUrl);
  if (!imageId) return;

  const exists = await manager.getRepository(ProductImage).exists({ where: { id: imageId } });
  if (!exists) {
    throw new BadRequestException({
      code: 'IMAGE_NOT_FOUND',
      message: 'Ảnh tải lên không tồn tại hoặc đã bị xóa.',
    });
  }
}

@Injectable()
export class CatalogAdminService {
  constructor(private readonly dataSource: DataSource) {}

  async list({ page, pageSize, search, stockStatus }: CatalogQueryDto) {
    const filters: FindOptionsWhere<Product> = {};
    if (stockStatus === 'in_stock') filters.stock = MoreThan(0);
    else if (stockStatus === 'low_stock') filters.stock = Between(1, LOW_STOCK_THRESHOLD);
    else if (stockStatus === 'out_of_stock') filters.stock = LessThanOrEqual(0);

    if (search) {
      filters.name = Raw(
        (column) => `strpos(lower(${column}), lower(:catalogSearch)) > 0`,
        { catalogSearch: search },
      );
    }

    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const repository = manager.getRepository(Product);
      const [items, total] = await repository.findAndCount({
        where: filters,
        order: { id: 'ASC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      });

      const summary = await repository
        .createQueryBuilder('product')
        .select('COUNT(*)', 'total')
        .addSelect('COUNT(*) FILTER (WHERE product.stock > 0)', 'inStock')
        .addSelect(
          `COUNT(*) FILTER (WHERE product.stock > 0 AND product.stock <= ${LOW_STOCK_THRESHOLD})`,
          'lowStock',
        )
        .addSelect('COUNT(*) FILTER (WHERE product.stock <= 0)', 'outOfStock')
        .getRawOne<{ total: string; inStock: string; lowStock: string; outOfStock: string }>();

      return {
        items,
        page,
        pageSize,
        total,
        counts: {
          total: Number(summary?.total ?? 0),
          inStock: Number(summary?.inStock ?? 0),
          lowStock: Number(summary?.lowStock ?? 0),
          outOfStock: Number(summary?.outOfStock ?? 0),
        },
      };
    });
  }

  async create(input: CreateProductDto): Promise<Product> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['brewlite-catalog-management']);
      const products = manager.getRepository(Product);
      const existing = await products.find({ select: { id: true, name: true } });
      const targetName = normalizeProductName(input.name);
      if (existing.some((candidate) => normalizeProductName(candidate.name) === targetName)) {
        throw new ConflictException({
          code: 'PRODUCT_NAME_CONFLICT',
          message: 'Tên món này đã tồn tại trong thực đơn.',
        });
      }

      await assertUploadedImageExists(manager, input.imageUrl);

      const product = products.create({
        name: input.name.trim(),
        basePrice: input.basePrice,
        stock: input.stock,
        imageUrl: input.imageUrl ?? null,
      });
      return products.save(product);
    });
  }

  async update(productId: string, input: UpdateProductDto): Promise<Product> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['brewlite-catalog-management']);
      const products = manager.getRepository(Product);
      const product = await products
        .createQueryBuilder('product')
        .where('product.id = :productId', { productId })
        .setLock('pessimistic_write')
        .getOne();
      if (!product) {
        throw new NotFoundException({
          code: 'PRODUCT_NOT_FOUND',
          message: 'Không tìm thấy món trong thực đơn.',
        });
      }

      if (input.name !== undefined) {
        const nextName = input.name.trim();
        const normalized = normalizeProductName(nextName);
        const others = await products.find({ select: { id: true, name: true } });
        if (others.some((candidate) => candidate.id !== product.id && normalizeProductName(candidate.name) === normalized)) {
          throw new ConflictException({
            code: 'PRODUCT_NAME_CONFLICT',
            message: 'Tên món này đã tồn tại trong thực đơn.',
          });
        }
        product.name = nextName;
      }

      if (input.basePrice !== undefined) product.basePrice = input.basePrice;
      if (input.stock !== undefined) product.stock = input.stock;
      if (input.imageUrl !== undefined) {
        await assertUploadedImageExists(manager, input.imageUrl);
        product.imageUrl = input.imageUrl;
      }

      return products.save(product);
    });
  }

  async overview() {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const orderRows = await manager
        .getRepository(Order)
        .createQueryBuilder('order')
        .select('order.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(order.totalAmount), 0)', 'totalAmount')
        .groupBy('order.status')
        .getRawMany<{ status: OrderStatus; count: string; totalAmount: string }>();

      const ordersByStatus: Record<OrderStatus, number> = {
        [OrderStatus.PENDING]: 0,
        [OrderStatus.PAID]: 0,
        [OrderStatus.PREPARING]: 0,
        [OrderStatus.READY]: 0,
        [OrderStatus.COMPLETED]: 0,
        [OrderStatus.PAYMENT_FAILED]: 0,
        [OrderStatus.CANCELLED]: 0,
      };
      const paidStatuses = new Set<OrderStatus>([
        OrderStatus.PAID,
        OrderStatus.PREPARING,
        OrderStatus.READY,
        OrderStatus.COMPLETED,
      ]);
      let revenuePaid = 0;
      for (const row of orderRows) {
        const count = Number(row.count);
        ordersByStatus[row.status] = count;
        if (paidStatuses.has(row.status)) {
          revenuePaid += Number(row.totalAmount);
        }
      }

      const activeQueueCount =
        ordersByStatus[OrderStatus.PAID] +
        ordersByStatus[OrderStatus.PREPARING] +
        ordersByStatus[OrderStatus.READY];

      const userRows = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .select('user.role', 'role')
        .addSelect('COUNT(*)', 'total')
        .addSelect('COUNT(*) FILTER (WHERE user.isActive = true)', 'active')
        .groupBy('user.role')
        .getRawMany<{ role: UserRole; total: string; active: string }>();

      const byRole: Record<UserRole, number> = {
        [UserRole.CUSTOMER]: 0,
        [UserRole.STAFF]: 0,
        [UserRole.ADMIN]: 0,
      };
      let totalAccounts = 0;
      let activeAccounts = 0;
      for (const row of userRows) {
        const count = Number(row.total);
        byRole[row.role] = count;
        totalAccounts += count;
        activeAccounts += Number(row.active);
      }

      const productRepository = manager.getRepository(Product);
      const productSummary = await productRepository
        .createQueryBuilder('product')
        .select('COUNT(*)', 'total')
        .addSelect(
          `COUNT(*) FILTER (WHERE product.stock > 0 AND product.stock <= ${LOW_STOCK_THRESHOLD})`,
          'lowStockCount',
        )
        .addSelect('COUNT(*) FILTER (WHERE product.stock <= 0)', 'outOfStockCount')
        .getRawOne<{ total: string; lowStockCount: string; outOfStockCount: string }>();

      const lowStockItems = await productRepository.find({
        select: { id: true, name: true, stock: true, basePrice: true },
        where: { stock: LessThanOrEqual(LOW_STOCK_THRESHOLD) },
        order: { stock: 'ASC', id: 'ASC' },
        take: 6,
      });

      return {
        revenuePaid,
        activeQueueCount,
        ordersByStatus,
        accounts: {
          total: totalAccounts,
          active: activeAccounts,
          byRole,
        },
        inventory: {
          total: Number(productSummary?.total ?? 0),
          lowStockCount: Number(productSummary?.lowStockCount ?? 0),
          outOfStockCount: Number(productSummary?.outOfStockCount ?? 0),
          lowStockItems,
        },
      };
    });
  }
}
