import { expect, test } from '@playwright/test';
import { addFromCard, confirmTransferAsAdmin, placeTransferOrder, signIn, signInTo, switchAccount } from './helpers';

// PR 132 (member centre), PR 119 (sign-in button in the header).
test('[US-04.1][AC-1] the header button signs the shopper in, lands on the member page and survives a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const header = page.getByRole('banner');
  await header.getByRole('link', { name: '登入', exact: true }).click();
  await signIn(page, '0911666501');
  await page.waitForURL((u) => u.pathname === '/account');
  await expect(header.getByRole('link', { name: '會員中心', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: '登入', exact: true })).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('region', { name: '會員資訊' })).toContainText('0911');
});

test('[3.3][AC-1] the member centre lists the order under the right tab and says what to do next', async ({ page }) => {
  const phone = '0911666502';
  await page.goto('/products');
  await addFromCard(page, '圍爐守歲・御膳漢方薑母鴨');
  await page.goto('/checkout');
  await signIn(page, phone);
  const order = await placeTransferOrder(page);

  await page.goto('/account');
  const todo = page.getByRole('region', { name: '待辦事項' });
  await expect(todo).toContainText(order.number);
  await expect(todo.getByRole('link', { name: '查看轉帳資訊' })).toHaveAttribute('href', `/account/orders/${order.id}`);

  const tabs = page.getByRole('navigation', { name: '訂單狀態' });
  const list = page.getByRole('region', { name: '我的訂單' });
  await tabs.getByRole('link', { name: '進行中（1）' }).click();
  await expect(tabs.getByRole('link', { name: '進行中（1）' })).toHaveAttribute('aria-current', 'page');
  await expect(list).toContainText(order.number);
  await expect(list).toContainText('NT$1,180');
  await tabs.getByRole('link', { name: '已完成（0）' }).click();
  await expect(list).toContainText('這個分類沒有訂單。');
  await expect(list).not.toContainText(order.number);

  // Once the transfer is confirmed, the next step and the wallet badge change.
  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, phone, '/account');
  await expect(todo.getByRole('link', { name: '出示取貨 QR' })).toHaveAttribute('href', '/account/wallet');
  await expect(page.getByRole('navigation', { name: '會員功能' }).getByRole('link', { name: '票夾' })).toContainText('1');
});

test('[3.3][AC-2] a new member sees no to-do list and no order tabs', async ({ page }) => {
  await signInTo(page, '0911666503', '/account');
  await expect(page.getByText('還沒有訂單。')).toBeVisible();
  await expect(page.getByRole('region', { name: '待辦事項' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: '訂單狀態' })).toHaveCount(0);
});
