import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const product = {
  id: 'product-1',
  name: 'Latte BrewLite',
  basePrice: 45_000,
  stock: 12,
  imageUrl: null,
};

const pricing = {
  currency: 'VND',
  sizes: [
    { code: 'M', name: 'Vừa', priceAdjustment: 0 },
    { code: 'L', name: 'Lớn', priceAdjustment: 10_000 },
  ],
  toppings: [{ id: 'topping-1', name: 'Trân châu', priceAdjustment: 5_000 }],
};

const order = {
  id: 'order-12345678',
  status: 'PENDING',
  totalAmount: 60_000,
  createdAt: '2026-11-15T00:00:00.000Z',
  items: [
    {
      id: 'item-1',
      productName: product.name,
      quantity: 1,
      unitPrice: 60_000,
      lineTotal: 60_000,
      sizeSnapshot: { name: 'Lớn' },
      toppingsSnapshot: [{ name: 'Trân châu' }],
    },
  ],
};

const customer = {
  id: 'user-1',
  fullName: 'BrewLite Test',
  email: 'brewlite@example.test',
  role: 'CUSTOMER',
};

const staffUser = {
  id: 'staff-1',
  fullName: 'Nhân viên Pha chế',
  email: 'staff@brew.vn',
  role: 'STAFF',
};

const adminUser = {
  id: 'admin-1',
  fullName: 'Quản trị BrewLite',
  email: 'admin@brew.vn',
  role: 'ADMIN',
};

const selfUser = {
  id: 'self-1',
  fullName: 'Khách tự đổi',
  email: 'self@brew.vn',
  role: 'CUSTOMER',
};
let selfUserPassword = '12345678';
let selfTokenVersion = 1;

const managedUsers = [
  { ...adminUser, isActive: true, createdAt: '2026-11-15T00:00:00.000Z' },
  { ...staffUser, isActive: true, createdAt: '2026-11-15T00:00:00.000Z' },
  { ...customer, isActive: true, createdAt: '2026-11-15T00:00:00.000Z' },
];

const staffOrders = [
  {
    id: 'cafe0001-0000-4000-8000-000000000001',
    customerName: 'Minh Anh',
    status: 'PAID',
    totalAmount: 55_000,
    createdAt: new Date().toISOString(),
    items: [
      {
        id: 'q-item-1',
        productName: 'Cà phê Muối',
        quantity: 1,
        sizeSnapshot: { name: 'Lớn' },
        toppingsSnapshot: [{ name: 'Kem cheese' }],
      },
    ],
  },
];

const adminCatalog = [
  { ...product },
  {
    id: 'product-2',
    name: 'Trà Tắc',
    basePrice: 25_000,
    stock: 3,
    imageUrl: null,
  },
];

const uploadedImages = new Map();

