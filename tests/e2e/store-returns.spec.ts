import { expect, test } from '@playwright/test';
import { addFromCard, confirmTransferAsAdmin, placeTransferOrder, signIn, switchAccount } from './helpers';

// Spec 31.4: after pickup, the clerk registers a frozen return; it goes to the disposal pool only once.
test('[31.4][AC-1] store staff register a frozen return into the disposal pool', async ({ page }) => {
  await page.goto('/');
  await addFromCard(page, '東坡肉');
  await page.goto('/checkout');
  await signIn(page, '0911555666');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, '0911555666', `/account/orders/${order.id}`);
  await expect(page.getByText(/請在 .* 前取貨/)).toBeVisible();
  const code = (await page.locator('strong.tracking-\\[0\\.2em\\]').textContent())!.trim();

  await switchAccount(page, '0922000111', '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  await page.getByRole('link', { name: '退貨登錄' }).first().click();
  await page.getByLabel('訂單編號').fill(order.number);
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText('冷凍品・買 1、已退 0')).toBeVisible();
  // Frozen items offer only the disposal pool.
  await expect(page.getByLabel('處理方式').locator('option')).toHaveText(['轉入食安檢驗／報廢池']);
  await page.getByLabel(/退貨數量/).fill('1');
  await page.getByLabel(/退貨原因/).fill('包裝破損');
  await page.getByRole('button', { name: '登錄退貨' }).click();
  await expect(page.getByText(/已登錄退貨/)).toBeVisible();
  await expect(page.getByText('已退貨', { exact: true })).toBeVisible();
  await expect(page.getByText(/東坡肉 × 1（轉入食安檢驗／報廢池）/)).toBeVisible();
});
