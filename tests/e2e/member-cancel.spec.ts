import { expect, test } from '@playwright/test';
import { addFromCard, placeTransferOrder, signIn } from './helpers';

test('[US-04.4][AC-3] the member cancels a pending order from the order page', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, '瑤池玉露・招牌魚翅羹');
  await page.goto('/checkout');
  await signIn(page, '0912345678');
  const { id } = await placeTransferOrder(page);

  await page.goto(`/account/orders/${id}`);
  await page.getByText('不想買了？取消訂單').click();
  await page.getByRole('button', { name: '確定取消這筆訂單' }).click();
  await expect(page).toHaveURL(/cancel=ok/);
  await expect(page.getByText('訂單已取消', { exact: true })).toBeVisible();
  await expect(page.getByText('已取消', { exact: true })).toBeVisible();
  await expect(page.getByText('不想買了？取消訂單')).toHaveCount(0);
});
