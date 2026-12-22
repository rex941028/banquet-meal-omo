import { expect, test } from '@playwright/test';

// US-07.1–07.3: browse gift boxes, pick a bulk quantity and a date, send a request.
test('[US-07.3][AC-1] a couple sends a gift box request and gets a number without paying online', async ({ page }) => {
  await page.goto('/gifts');
  await expect(page.getByRole('heading', { name: '婚宴謝禮禮盒' })).toBeVisible();
  await page.getByRole('link', { name: /柚香流心酥禮盒/ }).click();
  await expect(page.getByText('內容與標示')).toBeVisible();

  const qty = page.getByLabel(/盒數/);
  await qty.fill('5');
  await expect(page.getByText('最少要訂 20 盒，請填整數')).toBeVisible();
  await expect(page.getByRole('button', { name: '送出訂購需求' })).toBeDisabled();
  await qty.fill('30');
  await expect(page.getByText('小計 NT$17,400')).toBeVisible();

  const date = page.getByLabel(/取貨的日期/);
  await date.fill((await date.getAttribute('min'))!);
  await page.getByLabel('聯絡人').fill('林小姐');
  await page.getByLabel('手機').fill('0912000111');
  await page.getByRole('button', { name: '送出訂購需求' }).click();
  await expect(page.getByText(/已送出需求 GB\d{12}/)).toBeVisible();
  await expect(page.getByText(/待會館確認/)).toBeVisible();
});

test('[US-07.2][AC-1] picking a quantity at or above the minimum shows the item, quantity and a whole-dollar subtotal', async ({ page }) => {
  await page.goto('/gifts/ec-bakery-001');
  await expect(page.getByRole('heading', { name: /柚香流心酥禮盒/ })).toBeVisible();
  const qty = page.getByLabel(/盒數/);
  await expect(qty).toHaveValue('20');
  await expect(page.getByText('小計 NT$11,600')).toBeVisible();
  await qty.fill('25');
  await expect(page.getByText('小計 NT$14,500')).toBeVisible();
});

test('[US-07.1][AC-3] a product that is not a gift box shows that it cannot be ordered', async ({ page }) => {
  await page.goto('/gifts/dong-po-rou');
  await expect(page.getByText('這款禮盒目前不能訂購')).toBeVisible();
  await expect(page.getByRole('link', { name: '看其他禮盒' })).toBeVisible();
});
