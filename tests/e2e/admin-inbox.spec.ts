import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, placeTransferOrder, signIn, switchAccount } from './helpers';

test('[US-14.3][AC-4] a new transfer shows in the bell; opening it goes to the order and lowers the count; 全部標為已讀 clears the badge', async ({ page }) => {
  await page.goto('/products/ec-sp-005');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911666701');
  const order = await placeTransferOrder(page);

  await switchAccount(page, ADMIN_PHONE, '/admin/analytics');
  const badge = page.getByTestId('inbox-badge');
  await expect(badge).toBeVisible();
  const before = (await badge.innerText()).trim();
  await page.getByRole('link', { name: /^通知/ }).click();
  await expect(page).toHaveURL(/\/admin\/inbox$/);
  const item = page.getByRole('button', { name: `未讀，待確認轉帳：訂單 ${order.number} 等待確認入帳` });
  await expect(item).toBeVisible();
  await item.click();
  await expect(page).toHaveURL(new RegExp(`/admin/orders\\?q=${order.number}`));
  if (before !== '99+') {
    const after = page.getByTestId('inbox-badge');
    if (before === '1') await expect(after).toHaveCount(0);
    else await expect(after).toHaveText(String(Number(before) - 1));
  }

  await page.goto('/admin/inbox');
  await expect(page.getByRole('button', { name: `待確認轉帳：訂單 ${order.number} 等待確認入帳` })).toBeVisible();
  await page.getByRole('button', { name: '全部標為已讀' }).click();
  await expect(page.getByRole('button', { name: '全部標為已讀' })).toHaveCount(0);
  // AC-2: nothing unread, so no number on the bell.
  await expect(page.getByTestId('inbox-badge')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '通知', exact: true })).toBeVisible();
});
