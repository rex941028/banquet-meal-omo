import { expect, test } from '@playwright/test';
import { addFromCard, signIn, submitBankTransfer } from './helpers';

// Journey 2: banquet QR → automatic offer → bank transfer → staff confirm & voucher in /account/wallet.
test('banquet QR order applies the offer, issues wallet voucher, and records the event', async ({ page }) => {
  await page.goto('/e/ajie-xiaowen');
  await expect(page.getByRole('heading', { name: /阿傑 & 小雯 的喜宴菜/ })).toBeVisible();
  await expect(page.getByText(/宴席限定：結帳自動折 NT\$100/)).toBeVisible();
  await addFromCard(page, '佛跳牆');

  await page.goto('/checkout');
  await signIn(page, '0911555666');
  const pickupRadio = page.getByRole('radio', { name: /會館門市自取/ });
  await pickupRadio.check();
  await expect(pickupRadio).toBeChecked();
  await expect(page.getByText('−NT$100').first()).toBeVisible();
  const orderNumber = await submitBankTransfer(page);

  // Staff confirms bank transfer and issues pickup voucher.
  await page.context().clearCookies();
  await page.goto('/login?next=/store');
  await signIn(page, '0922000111');
  const orderCard = page.locator('div', { hasText: orderNumber }).filter({ has: page.getByRole('button', { name: '確認入帳並發券' }) }).first();
  await orderCard.getByRole('button', { name: '確認入帳並發券' }).click();
  await expect(page.getByText(/已確認入帳，已發放取貨憑證 PK-\d{6}/)).toBeVisible();

  // Shopper checks unified wallet (/account/wallet) and order source.
  await page.context().clearCookies();
  await page.goto('/login?next=/account/wallet');
  await signIn(page, '0911555666');
  await expect(page.getByRole('img', { name: /取貨 QR code/ })).toBeVisible();

  await page.goto('/account');
  await page.getByRole('region', { name: '我的訂單' }).getByRole('link', { name: new RegExp(orderNumber) }).click();
  await expect(page.getByText('來源：喜宴 QR')).toBeVisible();
  await expect(page.getByRole('link', { name: '前往我的票夾出示取貨 QR' })).toBeVisible();
});

test('an expired banquet QR still lets guests buy at the regular price (US-5.3)', async ({ page }) => {
  await page.goto('/e/zhihao-yijun');
  await expect(page.getByText('此優惠已結束')).toBeVisible();
  await expect(page.getByRole('button', { name: /加入購物車/ }).first()).toBeEnabled();
});
