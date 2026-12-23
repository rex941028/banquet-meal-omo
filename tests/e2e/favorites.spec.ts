import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, signIn, signInTo, switchAccount } from './helpers';

const SHOPPER = '0912345678';
const LION = '團圓滿堂・紅燒獅子頭';
const SOUP = '好事圓圓・桂圓紅豆湯';

test('[3.2][AC-1] a member saves a dish and adds it to the cart from 我的收藏', async ({ page }) => {
  await signInTo(page, SHOPPER, '/account');
  await page.goto('/products/ec-mt-002');
  await page.getByRole('button', { name: `收藏 ${LION}`, exact: true }).click();
  await expect(page.getByRole('button', { name: `取消收藏 ${LION}` })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/account');
  await page.getByRole('link', { name: '我的收藏' }).click();
  await expect(page).toHaveURL(/\/account\/favorites$/);
  const row = page.getByRole('listitem').filter({ hasText: LION });
  await expect(row).toContainText(/NT\$[\d,]+/);
  await expect(row).toContainText(/現貨供應|只剩 \d+ 份/);
  await row.getByRole('button', { name: `把 ${LION} 加入購物車` }).click();
  await expect(page.getByRole('link', { name: /購物車，[1-9]/ })).toBeVisible();

  // Clean up so later tests start from an empty list.
  await row.getByRole('button', { name: `從收藏移除 ${LION}` }).click();
  await expect(row).toHaveCount(0);
});

test('[3.2][AC-2] a guest who taps 收藏 logs in and comes back with the dish saved', async ({ page }) => {
  await page.goto('/products/ec-mt-002');
  await page.getByRole('button', { name: `收藏 ${LION}`, exact: true }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await signIn(page, SHOPPER);
  await page.waitForURL((u) => u.pathname === '/products/ec-mt-002');
  // The sign-in redirect can still be settling; a click before it does is dropped.
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('button', { name: `取消收藏 ${LION}` })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: `取消收藏 ${LION}` }).click();
  await expect(page.getByRole('button', { name: `收藏 ${LION}`, exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('[3.2][AC-3] a dish taken off sale shows 已下架, cannot go in the cart and can be removed', async ({ page }) => {
  await signInTo(page, SHOPPER, '/account');
  await page.goto('/products/ec-ds-002');
  await page.getByRole('button', { name: `收藏 ${SOUP}`, exact: true }).click();
  await expect(page.getByRole('button', { name: `取消收藏 ${SOUP}` })).toBeVisible();

  await switchAccount(page, ADMIN_PHONE, '/admin/products/ec-ds-002');
  await page.getByRole('button', { name: '下架這項商品' }).click();
  await expect(page.getByRole('button', { name: '儲存並上架' })).toBeVisible();

  await switchAccount(page, SHOPPER, '/account/favorites');
  const row = page.getByRole('listitem').filter({ hasText: SOUP });
  await expect(row).toContainText('已下架');
  await expect(row.getByRole('button', { name: `把 ${SOUP} 加入購物車` })).toBeDisabled();
  await row.getByRole('button', { name: `從收藏移除 ${SOUP}` }).click();
  await expect(row).toHaveCount(0);

  // Put the dish back on sale for the tests that follow.
  await switchAccount(page, ADMIN_PHONE, '/admin/products/ec-ds-002');
  await page.getByRole('button', { name: '儲存並上架' }).click();
  await expect(page.getByRole('button', { name: '下架這項商品' })).toBeVisible();
});
