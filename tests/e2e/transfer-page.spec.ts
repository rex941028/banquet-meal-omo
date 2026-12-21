import { expect, test } from '@playwright/test';
import { addFromCard, placeTransferOrder, signIn } from './helpers';

test('[31.2][AC-1] the transfer page counts down the hold and copies the transfer details', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/products');
  await addFromCard(page, '佛光普照・頂級佛跳牆');
  await page.goto('/checkout');
  await signIn(page, '0912345678');
  const { number } = await placeTransferOrder(page);

  await expect(page.getByText(/保留時間剩/)).toBeVisible();
  await expect(page.getByText(/^(23:5\d|24:00):\d\d$/)).toBeVisible();
  await page.getByRole('button', { name: '複製轉帳備註' }).click();
  await expect(page.getByRole('button', { name: '複製轉帳備註' })).toHaveText('已複製');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(number);
});
