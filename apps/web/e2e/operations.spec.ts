import { expect, test } from '@playwright/test';

const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('staff logs in, advances paid order through counter states, and confirms delivery', async ({ page }) => {
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await navigation.getByRole('button', { name: 'Menu', exact: true }).click();
  await navigation.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

  await page.getByLabel('Email').fill('staff@brew.vn');
  await page.getByLabel('Mật khẩu').fill('12345678');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.getByRole('heading', { name: 'Đơn hàng tại quầy' })).toBeVisible();
  await expect(page.getByText('Minh Anh')).toBeVisible();

  await page.getByRole('button', { name: 'Nhận đơn và pha chế' }).click();
  await expect(page.getByRole('button', { name: 'Báo sẵn sàng' })).toBeVisible();

  await page.getByRole('button', { name: 'Báo sẵn sàng' }).click();
  await expect(page.getByRole('button', { name: 'Xác nhận đã giao' })).toBeVisible();

  await page.getByRole('button', { name: 'Xác nhận đã giao' }).click();
  await expect(page.getByRole('heading', { name: 'Xác nhận giao đơn' })).toBeVisible();
  await page.getByRole('button', { name: 'Xác nhận giao đơn' }).click();

  await page.getByRole('button', { name: /Đã giao/ }).click();
  await expect(page.getByText('Minh Anh')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('admin manages accounts, views overview KPIs, adds a drink, and restocks inventory', async ({ page }) => {
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await navigation.getByRole('button', { name: 'Menu', exact: true }).click();
  await navigation.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

  await page.getByLabel('Email').fill('admin@brew.vn');
  await page.getByLabel('Mật khẩu').fill('12345678');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Quản trị & tài khoản' })).toBeVisible();
  await expect(page.getByLabel('Tổng quan vận hành')).toBeVisible();

  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Họ và tên').fill('Nhân viên Mới');
  await dialog.getByLabel('Email').fill('new.staff@brewlite.local');
  await dialog.getByLabel('Mật khẩu').fill('StaffPassword!2026');
  await dialog.getByLabel('Vai trò').selectOption('STAFF');
  await dialog.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.getByText('Đã tạo tài khoản Nhân viên Mới')).toBeVisible();

  await page.getByRole('link', { name: 'Thực đơn & kho' }).click();
  await expect(page).toHaveURL(/\/admin\/menu$/);
  await expect(page.getByRole('heading', { name: 'Thực đơn & tồn kho' })).toBeVisible();

  await page.getByRole('button', { name: 'Thêm món mới', exact: true }).click();
  const productDialog = page.getByRole('dialog');
  await productDialog.getByLabel('Tên món').fill('Bạc xỉu đá');
  await productDialog.getByLabel('Giá cơ bản (VND)').fill('38000');
  await productDialog.getByLabel('Tồn kho').fill('15');
  await productDialog.getByLabel('Tải ảnh sản phẩm từ máy').setInputFiles({
    name: 'bac-xiu.png',
    mimeType: 'image/png',
    buffer: Buffer.from(SAMPLE_PNG_BASE64, 'base64'),
  });
  await expect(productDialog.getByText(/Đã tải ảnh lên/)).toBeVisible();
  await expect(productDialog.locator('img[alt="Bạc xỉu đá"]')).toBeVisible();
  await expect.poll(async () =>
    productDialog.locator('img[alt="Bạc xỉu đá"]').evaluate((el) => (el as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  await productDialog.getByRole('button', { name: 'Thêm món' }).click();
  await expect(page.getByText('Đã thêm món Bạc xỉu đá')).toBeVisible();
  await expect.poll(async () =>
    page.locator('img[alt="Bạc xỉu đá"]').first().evaluate((el) => (el as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);

  await page.getByRole('button', { name: '+10 kho' }).first().click();
  await expect(page.getByText(/Đã nhập thêm 10 ly/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('signed-in user updates own display name, email with password confirmation, and password', async ({ page }) => {
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await navigation.getByRole('button', { name: 'Menu', exact: true }).click();
  await navigation.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

  await page.getByLabel('Email').fill('self@brew.vn');
  await page.getByLabel('Mật khẩu').fill('12345678');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

  await navigation.getByRole('button', { name: 'Menu', exact: true }).click();
  await navigation.getByRole('button', { name: 'Hồ sơ', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Thông tin tài khoản' })).toBeVisible();

  await dialog.getByLabel('Họ và tên').fill('Nguyễn Minh Trí');
  await dialog.getByLabel('Email đăng nhập').fill('minhtri.new@brew.vn');
  await expect(dialog.getByLabel('Mật khẩu hiện tại để xác nhận đổi email')).toBeVisible();

  await dialog.getByLabel('Mật khẩu hiện tại để xác nhận đổi email').fill('wrong-password');
  await dialog.getByRole('button', { name: 'Lưu thông tin' }).click();
  await expect(dialog.getByText('Mật khẩu hiện tại chưa đúng.')).toBeVisible();

  await dialog.getByLabel('Mật khẩu hiện tại để xác nhận đổi email').fill('12345678');
  await dialog.getByRole('button', { name: 'Lưu thông tin' }).click();
  await expect(dialog.getByText(/Đã cập nhật hồ sơ và đổi email/)).toBeVisible();
  await expect(dialog.getByText(/minhtri\.new@brew\.vn/)).toBeVisible();

  await dialog.getByRole('tab', { name: 'Đổi mật khẩu' }).click();
  await dialog.getByLabel('Mật khẩu hiện tại').fill('12345678');
  await dialog.getByLabel('Mật khẩu mới', { exact: true }).fill('87654321');
  await dialog.getByLabel('Xác nhận mật khẩu mới').fill('87654321');
  await dialog.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();
  await expect(dialog.getByText(/Đã đổi mật khẩu thành công/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
