import { expect, test } from '@playwright/test';
import { addFromCard, confirmTransferAsAdmin, placeTransferOrder, readPickupCode, signIn, switchAccount } from './helpers';

const DISH = '瑤池玉露・招牌魚翅羹';

test('[32.1][AC-1] [AC-2] [AC-3] the wallet shows the pickup pass with its QR, then marks it used after pickup', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, DISH);
  await page.goto('/checkout');
  await signIn(page, '0911888001');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);

  // AC-1: entry from the member page, pass tab first.
  await switchAccount(page, '0911888001', '/account');
  await page.getByRole('link', { name: '票夾', exact: true }).click();
  await expect(page.getByRole('heading', { name: '票夾' })).toBeVisible();
  const tabs = page.getByRole('navigation', { name: '票券分類' });
  await expect(tabs.getByRole('link', { name: /憑證/ })).toHaveAttribute('aria-current', 'page');
  const pass = page.locator(`#pass-${order.id}`);
  await expect(pass.getByText(`取貨憑證・${order.number}`)).toBeVisible();
  await expect(pass.getByText('可使用')).toBeVisible();
  await expect(pass.getByText(/有效期限：/)).toBeVisible();
  await expect(pass.getByText('可用地點')).toBeVisible();
  await expect(pass.getByText('使用規則')).toBeVisible();
  // The only usable pass opens by itself.
  await expect(pass.getByRole('img', { name: /取貨 QR code/ })).toBeVisible();

  // AC-3: the order page links to the wallet and draws no QR of its own.
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByRole('img', { name: /取貨 QR code/ })).toHaveCount(0);
  const code = await readPickupCode(page);

  // Another member's wallet never shows this pass.
  await switchAccount(page, '0911888002', '/account/wallet');
  await expect(page.getByText('目前沒有取貨憑證')).toBeVisible();
  await expect(page.getByText(order.number)).toHaveCount(0);

  // Store redeems the pass.
  await switchAccount(page, '0922000111', '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  // AC-2: a used pass shows when it was used and no QR or code.
  await switchAccount(page, '0911888001', '/account/wallet?tab=pass');
  const used = page.locator(`#pass-${order.id}`);
  await expect(used.getByText('已使用', { exact: true })).toBeVisible();
  await expect(used.getByText(/已取貨・使用時間/)).toBeVisible();
  await expect(used.getByRole('img', { name: /取貨 QR code/ })).toHaveCount(0);
  await expect(used.getByText(code)).toHaveCount(0);
});

test('[32.1][AC-2] the redemption tab has an empty state and an expired coupon is not shown as usable', async ({ page }) => {
  await page.goto('/login?next=%2Faccount%2Fwallet%3Ftab%3Dredeem');
  await signIn(page, '0912345678');
  await expect(page.getByText('目前沒有兌換券')).toBeVisible();

  await page.getByRole('navigation', { name: '票券分類' }).getByRole('link', { name: /優惠券/ }).click();
  await expect(page).toHaveURL(/tab=coupon/);
  const expired = page.getByRole('listitem').filter({ hasText: '秋季回饋 NT$50（已過期）' });
  await expect(expired.getByText('已過期', { exact: true })).toBeVisible();
  await expect(expired.getByText('可使用', { exact: true })).toHaveCount(0);
  await expect(page.getByText('優惠券使用規則')).toBeVisible();
});
