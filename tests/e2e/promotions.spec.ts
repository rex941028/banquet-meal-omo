import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, placeTransferOrder, signIn } from './helpers';

// Spec 6.3: the cart applies the promotion by itself and says what is missing.
test('[6.3][AC-1] the cart shows what is missing, then applies the promotion through checkout', async ({ page }) => {
  await page.goto('/products/ec-hotpot-001');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  const box = page.getByLabel('滿額活動');
  await expect(box).toContainText('再 1 件可享「火鍋任選 2 件折 NT$150」');

  await page.goto('/products/ec-hotpot-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  await expect(box).toContainText('已套用「火鍋任選 2 件折 NT$150」・折 NT$150');

  await page.goto('/checkout');
  await signIn(page, '0912345678');
  const line = page.locator('div', { hasText: /^活動「火鍋任選 2 件折 NT\$150」/ }).last();
  await expect(line).toContainText('−NT$150');
  const order = await placeTransferOrder(page);
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText('活動「火鍋任選 2 件折 NT$150」')).toBeVisible();
});

test('[6.3][AC-2] an admin pauses a promotion and the cart stops applying it', async ({ page }) => {
  await page.goto('/login?next=/admin/promotions');
  await signIn(page, ADMIN_PHONE);
  await expect(page).toHaveURL(/\/admin/);
  await page.goto('/admin/promotions');
  const row = page.getByRole('listitem').filter({ hasText: '火鍋任選 2 件折 NT$150' });
  await expect(row.getByText('進行中')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '已結束' })).toHaveCount(1);
  await row.getByRole('button', { name: '暫停' }).click();
  await expect(row.getByText('已暫停')).toBeVisible();

  await page.goto('/products/ec-hotpot-001');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await page.goto('/products/ec-hotpot-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByText('火鍋任選 2 件折 NT$150')).toHaveCount(0);

  await page.goto('/admin/promotions');
  await row.getByRole('button', { name: '恢復' }).click();
  await expect(row.getByText('進行中')).toBeVisible();
});
