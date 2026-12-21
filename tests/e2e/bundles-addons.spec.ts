import { expect, test } from '@playwright/test';
import { placeTransferOrder, signIn } from './helpers';

// US-12.2: a bundle shows its contents; checkout offers add-ons at the add-on price.
test('[補充][US-12.2][AC-1] a bundle lists its contents and the order keeps them, with an add-on at checkout', async ({ page }) => {
  await page.goto('/products/ec-set-001');
  const contents = page.getByLabel('組合內容');
  await expect(contents).toContainText('雪中送炭・溫補花膠雞湯');
  await expect(contents).toContainText('步步高升・筍乾中封肉');
  await expect(contents).toContainText(/目前可訂 \d+ 組/);
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();

  await page.goto('/checkout');
  await signIn(page, '0912345678');
  const addons = page.getByLabel('加購', { exact: true });
  await expect(addons).toContainText('加購價 NT$299（原價 NT$420）・每單限 2 份');
  // The picker stops at the limit.
  await expect(page.getByLabel(/早生貴子/).locator('option')).toHaveText(['0', '1', '2']);
  await page.getByLabel(/早生貴子/).selectOption('2');
  await expect(page.getByText('加購價優惠')).toBeVisible();
  const order = await placeTransferOrder(page);

  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText(/內含 .*雪中送炭・溫補花膠雞湯 × 1/)).toBeVisible();
  await expect(page.getByText('（其中 2 份加購價）')).toBeVisible();
  await expect(page.getByText('加購價優惠')).toBeVisible();
});

test('[補充][US-12.2][AC-3] add-ons are not offered without a main product', async ({ page }) => {
  await page.goto('/products/ec-rc-003');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await expect(page.getByText('加購品要搭配主商品一起買。')).toBeVisible();
});
