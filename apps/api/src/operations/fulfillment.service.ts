import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In, Raw } from 'typeorm';
import { Order, OrderStatus } from '../orders/order.entity';
import { toOrderResponse } from '../orders/orders.controller';
import { fulfillmentStatuses, FulfillmentQueryDto, FulfillmentStatus } from './operations.dto';

const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  [OrderStatus.PAID]: OrderStatus.PREPARING,
  [OrderStatus.PREPARING]: OrderStatus.READY,
  [OrderStatus.READY]: OrderStatus.COMPLETED,
};

function queueOrder(order: Order) {
  return { ...toOrderResponse(order), customerName: order.user.fullName };
}

@Injectable()
export class FulfillmentService {
  constructor(private readonly dataSource: DataSource) {}

  async list({ status, page, pageSize, search }: FulfillmentQueryDto) {
    const filters = { status: status ?? In(fulfillmentStatuses.slice(0, -1)) };
    const nameContains = Raw(
      (column) => `strpos(lower(${column}), lower(:queueSearch)) > 0`,
      { queueSearch: search },
    );
    const idStartsWith = Raw(
      (column) => `left(CAST(${column} AS text), length(:queueSearch)) = lower(:queueSearch)`,
      { queueSearch: search },
    );

    // Keep the page and the status totals on the same snapshot during concurrent transitions.
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const repository = manager.getRepository(Order);
      const [orders, total] = await repository.findAndCount({
        where: search ? [
          { ...filters, user: { fullName: nameContains } },
          { ...filters, id: idStartsWith },
        ] : filters,
        relations: { items: true, user: true },
        order: { updatedAt: 'DESC', id: 'DESC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      const rows = await repository.createQueryBuilder('order')
        .select('order.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('order.status IN (:...statuses)', { statuses: fulfillmentStatuses })
        .groupBy('order.status')
        .getRawMany<{ status: FulfillmentStatus; count: string }>();
      const counts: Record<FulfillmentStatus, number> = {
        PAID: 0,
        PREPARING: 0,
        READY: 0,
        COMPLETED: 0,
      };
      for (const row of rows) counts[row.status] = Number(row.count);

      return { items: orders.map(queueOrder), page, pageSize, total, counts };
    });
  }

  async transition(orderId: string, status: OrderStatus) {
    return this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException('Không tìm thấy đơn hàng.');
      if (nextStatus[order.status] !== status) {
        throw new ConflictException({
          code: 'INVALID_ORDER_TRANSITION',
          message: 'Đơn phải thanh toán thành công và được xử lý theo từng bước.',
        });
      }
      await orders.update(order.id, { status });
      return queueOrder(await orders.findOneOrFail({
        where: { id: order.id },
        relations: { items: true, user: true },
      }));
    });
  }
}
