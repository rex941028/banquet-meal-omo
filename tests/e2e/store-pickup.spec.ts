import { expect, test } from '@playwright/test';
import { addFromCard, signIn, submitBankTransfer } from './helpers';

// Journey 3 (31.2 + 33.3 + 33.2 + 31.3): bank transfer → staff confirm (physical stock untouched) → temp & lot pickup deducts once.
test('store pickup redemption', async ({ page }) => {
  // Read baseline store stock from POS before shopper order.
  await page.goto('/login?next=/store/pos');
  await signIn(page, '0922000111');
  const posDishBtn = page.getByRole('button', { name: /加一份 魚翅羹，門市剩 \d+ 份/ });
  const beforeLabel = await posDishBtn.getAttribute('aria-label');
  const beforeMatch = beforeLabel?.match(/門市剩 (\d+) 份/);
  expect(beforeMatch).not.toBeNull();
  const beforeStock = Number(beforeMatch![1]);

  await page.context().clearCookies();

  await page.goto('/');
  await addFromCard(page, '魚翅羹');
  await page.goto('/checkout');
  await signIn(page, '0911777888');
  const pickupRadio = page.getByRole('radio', { name: /會館門市自取/ });
  await pickupRadio.check();
  await expect(pickupRadio).toBeChecked();
  const orderNumber = await submitBankTransfer(page);

  // Switch to store clerk: confirm bank transfer & issue voucher.
  await page.goto('/login?next=/store&denied=1');
  await signIn(page, '0922000111');
  const orderCard = page.locator('div', { hasText: orderNumber }).filter({ has: page.getByRole('button', { name: '確認入帳並發券' }) }).first();
  await orderCard.getByRole('button', { name: '確認入帳並發券' }).click();
  const noticeText = await page.getByText(/已確認入帳，已發放取貨憑證 (PK-\d{6})/).textContent();
  const code = noticeText!.match(/(PK-\d{6})/)![1]!;

  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText(/可取貨（取貨憑證）/)).toBeVisible();
  await page.getByLabel(/確認 −18°C 溫控檢核通過/).check();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  await page.getByRole('link', { name: '掃下一位' }).click();
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText('此訂單已取貨')).toBeVisible();

  await page.goto('/store/pos');
  await expect(page.getByRole('button', { name: `加一份 魚翅羹，門市剩 ${beforeStock - 1} 份` })).toBeVisible();
});
