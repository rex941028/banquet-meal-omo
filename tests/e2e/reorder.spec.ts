import { expect, test } from '@playwright/test';
import { addFromCard, placeTransferOrder, signIn, signInTo, switchAccount } from './helpers';

const DISH = '瑤池玉露・招牌魚翅羹';

async function placeAndCancel(page: import('@playwright/test').Page) {
  await page.goto('/products');
  await addFromCard(page, DISH);
  await page.goto('/checkout');
  const { id } = await placeTransferOrder(page);
  await page.goto(`/account/orders/${id}`);
  await page.getByText('不想買了？取消訂單').click();
  await page.getByRole('button', { name: '確定取消這筆訂單' }).click();
  await expect(page).toHaveURL(/cancel=ok/);
  return id;
}

test('[補充][US-12.5][AC-1] the member puts a past order back into the cart in one tap', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, DISH);
  await page.goto('/checkout');
  await signIn(page, '0912345601');
  const { id } = await placeTransferOrder(page);
  await page.goto(`/account/orders/${id}`);
  // A pending order still has its own buttons; reorder shows once it is no longer waiting for payment.
  await expect(page.getByRole('button', { name: '再買一次' })).toHaveCount(0);
  await page.getByText('不想買了？取消訂單').click();
  await page.getByRole('button', { name: '確定取消這筆訂單' }).click();
  await expect(page).toHaveURL(/cancel=ok/);

  await page.getByRole('button', { name: '再買一次' }).click();
  await expect(page).toHaveURL(/\/cart\?reorder=1/);
  await expect(page.getByText('已把上次的 1 份商品放進購物車')).toBeVisible();
  await expect(page.getByRole('link', { name: DISH })).toBeVisible();
  await expect(page.getByLabel(`${DISH} 數量`)).toHaveText('1');
});

test("[補充][US-12.5][AC-3] reordering someone else's order is refused without showing it", async ({ page }) => {
  await signInTo(page, '0912345602', '/account');
  const othersId = await placeAndCancel(page);

  await switchAccount(page, '0912345603', '/products');
  await page.waitForURL(/\/products/);
  const ownId = await placeAndCancel(page);
  await page.goto(`/account/orders/${ownId}`);
  // Swap the hidden order id for the other member's, as a forged request would.
  await page.locator('input[name="orderId"]').last().evaluate((el, v) => ((el as HTMLInputElement).value = v), othersId);
  await page.getByRole('button', { name: '再買一次' }).click();
  await expect(page).toHaveURL(/\/account\?reorder=NOT_FOUND/);
  await expect(page.getByText('找不到這筆訂單')).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByText('購物車是空的')).toBeVisible();
});
