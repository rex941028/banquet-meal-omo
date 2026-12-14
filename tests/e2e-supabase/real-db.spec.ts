import { expect, test } from '@playwright/test';
import { addFromCard, signIn, submitBankTransfer } from '../e2e/helpers';

test('real Supabase DB flow: bank transfer pickup -> staff confirm -> wallet voucher -> atomic redemption', async ({ browser, page }) => {
  // 1) Customer signs in via real Supabase Phone OTP (seed test_otp 123456) and places pickup order
  await page.goto('/products');
  await addFromCard(page, '魚翅羹');
  await page.goto('/checkout');
  await signIn(page, '0912345678');

  const pickupRadio = page.getByRole('radio', { name: /會館門市自取/ });
  await pickupRadio.check();
  await expect(pickupRadio).toBeChecked();
  await page.getByRole('radio', { name: /明日午間 11:30–13:30/ }).check();

  const orderNumber = await submitBankTransfer(page);

  // 2) Staff signs in on a separate browser context, confirms transfer -> issues voucher
  const staffContext = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const staffPage = await staffContext.newPage();
  await staffPage.goto('/login?next=/store');
  await signIn(staffPage, '0922000111');
  await expect(staffPage).toHaveURL(/\/store/);

  const orderCard = staffPage.locator('section', { hasText: orderNumber }).filter({ has: staffPage.getByRole('button', { name: '確認入帳並發券' }) }).first();
  await expect(orderCard).toBeVisible();
  await orderCard.getByRole('button', { name: '確認入帳並發券' }).click();
  const noticeText = await staffPage.getByText(/已確認入帳，已發放取貨憑證 (PK-\d{6})/).textContent();
  const voucherCode = noticeText!.match(/(PK-\d{6})/)![1]!;

  // 3) Customer sees the issued voucher + slot in /account/wallet
  await page.goto('/account/wallet');
  await expect(page.getByText(voucherCode).first()).toBeVisible();
  await expect(page.getByText('明日午間 11:30–13:30').first()).toBeVisible();

  // 4) Staff scans voucher on /store, binds lot YCG-S01 + -18°C check, and redeems atomically
  await staffPage.getByLabel(/掃描取貨 QR/).fill(voucherCode);
  await staffPage.getByRole('button', { name: '查詢' }).click();
  await expect(staffPage.getByText(orderNumber).first()).toBeVisible();
  await staffPage.locator('#lotNo').selectOption('YCG-S01');
  await staffPage.getByLabel(/確認 −18°C 溫控檢核通過/).check();
  await staffPage.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(staffPage.getByText('核銷完成')).toBeVisible();

  // Second scan reports already picked up
  await staffPage.getByRole('link', { name: '掃下一位' }).click();
  await staffPage.getByLabel(/掃描取貨 QR/).fill(voucherCode);
  await staffPage.getByRole('button', { name: '查詢' }).click();
  await expect(staffPage.getByText('此訂單已取貨')).toBeVisible();

  await staffContext.close();
});

test('real Supabase DB RPC: public /trace/FTQ-A01 shows provenance without leaking stock qty', async ({ page }) => {
  await page.goto('/trace/FTQ-A01');
  await expect(page.getByRole('heading', { name: '佛跳牆' })).toBeVisible();
  await expect(page.getByText('FTQ-A01').first()).toBeVisible();
  await expect(page.getByText('台灣雲林・大甲溪流域')).toBeVisible();
  await expect(page.getByText('喜宴好味中央廚房嚴選供應鏈')).toBeVisible();
  await expect(page.getByRole('img', { name: '包裝產銷履歷 QR FTQ-A01' })).toBeVisible();
  await expect(page.getByText(/目前剩|庫存數量/)).toHaveCount(0);
});
