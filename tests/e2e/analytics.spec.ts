import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, switchAccount } from './helpers';

test('[補充][US-13.1][AC-1] admins read revenue by product and category and download it as CSV', async ({ page }) => {
  await switchAccount(page, ADMIN_PHONE, '/admin/analytics/reports?days=30');
  await expect(page.getByRole('heading', { name: '數據分析' })).toBeVisible();
  await expect(page.getByText('示範資料').first()).toBeVisible();
  const table = page.getByRole('table', { name: /依商品彙總/ });
  await expect(table.getByRole('row').nth(1)).toBeVisible();
  await expect(table.getByRole('rowheader', { name: '合計' })).toBeVisible();

  const href = await page.getByRole('link', { name: '下載 CSV' }).first().getAttribute('href');
  const res = await page.request.get(href!);
  expect(res.headers()['content-type']).toContain('text/csv');
  expect(await res.text()).toMatch(/^\uFEFF日期,營收,訂單數/);
});

test('[補充][US-13.1][AC-2] a reversed date range is explained and not queried', async ({ page }) => {
  await switchAccount(page, ADMIN_PHONE, '/admin/analytics/reports?from=2026-12-10&to=2026-12-01');
  await expect(page.getByText(/開始日期晚於結束日期/)).toBeVisible();
  await expect(page.getByRole('table', { name: /依商品彙總/ })).toHaveCount(0);
});

test('[補充][US-13.1][AC-3] guests and customers cannot open the report or its CSV', async ({ page, request }) => {
  await page.goto('/admin/analytics/reports');
  await expect(page).toHaveURL(/\/login\?next=/);
  const res = await request.get('/admin/analytics/export?section=products', { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.headers()['content-type'] ?? '').not.toContain('text/csv');
  await switchAccount(page, '0912345678', '/admin/analytics');
  await expect(page).toHaveURL(/denied=1/);
});

test('[補充][US-13.4][AC-1] the back office opens on today’s overview with links to act', async ({ page }) => {
  await switchAccount(page, ADMIN_PHONE, '/admin');
  await expect(page).toHaveURL(/\/admin\/analytics$/);
  await expect(page.getByRole('heading', { name: '今天要處理' })).toBeVisible();
  await expect(page.getByRole('link', { name: /數據分析/ }).first()).toBeVisible();
});

test('[補充][US-13.6][AC-1] the simulator recalculates when a parameter moves', async ({ page }) => {
  await switchAccount(page, ADMIN_PHONE, '/admin/analytics/simulate');
  const revenue = page.locator('dt', { hasText: '每月營收' }).locator('+ dd');
  const before = await revenue.textContent();
  await page.getByRole('tab', { name: '樂觀' }).click();
  await expect(revenue).not.toHaveText(before!);
});

test('[補充][US-13.8][AC-2] the statistics API refuses requests without the token', async ({ request }) => {
  const res = await request.get('/api/analytics/v1?days=7');
  expect(res.status()).toBe(401);
});
