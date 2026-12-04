import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import AppDataSource from '../src/data-source';
import { InventoryReservation } from '../src/inventory/inventory-reservation.entity';
import { Order } from '../src/orders/order.entity';
import { OrderItem } from '../src/orders/order-item.entity';
import { PaymentAttempt } from '../src/payments/payment-attempt.entity';
import { seedDemoProducts } from '../src/products/demo-products.seed';
import { Product } from '../src/products/product.entity';
import { User, UserRole } from '../src/users/user.entity';
import { PasswordHasherService } from '../src/auth/password-hasher.service';

interface AuthResponse {
  accessToken: string;
  user: { id: string; fullName: string; email: string };
}

describe('BrewLite checkout (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let productId: string;
  let customerEmail: string;
  const operatorIds: string[] = [];
  const createdProductIds: string[] = [];

  beforeAll(async () => {
    dataSource = AppDataSource;
    await dataSource.initialize();
    await dataSource.runMigrations();
    await dataSource.transaction((manager) => seedDemoProducts(manager));

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  }, 60_000);

  afterAll(async () => {
    try {
      if (app) {
        await app.close();
      }
      if (!dataSource?.isInitialized) return;

      if (customerEmail) {
        const user = await dataSource.getRepository(User).findOneBy({
          email: customerEmail,
        });
        if (user) {
          const orders = await dataSource
            .getRepository(Order)
            .findBy({ userId: user.id });
          const orderIds = orders.map(({ id }) => id);
          if (orderIds.length > 0) {
            await dataSource
              .getRepository(PaymentAttempt)
              .delete({ orderId: In(orderIds) });
            await dataSource.query(
              'DELETE FROM "inventory_reservation_items" WHERE "reservationId" IN (SELECT "id" FROM "inventory_reservations" WHERE "orderId" = ANY($1::uuid[]))',
              [orderIds],
            );
            await dataSource
              .getRepository(InventoryReservation)
              .delete({ orderId: In(orderIds) });
            await dataSource
              .getRepository(OrderItem)
              .delete({ orderId: In(orderIds) });
            await dataSource.getRepository(Order).delete(orderIds);
          }
          await dataSource.getRepository(User).delete(user.id);
        }
      }
      if (productId) {
        await dataSource.getRepository(Product).delete(productId);
      }
      if (createdProductIds.length > 0) {
        await dataSource.getRepository(Product).delete(createdProductIds);
      }
      if (operatorIds.length > 0) {
        await dataSource.getRepository(User).delete(operatorIds);
      }
    } finally {
      if (dataSource?.isInitialized) {
        await dataSource.destroy();
      }
    }
  }, 60_000);

  it('checks the API health endpoint', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'ok',
          database: 'connected',
        });
      });
  });

  it('loads the menu, registers and logs in, places an order, and confirms payment', async () => {
    productId = randomUUID();
    await dataSource.getRepository(Product).insert({
      id: productId,
      name: 'E2E Menu Product',
      basePrice: 35000,
      stock: 3,
      imageUrl: null,
    });

    const menu = await request(app.getHttpServer())
      .get('/products')
      .expect(200);
    expect(menu.body).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: productId })]),
    );

    customerEmail = `e2e-${randomUUID()}@brewlite.test`;
    const registration = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'BrewLite E2E Customer',
        email: customerEmail,
        password: 'integration-password-1',
      })
      .expect(201);
    expect((registration.body as AuthResponse).user.email).toBe(customerEmail);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: customerEmail, password: 'integration-password-1' })
      .expect(200);
    const accessToken = (login.body as AuthResponse).accessToken;
    expect(accessToken).toBeTruthy();
    const customerAuth = `Bearer ${accessToken}`;

    const adminPassword = 'local-admin-example-only-123';
    const admin = await dataSource.getRepository(User).save({
      email: `admin-${randomUUID()}@brewlite.test`,
      fullName: 'E2E Admin',
      role: UserRole.ADMIN,
      passwordHash: await new PasswordHasherService().hash(adminPassword),
    });
    operatorIds.push(admin.id);
    const adminLogin = await request(app.getHttpServer()).post('/auth/login')
      .send({ email: admin.email, password: adminPassword }).expect(200);
    const adminAuth = `Bearer ${(adminLogin.body as AuthResponse).accessToken}`;
    const staffForm = {
      email: `staff-${randomUUID()}@brewlite.test`,
      fullName: 'E2E Staff',
      password: 'local-staff-example-only-123',
      role: UserRole.STAFF,
    };
    await request(app.getHttpServer()).get('/admin/users').set('Authorization', customerAuth).expect(403);
    await request(app.getHttpServer()).get('/staff/orders').set('Authorization', customerAuth).expect(403);
    await request(app.getHttpServer()).post('/auth/register').send(staffForm).expect(400);
    const staff = await request(app.getHttpServer()).post('/admin/users')
      .set('Authorization', adminAuth).send(staffForm).expect(201);
    const staffAccount = staff.body as { id: string; role: string; passwordHash?: string };
    operatorIds.push(staffAccount.id);
    expect(staffAccount.role).toBe(UserRole.STAFF);
    expect(staffAccount.passwordHash).toBeUndefined();
    const accountSearch = await request(app.getHttpServer()).get('/admin/users')
      .query({ search: `  ${staffForm.email.toUpperCase()}  `, role: 'STAFF', active: 'true', pageSize: '1' })
      .set('Authorization', adminAuth).expect(200);
    expect(accountSearch.body).toMatchObject({
      page: 1,
      pageSize: 1,
      total: 1,
      items: [expect.objectContaining({ id: staffAccount.id, isActive: true })],
    });
    const accountNameSearch = await request(app.getHttpServer()).get('/admin/users')
      .query({ search: staffForm.fullName.toLowerCase(), role: 'STAFF' })
      .set('Authorization', adminAuth).expect(200);
    expect(accountNameSearch.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: staffAccount.id })]));
    const accountFilter = await request(app.getHttpServer()).get('/admin/users')
      .query({ search: staffForm.email, role: 'CUSTOMER' })
      .set('Authorization', adminAuth).expect(200);
    expect(accountFilter.body).toMatchObject({ total: 0, items: [] });
    const literalAccountSearch = await request(app.getHttpServer()).get('/admin/users')
      .query({ search: staffForm.email.replace('@', '_') })
      .set('Authorization', adminAuth).expect(200);
    expect(literalAccountSearch.body).toMatchObject({ total: 0, items: [] });
    await request(app.getHttpServer()).get('/admin/users?active=yes').set('Authorization', adminAuth).expect(400);
    const staffLogin = await request(app.getHttpServer()).post('/auth/login')
      .send({ email: staffForm.email, password: staffForm.password }).expect(200);
    const staffAuth = `Bearer ${(staffLogin.body as AuthResponse).accessToken}`;
    await request(app.getHttpServer()).get('/admin/users').set('Authorization', staffAuth).expect(403);
    await request(app.getHttpServer()).put(`/admin/users/${admin.id}`).set('Authorization', adminAuth)
      .send({ fullName: admin.fullName, role: UserRole.CUSTOMER, isActive: false }).expect(409);

    const order = await request(app.getHttpServer())
      .post('/orders')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId, quantity: 1, sizeCode: 'M', toppingIds: [] }],
      })
      .expect(201);
    expect(order.body.status).toBe('PENDING');
    const orderId = (order.body as { id: string }).id;
    const staffStatusPath = `/staff/orders/${orderId}/status`;
    const pendingQueue = await request(app.getHttpServer()).get('/staff/orders')
      .query({ search: orderId.slice(0, 8) }).set('Authorization', staffAuth).expect(200);
    expect(pendingQueue.body.items).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: orderId })]));
    type QueueCounts = { PAID: number; PREPARING: number; READY: number; COMPLETED: number };
    const beforePayment = (pendingQueue.body as { counts: QueueCounts }).counts;
    expect(beforePayment).toEqual({ PAID: expect.any(Number), PREPARING: expect.any(Number), READY: expect.any(Number), COMPLETED: expect.any(Number) });
    await request(app.getHttpServer()).patch(staffStatusPath).set('Authorization', staffAuth)
      .send({ status: 'PREPARING' }).expect(409);

    const payment = await request(app.getHttpServer())
      .post('/payments')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({ orderId, method: 'CARD' })
      .expect(200);
    expect(payment.body).toMatchObject({
      status: 'SUCCESS',
      orderStatus: 'PAID',
    });

    const confirmation = await request(app.getHttpServer())
      .get(`/orders/${order.body.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(confirmation.body.status).toBe('PAID');
    expect(confirmation.body.reservations[0].status).toBe('CONSUMED');
    await request(app.getHttpServer()).delete(`/orders/${orderId}`).set('Authorization', customerAuth).expect(409);

    const paidQueue = await request(app.getHttpServer()).get('/staff/orders?status=PAID')
      .query({ search: ` ${orderId.slice(0, 8).toUpperCase()} `, pageSize: '1' })
      .set('Authorization', staffAuth).expect(200);
    expect(paidQueue.body).toMatchObject({
      items: [expect.objectContaining({ id: orderId })],
      counts: { ...beforePayment, PAID: beforePayment.PAID + 1 },
    });
    const namedQueue = await request(app.getHttpServer()).get('/staff/orders?status=PAID')
      .query({ search: 'brewlite e2e customer' }).set('Authorization', staffAuth).expect(200);
    expect(namedQueue.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: orderId })]));
    const emptyQueue = await request(app.getHttpServer()).get('/staff/orders?status=PAID')
      .query({ search: 'BrewLite%E2E Customer', page: '2', pageSize: '1' })
      .set('Authorization', staffAuth).expect(200);
    expect(emptyQueue.body).toMatchObject({ items: [], total: 0, counts: paidQueue.body.counts });
    const otherStatus = await request(app.getHttpServer()).get('/staff/orders?status=READY')
      .query({ search: orderId }).set('Authorization', staffAuth).expect(200);
    expect(otherStatus.body).toMatchObject({ items: [], total: 0, counts: paidQueue.body.counts });
    await request(app.getHttpServer()).patch(staffStatusPath).set('Authorization', customerAuth)
      .send({ status: 'PREPARING' }).expect(403);
    await request(app.getHttpServer()).patch(staffStatusPath).set('Authorization', staffAuth)
      .send({ status: 'READY' }).expect(409);
    for (const status of ['PREPARING', 'READY', 'COMPLETED']) {
      const updated = await request(app.getHttpServer()).patch(staffStatusPath)
        .set('Authorization', staffAuth).send({ status }).expect(200);
      expect(updated.body.status).toBe(status);
    }
    const completedQueue = await request(app.getHttpServer()).get('/staff/orders?status=COMPLETED')
      .query({ search: orderId }).set('Authorization', staffAuth).expect(200);
    expect(completedQueue.body).toMatchObject({
      items: [expect.objectContaining({ id: orderId })],
      counts: { ...beforePayment, COMPLETED: beforePayment.COMPLETED + 1 },
    });
    const history = await request(app.getHttpServer()).get('/orders/me')
      .set('Authorization', customerAuth).expect(200);
    expect(history.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: orderId, status: 'COMPLETED' }),
    ]));

    const edit = { fullName: staffForm.fullName, role: UserRole.STAFF, isActive: false };
    await request(app.getHttpServer()).put(`/admin/users/${staffAccount.id}`)
      .set('Authorization', adminAuth).send(edit).expect(200);
    const lockedAccounts = await request(app.getHttpServer()).get('/admin/users')
      .query({ search: staffForm.email, active: 'false' }).set('Authorization', adminAuth).expect(200);
    expect(lockedAccounts.body).toMatchObject({
      total: 1,
      items: [expect.objectContaining({ id: staffAccount.id, isActive: false })],
    });
    await request(app.getHttpServer()).get('/staff/orders').set('Authorization', staffAuth).expect(401);
    await request(app.getHttpServer()).put(`/admin/users/${staffAccount.id}`)
      .set('Authorization', adminAuth).send({ ...edit, isActive: true, password: 'Staff-New-Demo-Password!27' }).expect(200);
    await request(app.getHttpServer()).get('/staff/orders').set('Authorization', staffAuth).expect(401);
    await request(app.getHttpServer()).post('/auth/login').send({ email: staffForm.email, password: staffForm.password }).expect(401);
    expect(
      await dataSource.getRepository(Product).findOneByOrFail({ id: productId }),
    ).toMatchObject({ stock: 2 });
    const unpaid = await request(app.getHttpServer()).post('/orders')
      .set('Authorization', customerAuth).set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId, quantity: 1, sizeCode: 'M', toppingIds: [] }] }).expect(201);
    const unpaidId = (unpaid.body as { id: string }).id;
    await request(app.getHttpServer()).delete(`/orders/${unpaidId}`).set('Authorization', staffAuth).expect(401);
    await request(app.getHttpServer()).delete(`/orders/${unpaidId}`).set('Authorization', customerAuth).expect(204);
    await request(app.getHttpServer()).delete(`/orders/${unpaidId}`).set('Authorization', customerAuth).expect(204);
    expect(await dataSource.getRepository(Product).findOneByOrFail({ id: productId })).toMatchObject({ stock: 2 });

    await request(app.getHttpServer()).get('/admin/overview').set('Authorization', customerAuth).expect(403);
    await request(app.getHttpServer()).get('/admin/products').set('Authorization', customerAuth).expect(403);
    const overview = await request(app.getHttpServer()).get('/admin/overview')
      .set('Authorization', adminAuth).expect(200);
    expect(overview.body).toMatchObject({
      revenuePaid: expect.any(Number),
      activeQueueCount: expect.any(Number),
      accounts: { total: expect.any(Number), active: expect.any(Number) },
      inventory: { total: expect.any(Number), lowStockCount: expect.any(Number), outOfStockCount: expect.any(Number) },
    });

    const createdDrinkName = `E2E Espresso ${randomUUID().slice(0, 6)}`;
    const createdProduct = await request(app.getHttpServer())
      .post('/admin/products')
      .set('Authorization', adminAuth)
      .send({ name: createdDrinkName, basePrice: 42000, stock: 3 })
      .expect(201);
    const createdProductId = (createdProduct.body as { id: string }).id;
    createdProductIds.push(createdProductId);

    await request(app.getHttpServer())
      .post('/admin/products')
      .set('Authorization', adminAuth)
      .send({ name: `  ${createdDrinkName.toLowerCase()}  `, basePrice: 42000, stock: 3 })
      .expect(409);

    const lowStockList = await request(app.getHttpServer())
      .get('/admin/products')
      .query({ search: createdDrinkName, stockStatus: 'low_stock' })
      .set('Authorization', adminAuth)
      .expect(200);
    expect(lowStockList.body.items).toEqual([expect.objectContaining({ id: createdProductId, stock: 3 })]);

    const restocked = await request(app.getHttpServer())
      .patch(`/admin/products/${createdProductId}`)
      .set('Authorization', adminAuth)
      .send({ stock: 18, basePrice: 44000 })
      .expect(200);
    expect(restocked.body).toMatchObject({ id: createdProductId, stock: 18, basePrice: 44000 });

    // Self-service profile, email, and password rotation for authenticated customer
    const renamed = await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', customerAuth)
      .send({ fullName: 'BrewLite Customer Updated' })
      .expect(200);
    expect((renamed.body as AuthResponse).user).toMatchObject({
      fullName: 'BrewLite Customer Updated',
      email: customerEmail,
    });

    await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', customerAuth)
      .send({ email: `next-${randomUUID()}@brewlite.test`, currentPassword: 'wrong-password' })
      .expect(400);

    const nextCustomerEmail = `e2e-updated-${randomUUID()}@brewlite.test`;
    const emailUpdated = await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', customerAuth)
      .send({ email: nextCustomerEmail, currentPassword: 'integration-password-1' })
      .expect(200);
    customerEmail = nextCustomerEmail;
    const postEmailToken = (emailUpdated.body as AuthResponse).accessToken;
    expect((emailUpdated.body as AuthResponse).user.email).toBe(nextCustomerEmail);
    await request(app.getHttpServer()).get('/auth/me').set('Authorization', customerAuth).expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${postEmailToken}`)
      .expect(200);

    const nextCustomerPassword = 'integration-password-2';
    await request(app.getHttpServer())
      .patch('/auth/me/password')
      .set('Authorization', `Bearer ${postEmailToken}`)
      .send({ currentPassword: 'wrong-password', newPassword: nextCustomerPassword })
      .expect(400);
    const passwordUpdated = await request(app.getHttpServer())
      .patch('/auth/me/password')
      .set('Authorization', `Bearer ${postEmailToken}`)
      .send({ currentPassword: 'integration-password-1', newPassword: nextCustomerPassword })
      .expect(200);
    const postPasswordToken = (passwordUpdated.body as AuthResponse).accessToken;
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${postEmailToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${postPasswordToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: nextCustomerEmail, password: 'integration-password-1' })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: nextCustomerEmail, password: nextCustomerPassword })
      .expect(200);
  }, 30_000);
});
