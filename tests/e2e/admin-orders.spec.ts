import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, addFromCard, placeTransferOrder, signIn, switchAccount } from './helpers';

test('admins filter orders and export the matching ones as CSV', async ({ page, request }) => {
  await page.goto('/products');
  await addFromCard(page, '佛跳牆');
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

  // Guests cannot download the export.
  const guest = await request.get(href!, { maxRedirects: 0 });
  expect(guest.status()).toBeGreaterThanOrEqual(300);
  expect(await guest.text()).not.toContain(number);
});
