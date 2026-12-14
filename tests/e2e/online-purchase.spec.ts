import { expect, test } from '@playwright/test';
import { signIn, submitBankTransfer } from './helpers';

// Journey 1 (31.2 + 33.3): browse → cart → bank transfer checkout (24h countdown) → staff confirm → paid delivery order.
test('online purchase with frozen delivery via bank transfer', async ({ page }) => {
  await page.goto('/products/hong-xun-mi-gao');
  await expect(page.getByRole('heading', { name: '紅蟳米糕' })).toBeVisible();
  await expect(page.getByText('食品標示')).toBeVisible();
  await page.getByRole('button', { name: /加入購物車・NT\$880/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();

  await page.goto('/cart');
  await page.getByRole('link', { name: '前往結帳' }).click();
  await signIn(page, '0911222333');
  await expect(page.getByText(/已驗證 0911-\*\*\*-333/)).toBeVisible();

  // US-3.3: only frozen delivery and store pickup are offered.
  await expect(page.getByRole('radio', { name: /冷凍宅配|會館門市自取/ })).toHaveCount(2);
  await page.getByLabel('收件人').fill('陳媽媽');
  await page.getByLabel('地址').fill('中正路 100 號');
  await expect(page.getByText('NT$1,060').last()).toBeVisible();
  const orderNumber = await submitBankTransfer(page);

  // Staff confirms bank transfer on /store.
  await page.context().clearCookies();
  await page.goto('/login?next=/store');
  await signIn(page, '0922000111');
  const orderCard = page.locator('div', { hasText: orderNumber }).filter({ has: page.getByRole('button', { name: '確認入帳並發券' }) }).first();
  await orderCard.getByRole('button', { name: '確認入帳並發券' }).click();
  await expect(page.getByText('已確認入帳，宅配訂單已進入出貨準備')).toBeVisible();

  // Shopper checks updated order status.
  await page.context().clearCookies();
  await page.goto('/login?next=/account');
  await signIn(page, '0911222333');
  await page.getByRole('region', { name: '我的訂單' }).getByRole('link', { name: new RegExp(orderNumber) }).click();
  await expect(page.getByText('已付款').first()).toBeVisible();
  await expect(page.getByText('來源：線上')).toBeVisible();
});

test('staff cancels an unpaid bank transfer order and releases stock hold (31.2 Path A)', async ({ page }) => {
  await page.goto('/products/yu-chi-geng');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText('已加入購物車（1 份）', { exact: true })).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911222444');
  await page.getByLabel('收件人').fill('測試');
  await page.getByLabel('地址').fill('測試路 1 號');
  const orderNumber = await submitBankTransfer(page);

  await page.context().clearCookies();
  await page.goto('/login?next=/store');
  await signIn(page, '0922000111');
  const orderCard = page.locator('div', { hasText: orderNumber }).filter({ has: page.getByRole('button', { name: '確認取消（釋放保留）' }) }).first();
  await orderCard.getByRole('button', { name: '確認取消（釋放保留）' }).click();
  await expect(page.getByText('已確認取消並釋放保留庫存')).toBeVisible();
});
