import { expect, test } from '@playwright/test';
import { addFromCard, confirmTransferAsAdmin, placeTransferOrder, signIn, switchAccount } from './helpers';

// CPA art. 19-2: a registered return shows up as a refund due in 15 days; staff mark it paid and the customer sees it.
test('[31.4][AC-4] a return becomes a refund the store marks as paid', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, '紅蟳米糕');
  await page.goto('/checkout');
  await expect(page.getByText(/不適用 7 天鑑賞期/)).toBeVisible();
  await expect(page.getByText(/第 5 天結束前到門市取貨/)).toBeVisible();
  await signIn(page, '0911555777');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, '0911555777', `/account/orders/${order.id}`);
  const code = (await page.locator('strong.tracking-\\[0\\.2em\\]').textContent())!.trim();

  await switchAccount(page, '0922000111', '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await page.goto(`/store/returns?number=${order.number}`);
  await page.getByLabel(/退貨數量/).fill('1');
  await page.getByLabel(/退貨原因/).fill('商品瑕疵');
  await page.getByRole('button', { name: '登錄退貨' }).click();
  await expect(page.getByText(/已登錄退貨/)).toBeVisible();

  await page.getByRole('link', { name: '待退款' }).first().click();
  const row = page.getByRole('listitem').filter({ hasText: order.number });
  await expect(row).toContainText('NT$880');
  await row.getByRole('button', { name: '已退款' }).click();
  await expect(page.getByText('已標記為退款完成。')).toBeVisible();

  await switchAccount(page, '0911555777', `/account/orders/${order.id}`);
  await expect(page.getByText(/已於 .* 退款/)).toBeVisible();
});
