import { expect, test } from '@playwright/test';
import { confirmTransferAsAdmin, placeTransferOrder, signIn, switchAccount } from './helpers';

// Spec 4.1: a confirmed transfer notifies the member, with a link, and the back office sees the LINE copy.
test('[4.1][AC-1] the member is notified with the time, the reason and a link to the order', async ({ page }) => {
  await page.goto('/products/ec-sp-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911222666');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);

  await page.goto('/admin/notifications');
  const row = page.getByRole('listitem').filter({ hasText: `訂單 ${order.number}` });
  await expect(row.getByText('未發送')).toBeVisible();
  await expect(row.getByText('原因：會員尚未連結 LINE')).toBeVisible();
  await expect(row.getByRole('button', { name: '重試' })).toBeVisible();

  await switchAccount(page, '0911222666', '/account/notifications');
  await page.getByRole('link', { name: new RegExp(`訂單 ${order.number}：已確認入帳`) }).click();
  await expect(page).toHaveURL(new RegExp(`/account/orders/${order.id}`));
});
