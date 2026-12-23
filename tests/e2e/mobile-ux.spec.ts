import { expect, test } from '@playwright/test';
import { switchAccount } from './helpers';

// UI acceptance (ARCHITECTURE §6): 375px wide, no horizontal scrolling, readable labels.
for (const path of ['/', '/products', '/products/ec-sp-004', '/cart', '/login']) {
  test(`[補充][US-16.1][AC-1] no horizontal scroll at 375px: ${path}`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
}

test('[補充][US-16.1][AC-2] primary buttons meet the 44px touch target', async ({ page }) => {
  await page.goto('/products/ec-sp-004');
  const box = await page.getByRole('button', { name: /加入購物車/ }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

test('[補充][US-16.1][AC-3] the back-office menu stays on one row at 375px so it never pushes over the orders table', async ({ page }) => {
  await switchAccount(page, '0933000222', '/admin/orders');
  await expect(page.getByRole('heading', { name: '訂單' })).toBeVisible();
  const items = page.getByRole('navigation', { name: /後台選單/ }).getByRole('listitem');
  await expect(items.first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: /後台選單/ }).getByRole('link', { name: 'AI 客服紀錄' })).toBeVisible();
  // The way back to the shop stays on screen even though the menu row scrolls sideways.
  await expect(page.getByRole('navigation', { name: /後台選單/ }).getByRole('link', { name: /回到前台/ })).toBeInViewport();
  const tops = await items.evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0).map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
