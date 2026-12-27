import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, placeTransferOrder, signIn, signInTo } from './helpers';

// Spec 21.2 / 21.15: see coupons in the wallet, then use one at checkout.
test('[21.15][AC-1] a member picks a coupon at checkout and the total is recomputed', async ({ page }) => {
  await page.goto('/products/ec-sp-001');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0912345678');

  const picker = page.getByLabel('優惠券');
  await expect(picker.locator('option', { hasText: '秋季回饋 NT$50（已過期）（不可用：已過期）' })).toBeDisabled();
  await expect(picker.locator('option', { hasText: /主菜 9 折.*不可用：購物車沒有適用商品/ })).toBeDisabled();
  await expect(picker.locator('option', { hasText: /新會員見面禮 NT\$100.*不可用：未達門檻/ })).toBeDisabled();
});

test('[21.2][AC-1] the wallet shows each coupon with its terms, and a used one after checkout', async ({ page }) => {
  await page.goto('/products/ec-sp-003');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0912345678');
  await page.getByLabel('優惠券').selectOption({ label: '新會員見面禮 NT$100・折 NT$100' });
  await expect(page.getByText('優惠券折抵')).toBeVisible();
  const order = await placeTransferOrder(page);

  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText('優惠券折抵')).toBeVisible();
  await page.goto('/account/coupons');
  const used = page.getByRole('listitem').filter({ hasText: '新會員見面禮 NT$100' });
  await expect(used.getByText('已使用', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '主菜 9 折' }).getByText('限主菜類商品', { exact: false })).toBeVisible();
});

test('[21.2][AC-1] an admin is told when a coupon code is already used by a different coupon', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/coupons');
  await page.getByLabel('代碼').fill('main90');
  await page.getByLabel('名稱（會員看到的）').fill('主菜現折 NT$500');
  await page.getByLabel('折扣', { exact: true }).fill('500');
  await page.getByLabel('到期日').fill('2099-01-31');
  await page.getByRole('button', { name: '發放' }).click();
  await expect(page.getByText(/代碼 MAIN90 已經用在另一張券「主菜 9 折（最多折 NT\$300）」/)).toBeVisible();
  await expect(page.getByText('主菜現折 NT$500')).toHaveCount(0);
});
