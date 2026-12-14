import { expect, test } from '@playwright/test';
import { addFromCard, signIn } from './helpers';

test('checkout distinguishes full pickup slot vs product stock shortage (31.7 #18, 31.5 #26)', async ({ page }) => {
  // 1) In-stock dish (魚翅羹) + full slot -> slot-full notice & disabled submit
  await page.goto('/products');
  await addFromCard(page, '魚翅羹');
  await page.goto('/checkout');
  await signIn(page, '0912345678');

  const pickupRadio = page.getByRole('radio', { name: /會館門市自取/ });
  await pickupRadio.check();
  await expect(pickupRadio).toBeChecked();

  const fullSlotRadio = page.getByRole('radio', { name: /今日晚間 17:30–19:30/ });
  await fullSlotRadio.check();
  await expect(page.getByText('時段名額已滿')).toBeVisible();
  await expect(page.getByRole('button', { name: '送出轉帳訂單' })).toBeDisabled();

  const openSlotRadio = page.getByRole('radio', { name: /明日午間 11:30–13:30/ });
  await openSlotRadio.check();
  await expect(page.getByRole('button', { name: '送出轉帳訂單' })).toBeEnabled();

  // 2) Open slot + store stock shortage (東坡肉 has 1 in store, 2 total) -> stock shortage notice & disabled submit
  await page.goto('/cart');
  await page.getByRole('button', { name: '移除 魚翅羹' }).click();
  await expect(page.getByText('購物車是空的')).toBeVisible();
  await page.goto('/products');
  await addFromCard(page, '東坡肉');
  await page.goto('/cart');
  await page.getByRole('button', { name: '增加 東坡肉' }).click();
  await expect(page.getByLabel('東坡肉 數量')).toHaveText('2');

  await page.goto('/checkout');
  await page.getByRole('radio', { name: /會館門市自取/ }).check();
  await expect(page.getByText('庫存不足')).toBeVisible();
  await expect(page.getByText(/東坡肉門市目前剩 1 份/)).toBeVisible();
  await expect(page.getByRole('button', { name: '送出轉帳訂單' })).toBeDisabled();
});

test('public packaging QR trace displays provenance and allergens without leaking stock qty (12.10 #45)', async ({ page }) => {
  await page.goto('/trace/FTQ-A01');
  await expect(page.getByRole('heading', { name: '佛跳牆' })).toBeVisible();
  await expect(page.getByText('FTQ-A01').first()).toBeVisible();
  await expect(page.getByText('台灣雲林・大甲溪流域')).toBeVisible();
  await expect(page.getByText('喜宴好味中央廚房嚴選供應鏈')).toBeVisible();
  await expect(page.getByText('甲殼類')).toBeVisible();
  await expect(page.getByRole('img', { name: '包裝產銷履歷 QR FTQ-A01' })).toBeVisible();
  await expect(page.getByText(/目前剩|庫存數量/)).toHaveCount(0);
});
