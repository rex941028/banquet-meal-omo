import { expect, test } from '@playwright/test';
import { addFromCard, confirmTransferAsAdmin, placeTransferOrder, signIn, switchAccount } from './helpers';

// Journey 3: order → transfer confirmed → staff redeems → picked_up; a second scan is refused.
test('[31.3][AC-1] store pickup redemption', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, '瑤池玉露・招牌魚翅羹');
  await page.goto('/checkout');
  await signIn(page, '0911777888');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, '0911777888', `/account/orders/${order.id}`);
  const code = (await page.locator('strong.tracking-\\[0\\.2em\\]').textContent())!.trim();
  expect(code).toMatch(/^\d{6}$/);

  // Switch to the store clerk account.
  await switchAccount(page, '0922000111', '/store');
  await expect(page.getByRole('heading', { name: '自取核銷' })).toBeVisible();
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText('可取貨', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  await page.getByRole('link', { name: '掃下一位' }).click();
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText('此訂單已取貨')).toBeVisible();
});
