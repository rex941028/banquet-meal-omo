import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, addFromCard, placeTransferOrder, signIn, switchAccount } from './helpers';

test('[11.9][AC-3] admins filter orders and export only the matching ones as CSV', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, '佛光普照・頂級佛跳牆');
  await page.goto('/checkout');
  await signIn(page, '0912345678');
  const { number } = await placeTransferOrder(page);

  await switchAccount(page, ADMIN_PHONE, '/admin/orders');
  await page.getByLabel('搜尋').fill(number);
  await page.getByRole('button', { name: '篩選' }).click();
  await expect(page).toHaveURL(new RegExp(`q=${number}`));
  await expect(page.getByRole('cell', { name: number, exact: true })).toBeVisible();
  await expect(page.getByText(/符合條件 1 筆/)).toBeVisible();

  const href = await page.getByRole('link', { name: /匯出 CSV/ }).getAttribute('href');
  const res = await page.request.get(href!);
  expect(res.headers()['content-type']).toContain('text/csv');
  expect(await res.text()).toContain(number);
});

test('[11.9][AC-4] guests cannot download the order export', async ({ request }) => {
  const res = await request.get('/admin/orders/export', { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.headers()['content-type'] ?? '').not.toContain('text/csv');
});
