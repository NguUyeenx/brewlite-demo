import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const product = {
  id: 'product-1',
  name: 'Latte BrewLite',
  basePrice: 45_000,
  stock: 12,
  imageUrl: null,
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

async function pauseForDemo(page: Page) {
  if (process.env.BREWLITE_RECORD_VIDEO === '1') {
    await page.waitForTimeout(700);
  }
}

test('customer can browse, register, pay, and view order history', async ({ page }) => {
  await page.goto('/');
  await pauseForDemo(page);

  await expect(
    page.getByRole('heading', { name: 'Một ly ngon, theo cách của bạn.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tùy chỉnh món' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('radio', { name: /Lớn/ }).check();
  await page.getByRole('checkbox', { name: /Trân châu/ }).check();
  await page.getByRole('button', { name: 'Thêm vào giỏ' }).click();
  await expect(page.locator('header').getByRole('status')).toHaveText('Đã thêm 1 × Latte BrewLite vào giỏ');
  await pauseForDemo(page);

  await page.getByRole('button', { name: 'Giỏ hàng (1)' }).click();
  await page.getByRole('button', { name: 'Đăng nhập để thanh toán' }).click();
  await page.getByRole('button', { name: /Chưa có tài khoản\? Đăng ký/ }).click();
  await page.getByLabel('Họ tên').fill('BrewLite Test');
  await page.getByLabel('Email').fill('brewlite@example.test');
  await page.getByLabel('Mật khẩu').fill('correct-horse-battery');
  await page.getByRole('button', { name: 'Đăng ký' }).click();
  await pauseForDemo(page);

  await page.getByRole('radio', { name: /Thẻ/ }).check();
  await page.getByRole('button', { name: 'Xác nhận đơn', exact: true }).click();
  await expect(page.getByText('Tổng thanh toán')).toBeVisible();
  let firstPaymentKey: string | undefined;
  let repeatOrders = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/orders') && request.method() === 'POST') repeatOrders += 1;
  });
  await page.route('**/payments', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    firstPaymentKey = route.request().headers()['idempotency-key'];
    expect(route.request().postDataJSON()).toMatchObject({ method: 'CARD' });
    await route.fetch();
    await route.fulfill({
      status: 503,
      headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:4173' },
      json: { message: 'Mất phản hồi mô phỏng' },
    });
  });
  await page.getByRole('button', { name: /^Thanh toán 60/ }).click();
  const checkoutActions = page.locator('.shop-pay-actions');
  await expect(checkoutActions.getByRole('status')).toContainText('Chưa xác nhận được thanh toán');
  await expect(checkoutActions.getByRole('status')).toBeInViewport();
  await expect(checkoutActions.getByRole('button', { name: 'Kiểm tra thanh toán' })).toBeVisible();
  await page.unroute('**/payments');
  await page.reload();
  await page.getByRole('button', { name: 'Tiếp tục thanh toán', exact: true }).click();
  const retry = page.waitForRequest((request) =>
    request.url().endsWith('/payments') && request.method() === 'POST');
  await page.getByRole('button', { name: 'Kiểm tra thanh toán' }).click();
  expect(firstPaymentKey).toBeTruthy();
  const retryRequest = await retry;
  expect(retryRequest.headers()['idempotency-key']).toBe(firstPaymentKey);
  expect(retryRequest.postDataJSON()).toMatchObject({ method: 'CARD' });
  expect(repeatOrders).toBe(0);
  await expect(
    page.getByRole('heading', { name: 'Đặt hàng thành công' }),
  ).toBeVisible();
  await page.getByText('Mã đơn đầy đủ', { exact: true }).click();
  await expect(page.getByText(order.id)).toBeVisible();
  await pauseForDemo(page);

  await page.getByRole('button', { name: 'Xem đơn hàng' }).click();
  await expect(
    page.getByRole('heading', { name: 'Lịch sử đơn hàng' }),
  ).toBeVisible();
  await expect(page.getByText('Đã thanh toán')).toBeVisible();
  await pauseForDemo(page);
});

test('keeps login feedback near the form and navigation compact at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route('**/auth/login', (route) => route.request().method() === 'POST'
    ? route.fulfill({
      status: 401,
      headers: { 'access-control-allow-origin': 'http://127.0.0.1:4173' },
      json: { code: 'INVALID_CREDENTIALS', message: 'Wrong email or password' },
    }) : route.continue());
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const header = await page.locator('.shop-header').boundingBox();
  expect(header?.height).toBeLessThanOrEqual(72);
  await expect(page.getByRole('button', { name: 'Giỏ hàng (0)' })).toBeInViewport();
  await navigation.getByRole('button', { name: 'Menu', exact: true }).click();
  await navigation.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const form = page.locator('form');
  await form.getByLabel('Email').fill('brewlite@example.test');
  await form.getByLabel('Mật khẩu').fill('incorrect-password');
  await form.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const alert = form.getByRole('alert');
  await expect(alert).toHaveText('Email hoặc mật khẩu chưa đúng.');
  await expect(alert).toBeFocused();
  await expect(alert).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a changed order shows status recovery instead of a new payment action', async ({ page }) => {
  const origin = 'http://127.0.0.1:4173';
  await page.route('**/payments', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 409, headers: { 'access-control-allow-origin': origin },
      json: { code: 'ORDER_NOT_PAYABLE', message: 'This Order is not in a payable state.' } })
    : route.continue());
  await page.route('**/orders/' + order.id, (route) => route.fulfill({
    status: 200, headers: { 'access-control-allow-origin': origin }, json: { ...order, status: 'PAID' },
  }));
  await page.goto('/');
  await page.evaluate(({ product, order }) => {
    sessionStorage.setItem('brewlite-access-token', 'test-access-token');
    const cart = JSON.stringify([{ productId: product.id, productName: product.name, basePrice: product.basePrice,
      sizeCode: 'M', toppingIds: [], quantity: 1 }]);
    localStorage.setItem('brewlite-cart-user-1', cart);
    sessionStorage.setItem('brewlite-checkout-user-1', JSON.stringify({
      cartSnapshot: cart, orderKey: 'test-order-key', method: 'WALLET', order,
    }));
  }, { product, order });
  await page.reload();
  await page.getByRole('button', { name: 'Tiếp tục thanh toán', exact: true }).click();
  await page.getByRole('button', { name: /^Thanh toán 60/ }).click();
  const actions = page.locator('.shop-pay-actions');
  await expect(actions.getByRole('status')).toContainText('Đơn đã đổi trạng thái');
  await expect(actions.getByRole('button', { name: /^Thanh toán 60/ })).toHaveCount(0);
  await actions.getByRole('button', { name: 'Kiểm tra trạng thái đơn' }).click();
  await expect(page.getByRole('heading', { name: 'Lịch sử đơn hàng' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Giỏ hàng (0)' })).toBeVisible();
});

test('filters menu, prices customizations and caps stock across sizes', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Tìm món' });
  await search.fill('khong co mon nay');
  await expect(page.getByText('Không có món phù hợp với bộ lọc.')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await search.fill('latte');

  await page.getByRole('button', { name: 'Tùy chỉnh món' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Tùy chỉnh món' }).click();
  await dialog.getByRole('radio', { name: /Lớn/ }).check();
  await dialog.getByRole('checkbox', { name: /Trân châu/ }).check();
  await expect(dialog.getByRole('button', { name: /Thêm vào giỏ/ })).toContainText('60.000');
  for (let quantity = 1; quantity < 11; quantity += 1) {
    await dialog.getByRole('button', { name: 'Tăng số ly' }).click();
  }
  await dialog.getByRole('button', { name: /Thêm vào giỏ/ }).click();
  await page.getByRole('button', { name: 'Tùy chỉnh món' }).click();
  await expect(dialog.getByRole('button', { name: 'Tăng số ly' })).toBeDisabled();
  await dialog.getByRole('button', { name: /Thêm vào giỏ/ }).click();
  await page.getByRole('button', { name: 'Giỏ hàng (12)' }).click();
  const increases = page.getByRole('button', { name: /Tăng số lượng/ });
  await expect(increases).toHaveCount(2);
  await expect(increases.nth(0)).toBeDisabled();
  await expect(increases.nth(1)).toBeDisabled();
});

test('opens the menu and keeps a temporary cart when browser storage is denied', async ({ page }) => {
  await page.addInitScript(() => {
    for (const property of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, property, {
        get() { throw new DOMException('Storage blocked', 'SecurityError'); },
      });
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Tùy chỉnh món' }).click();
  await page.getByRole('button', { name: 'Thêm vào giỏ' }).click();
  await page.getByRole('button', { name: 'Xem giỏ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Giỏ hàng', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: product.name, exact: true })).toBeVisible();
});

test.describe('offline app shell', () => {
  test.use({ serviceWorkers: 'allow' });

  test('serves the cached app shell and manifest without a network', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Một ly ngon, theo cách của bạn.' }),
    ).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    const manifest = await page.evaluate(async () => {
      const response = await fetch('/manifest.webmanifest');
      return { ok: response.ok, body: await response.json() };
    });
    expect(manifest.ok).toBeTruthy();
    expect(manifest.body.name).toContain('BrewLite');

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Một ly ngon, theo cách của bạn.' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: product.name }),
    ).toBeVisible();
    await page.goto('/staff');
    await expect(page.getByRole('heading', { name: 'Đơn hàng tại quầy' })).toBeVisible();
    await context.setOffline(true);
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Một ly ngon, theo cách của bạn.' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: product.name }),
    ).toBeVisible();
  });
});
