import { expect, test, type Page } from '@playwright/test';
import { addFromCard, ADMIN_PHONE, confirmTransferAsAdmin, placeTransferOrder, readPickupCode, signIn, switchAccount } from './helpers';

const STAFF = '0922000111';

/** A new member buys one dish, staff confirm the transfer and hand it over at the store. */
async function buyAndPickUp(page: Page, phone: string, dish: string) {
  await page.goto('/products');
  await addFromCard(page, dish);
  await page.goto('/checkout');
  await signIn(page, phone);
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, phone, `/account/orders/${order.id}`);
  const code = await readPickupCode(page);
  await switchAccount(page, STAFF, '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();
  return order;
}

async function lookUp(page: Page, lot: string) {
  await page.getByLabel('批號').fill(lot);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.waitForURL((u) => u.searchParams.get('lot') === lot);
}

test('[US-13.2][AC-1] an admin finds who picked up a lot, recalls it, and the member is notified', async ({ page }) => {
  const order = await buyAndPickUp(page, '0911777001', '金玉滿盤・蒜蒸蝦');

  await switchAccount(page, ADMIN_PHONE, '/admin/recalls');
  await lookUp(page, 'EC-SF-001-S01');
  const row = page.getByRole('list', { name: '已取貨訂單' }).getByRole('listitem').filter({ hasText: order.number });
  await expect(row).toContainText('0911-***-001');
  await expect(row).toContainText('1 份');
  await page.getByLabel('召回原因').fill('供應商通知原料可能受污染');
  await page.getByRole('button', { name: '確認召回 EC-SF-001-S01' }).click();
  await expect(page.getByText('已召回，並通知已取貨的會員。')).toBeVisible();
  await expect(page.getByRole('list', { name: '召回紀錄' })).toContainText('EC-SF-001-S01');

  await page.goto('/admin/inventory');
  await expect(page.getByRole('row').filter({ hasText: 'EC-SF-001-S01' })).toContainText('已召回・停售');

  await switchAccount(page, '0911777001', '/account/notifications');
  const notice = page.getByRole('link', { name: /你取貨的商品批號已啟動召回/ });
  await expect(notice).toHaveCount(1);
  await notice.click();
  await expect(page).toHaveURL(new RegExp(`/account/orders/${order.id}$`));
});

test('[US-13.2][AC-2] an unknown lot, or a lot nobody picked up, shows 查無資料 and cannot be recalled', async ({ page }) => {
  await switchAccount(page, ADMIN_PHONE, '/admin/recalls');
  await lookUp(page, 'NO-SUCH-LOT');
  await expect(page.getByText('查無資料')).toBeVisible();
  await expect(page.getByText('找不到批號「NO-SUCH-LOT」。')).toBeVisible();
  await expect(page.getByRole('button', { name: /確認召回/ })).toHaveCount(0);

  await lookUp(page, 'EC-SF-001-W01');
  await expect(page.getByText('批號 EC-SF-001-W01 沒有已取貨的訂單，不需要召回。')).toBeVisible();
  await expect(page.getByRole('button', { name: /確認召回/ })).toHaveCount(0);
});

test('[US-13.2][AC-3] a lot is recalled once with one notice, and staff cannot open recalls', async ({ page }) => {
  await buyAndPickUp(page, '0911777003', '年年有餘・清蒸鮮魚');

  await switchAccount(page, ADMIN_PHONE, '/admin/recalls');
  await lookUp(page, 'EC-MT-004-S01');
  await page.getByLabel('召回原因').fill('包裝封口不良');
  await page.getByRole('button', { name: '確認召回 EC-MT-004-S01' }).click();
  await expect(page.getByText('已召回，並通知已取貨的會員。')).toBeVisible();

  // Looking the lot up again shows the recall and no second button.
  await lookUp(page, 'EC-MT-004-S01');
  await expect(page.getByText('已召回', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /確認召回/ })).toHaveCount(0);

  await switchAccount(page, '0911777003', '/account/notifications');
  await expect(page.getByRole('link', { name: /你取貨的商品批號已啟動召回/ })).toHaveCount(1);

  await switchAccount(page, STAFF, '/store');
  await page.goto('/admin/recalls');
  await expect(page.getByText('這個頁面需要其他權限')).toBeVisible();
});