function readRawBody(request) {
  return new Promise((resolve) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function readJsonBody(request) {
  return readRawBody(request).then((raw) => {
    try {
      return raw.length ? JSON.parse(raw.toString('utf8')) : {};
    } catch {
      return {};
    }
  });
}

function resolveIdentity(request) {
  const auth = request.headers.authorization ?? '';
  if (auth.includes('admin-access-token')) return adminUser;
  if (auth.includes('staff-access-token')) return staffUser;
  if (auth.includes('self-access-token')) return selfUser;
  return customer;
}

const server = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:4173');
  response.setHeader(
    'Access-Control-Allow-Headers',
    'Accept, Content-Type, Authorization, Idempotency-Key',
  );
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');

  if (request.method === 'OPTIONS') {
    response.writeHead(204).end();
    return;
  }

  const url = new URL(request.url, 'http://127.0.0.1:4174');
  let statusCode = 200;
  let body;

  if (request.method === 'GET' && url.pathname === '/products') {
    body = [product];
  } else if (request.method === 'GET' && /^\/products\/images\/[^/]+$/.test(url.pathname)) {
    const imageId = url.pathname.split('/')[3];
    const stored = uploadedImages.get(imageId);
    if (!stored) {
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ code: 'IMAGE_NOT_FOUND', message: 'Image not found.' }));
      return;
    }
    response.writeHead(200, {
      'Content-Type': stored.mimeType,
      'Content-Length': String(stored.data.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    response.end(stored.data);
    return;
  } else if (request.method === 'GET' && url.pathname === '/products/product-1') {
    body = product;
  } else if (request.method === 'GET' && url.pathname === '/pricing/options') {
    body = pricing;
  } else if (request.method === 'GET' && url.pathname === '/auth/me') {
    body = resolveIdentity(request);
  } else if (request.method === 'PATCH' && url.pathname === '/auth/me') {
    const actor = resolveIdentity(request);
    const payload = await readJsonBody(request);
    const nextEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined;
    const emailChanged = Boolean(nextEmail && nextEmail !== actor.email.toLowerCase());
    if (emailChanged && payload.currentPassword !== selfUserPassword) {
      statusCode = 400;
      body = { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect.' };
    } else if (emailChanged && nextEmail === adminUser.email) {
      statusCode = 409;
      body = { code: 'EMAIL_ALREADY_REGISTERED', message: 'An account with this email already exists.' };
    } else {
      if (typeof payload.fullName === 'string' && payload.fullName.trim()) {
        actor.fullName = payload.fullName.trim();
      }
      if (emailChanged && nextEmail) {
        actor.email = nextEmail;
        selfTokenVersion += 1;
      }
      body = { accessToken: `self-access-token-v${selfTokenVersion}`, user: actor };
    }
  } else if (request.method === 'PATCH' && url.pathname === '/auth/me/password') {
    const actor = resolveIdentity(request);
    const payload = await readJsonBody(request);
    if (payload.currentPassword !== selfUserPassword) {
      statusCode = 400;
      body = { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect.' };
    } else if (payload.newPassword === selfUserPassword) {
      statusCode = 400;
      body = { code: 'PASSWORD_UNCHANGED', message: 'New password must be different from the current password.' };
    } else {
      selfUserPassword = payload.newPassword;
      selfTokenVersion += 1;
      body = { accessToken: `self-access-token-v${selfTokenVersion}`, user: actor };
    }
  } else if (request.method === 'POST' && url.pathname === '/auth/register') {
    body = { accessToken: 'test-access-token', user: customer };
  } else if (request.method === 'POST' && url.pathname === '/auth/login') {
    const payload = await readJsonBody(request);
    if (payload.email === adminUser.email) {
      body = { accessToken: 'admin-access-token', user: adminUser };
    } else if (payload.email === staffUser.email) {
      body = { accessToken: 'staff-access-token', user: staffUser };
    } else if (payload.email === selfUser.email) {
      body = { accessToken: `self-access-token-v${selfTokenVersion}`, user: selfUser };
    } else {
      body = { accessToken: 'test-access-token', user: customer };
    }
  } else if (request.method === 'POST' && url.pathname === '/orders') {
    statusCode = 201;
    body = order;
  } else if (request.method === 'POST' && url.pathname === '/payments') {
    body = {
      paymentAttemptId: 'payment-1',
      orderId: order.id,
      status: 'SUCCESS',
      amount: order.totalAmount,
      orderStatus: 'PAID',
    };
  } else if (request.method === 'GET' && url.pathname === '/orders/me') {
    body = {
      items: [{ ...order, status: 'PAID' }],
      page: 1,
      pageSize: 20,
      total: 1,
    };
  } else if (request.method === 'GET' && url.pathname === '/staff/orders') {
    const statusFilter = url.searchParams.get('status');
    const counts = { PAID: 0, PREPARING: 0, READY: 0, COMPLETED: 0 };
    for (const item of staffOrders) counts[item.status] += 1;
    const items = statusFilter
      ? staffOrders.filter((item) => item.status === statusFilter)
      : staffOrders.filter((item) => item.status !== 'COMPLETED');
    body = { items, page: 1, pageSize: 12, total: items.length, counts };
  } else if (request.method === 'PATCH' && /^\/staff\/orders\/[^/]+\/status$/.test(url.pathname)) {
    const id = url.pathname.split('/')[3];
    const payload = await readJsonBody(request);
    const target = staffOrders.find((item) => item.id === id);
    if (!target) {
      response.writeHead(404).end();
      return;
    }
    target.status = payload.status;
    body = target;
  } else if (request.method === 'GET' && url.pathname === '/admin/overview') {
    body = {
      revenuePaid: staffOrders.reduce((sum, item) => sum + item.totalAmount, 0),
      activeQueueCount: staffOrders.filter((item) => item.status !== 'COMPLETED').length,
      ordersByStatus: {
        PENDING: 0,
        PAID: staffOrders.filter((item) => item.status === 'PAID').length,
        PREPARING: staffOrders.filter((item) => item.status === 'PREPARING').length,
        READY: staffOrders.filter((item) => item.status === 'READY').length,
        COMPLETED: staffOrders.filter((item) => item.status === 'COMPLETED').length,
        PAYMENT_FAILED: 0,
        CANCELLED: 0,
      },
      accounts: {
        total: managedUsers.length,
        active: managedUsers.filter((u) => u.isActive).length,
        byRole: {
          CUSTOMER: managedUsers.filter((u) => u.role === 'CUSTOMER').length,
          STAFF: managedUsers.filter((u) => u.role === 'STAFF').length,
          ADMIN: managedUsers.filter((u) => u.role === 'ADMIN').length,
        },
      },
      inventory: {
        total: adminCatalog.length,
        lowStockCount: adminCatalog.filter((p) => p.stock > 0 && p.stock <= 5).length,
        outOfStockCount: adminCatalog.filter((p) => p.stock <= 0).length,
        lowStockItems: adminCatalog.filter((p) => p.stock <= 5),
      },
    };
  } else if (request.method === 'GET' && url.pathname === '/admin/users') {
    body = { items: managedUsers, page: 1, pageSize: 12, total: managedUsers.length };
  } else if (request.method === 'POST' && url.pathname === '/admin/users') {
    const payload = await readJsonBody(request);
    const created = {
      id: `user-${managedUsers.length + 1}`,
      fullName: payload.fullName,
      email: payload.email,
      role: payload.role,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    managedUsers.unshift(created);
    statusCode = 201;
    body = created;
  } else if (request.method === 'GET' && url.pathname === '/admin/products') {
    const stockStatus = url.searchParams.get('stockStatus');
    const counts = {
      total: adminCatalog.length,
      inStock: adminCatalog.filter((p) => p.stock > 0).length,
      lowStock: adminCatalog.filter((p) => p.stock > 0 && p.stock <= 5).length,
      outOfStock: adminCatalog.filter((p) => p.stock <= 0).length,
    };
    const items = adminCatalog.filter((p) => {
      if (stockStatus === 'in_stock') return p.stock > 0;
      if (stockStatus === 'low_stock') return p.stock > 0 && p.stock <= 5;
      if (stockStatus === 'out_of_stock') return p.stock <= 0;
      return true;
    });
    body = { items, page: 1, pageSize: 12, total: items.length, counts };
  } else if (request.method === 'POST' && url.pathname === '/admin/products/images') {
    const raw = await readRawBody(request);
    const form = await new Response(raw, {
      headers: { 'content-type': request.headers['content-type'] ?? '' },
    }).formData();
    const file = form.get('file');
    const bytes = file && typeof file !== 'string' ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
    const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isWebp = bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
    const mimeType = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null;
    if (!bytes.length) {
      statusCode = 400;
      body = { code: 'IMAGE_FILE_REQUIRED', message: 'Image file is required.' };
    } else if (!mimeType) {
      statusCode = 400;
      body = { code: 'UNSUPPORTED_IMAGE_TYPE', message: 'Unsupported image type.' };
    } else {
      const id = randomUUID();
      uploadedImages.set(id, { mimeType, data: bytes });
      statusCode = 201;
      body = { id, imageUrl: `/products/images/${id}`, mimeType, sizeBytes: bytes.length };
    }
  } else if (request.method === 'POST' && url.pathname === '/admin/products') {
    const payload = await readJsonBody(request);
    const created = {
      id: `product-${adminCatalog.length + 1}`,
      name: payload.name,
      basePrice: payload.basePrice,
      stock: payload.stock,
      imageUrl: payload.imageUrl ?? null,
    };
    adminCatalog.push(created);
    statusCode = 201;
    body = created;
  } else if (request.method === 'PATCH' && /^\/admin\/products\/[^/]+$/.test(url.pathname)) {
    const id = url.pathname.split('/')[3];
    const payload = await readJsonBody(request);
    const target = adminCatalog.find((p) => p.id === id);
    if (!target) {
      response.writeHead(404).end();
      return;
    }
    if (payload.name !== undefined) target.name = payload.name;
    if (payload.basePrice !== undefined) target.basePrice = payload.basePrice;
    if (payload.stock !== undefined) target.stock = payload.stock;
    if (payload.imageUrl !== undefined) target.imageUrl = payload.imageUrl;
    body = target;
  } else {
    response.writeHead(404).end();
    return;
  }

  response.writeHead(statusCode, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
});

server.listen(4174, '127.0.0.1');
