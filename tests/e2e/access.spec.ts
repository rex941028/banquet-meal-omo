import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

// US-8.2: back-office routes are role-gated.
test('guests and customers cannot open the store or admin screens', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  await signIn(page, '0911999000');
  await page.goto('/admin/products');
  await expect(page).toHaveURL(/denied=1/);
  await expect(page.getByText('這個頁面需要其他權限')).toBeVisible();
  await page.goto('/store');
  await expect(page).toHaveURL(/denied=1/);
});

test('admins cannot publish a product with an incomplete food label or zero stock, and can publish after stocking (US-2.3, 31.8)', async ({ page }) => {
  await page.goto('/login?next=/admin/products/wu-liu-ju');
  await signIn(page, '0933000222');
  await expect(page.getByRole('button', { name: /上架（還缺 4 項）/ })).toBeDisabled();
  await page.getByLabel('淨重（公克）').fill('900');
  await page.getByLabel('保存方式').fill('冷凍 −18°C 以下保存');
  await page.getByLabel('有效期限（天）').fill('180');
  // Still blocked because sellable stock is 0
  await expect(page.getByRole('button', { name: /上架（還缺 1 項）/ })).toBeDisabled();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('已儲存，可以上架')).toBeVisible();

  // Add a non-expired lot with provenance for 五柳枝
  await page.goto('/admin/inventory');
  await page.getByLabel('商品').selectOption({ label: '五柳枝' });
  await page.getByLabel('據點').selectOption('st-hall');
  await page.getByLabel('批號').fill('WLJ-E2E01');
  await page.getByLabel('進貨數量').fill('5');
  await page.getByLabel('產地（溯源）').fill('台灣嘉義・布袋');
  await page.getByLabel('供應商').fill('良心水產冷鏈');
  await page.getByRole('button', { name: '新增進貨批號' }).click();
  await expect(page.getByText('已新增批號 WLJ-E2E01')).toBeVisible();

  // Now 五柳枝 has labels, price > 0, and non-expired stock -> publish succeeds
  await page.goto('/admin/products/wu-liu-ju');
  const publishBtn = page.getByRole('button', { name: '儲存並上架' });
  await expect(publishBtn).toBeEnabled();
  await publishBtn.click();
  await expect(page.getByText('已上架，商品頁已更新')).toBeVisible();
});
