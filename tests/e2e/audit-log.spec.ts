import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, confirmTransferAsAdmin, placeTransferOrder, signIn, signInTo, switchAccount } from './helpers';

const DISH = 'ec-sp-005';

test('[US-14.1][AC-1] confirming a transfer shows up in 操作紀錄 under today, with the admin, the action and a link to the order', async ({ page }) => {
  await page.goto(`/products/${DISH}`);
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911666501');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);

  await page.goto('/admin/audit');
  const row = page.getByRole('listitem').filter({ hasText: order.number });
  await expect(row).toContainText('林經理・確認入帳・');
  await expect(row).toContainText('NT$');
  await expect(row.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '修改' })).toHaveCount(0);

  await page.getByLabel('動作').selectOption('payment_confirmed');
  await page.getByRole('button', { name: '篩選' }).click();
  await expect(page).toHaveURL(/action=payment_confirmed/);
  await expect(page.getByRole('listitem').filter({ hasText: order.number })).toBeVisible();
  await page.getByRole('listitem').filter({ hasText: order.number }).getByRole('link', { name: order.number }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/orders\\?q=${order.number}`));
});

test('[US-14.1][AC-4] a filter with no match says so instead of showing an empty table', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/audit');
  await page.getByLabel('動作').selectOption('role_changed');
  await page.getByLabel('日期（起）').fill('2020-01-01');
  await page.getByLabel('日期（迄）').fill('2020-01-02');
  await page.getByRole('button', { name: '篩選' }).click();
  await expect(page.getByText('這段期間沒有符合的操作')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('[US-14.1][AC-3] store staff and members are sent to log in and see no entries', async ({ page }) => {
  await signInTo(page, '0922000111', '/store');
  await page.goto('/admin/audit');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin(%2Faudit)?&denied=1/);
  await switchAccount(page, '0912345678', '/account');
  await page.goto('/admin/audit');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin(%2Faudit)?&denied=1/);
  await expect(page.getByText('確認入帳')).toHaveCount(0);
});
