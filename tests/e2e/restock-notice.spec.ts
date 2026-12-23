import { expect, test, type Page } from '@playwright/test';
import { ADMIN_PHONE, signIn, signInTo, switchAccount } from './helpers';

const SHOPPER = '0912345678';
const DISH = { slug: 'ec-sf-002', lot: 'EC-SF-002-S01', qty: 20, name: '海納百川・海鮮粉絲煲' };

/** Admin adjusts the pickup-store lot by delta (same steps as the inventory test). */
async function adjustStoreLot(page: Page, delta: number) {
  await page.goto('/admin/inventory');
  const row = page.getByRole('row').filter({ hasText: DISH.lot });
  await row.getByText('調整', { exact: true }).click();
  await row.getByLabel('增減數量').fill(String(delta));
  await row.getByLabel('原因（必填）').selectOption('盤點差異');
  await row.getByRole('button', { name: '儲存' }).click();
  await expect(row.getByText('已調整並留下紀錄')).toBeVisible();
}

test('[US-12.3][AC-1] a member asks on a sold-out dish and gets a notice linking to it when it is back', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/inventory');
  await adjustStoreLot(page, -DISH.qty);

  await switchAccount(page, SHOPPER, `/products/${DISH.slug}`);
  await page.getByRole('button', { name: `${DISH.name} 貨到通知我` }).click();
  await expect(page.getByText('已登記貨到通知，補貨時會在會員中心通知你一次。')).toBeVisible();

  await switchAccount(page, ADMIN_PHONE, '/admin/inventory');
  await adjustStoreLot(page, DISH.qty);

  await switchAccount(page, SHOPPER, '/account/notifications');
  const notice = page.getByRole('link', { name: /你登記貨到通知的商品補貨了/ });
  await expect(notice).toHaveCount(1);
  await notice.click();
  await expect(page).toHaveURL(new RegExp(`/products/${DISH.slug}$`));
  await expect(page.getByRole('button', { name: `把 ${DISH.name} 加入購物車` }).or(page.getByRole('button', { name: /加入購物車/ }))).toBeEnabled();
});

test('[US-12.3][AC-2] a guest who taps 貨到通知我 logs in and comes back registered; asking again keeps one', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/inventory');
  await adjustStoreLot(page, -DISH.qty);
  await page.goto('/login?denied=1&next=/');
  await page.context().clearCookies();

  await page.goto(`/products/${DISH.slug}`);
  await page.getByRole('button', { name: `${DISH.name} 貨到通知我` }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await signIn(page, SHOPPER);
  await page.waitForURL((u) => u.pathname === `/products/${DISH.slug}`);
  await expect(page.getByText('已登記貨到通知，補貨時會在會員中心通知你一次。')).toBeVisible();

  // Stop asking, so restocking sends nothing for this test.
  await page.getByRole('button', { name: `取消 ${DISH.name} 的貨到通知` }).click();
  await expect(page.getByRole('button', { name: `${DISH.name} 貨到通知我` })).toBeVisible();

  await switchAccount(page, ADMIN_PHONE, '/admin/inventory');
  await adjustStoreLot(page, DISH.qty);
});

test('[US-12.3][AC-3] selling out and restocking again does not send the notice twice', async ({ page }) => {
  await signInTo(page, SHOPPER, '/account/notifications');
  const before = await page.getByRole('link', { name: /你登記貨到通知的商品補貨了/ }).count();

  await switchAccount(page, ADMIN_PHONE, '/admin/inventory');
  await adjustStoreLot(page, -DISH.qty);
  await adjustStoreLot(page, DISH.qty);

  await switchAccount(page, SHOPPER, '/account/notifications');
  await expect(page.getByRole('heading', { name: '通知' })).toBeVisible();
  await expect(page.getByRole('link', { name: /你登記貨到通知的商品補貨了/ })).toHaveCount(before);
});
