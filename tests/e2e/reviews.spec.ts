import { expect, test } from '@playwright/test';
import { addFromCard, ADMIN_PHONE, confirmTransferAsAdmin, placeTransferOrder, readPickupCode, signIn, switchAccount } from './helpers';

const DISH = '黑蒜暖身・黑蒜頭燉跑山雞湯';
const SLUG = 'ec-sp-002';

test('[21.3][AC-1] [AC-2] [AC-3] review after pickup, shown on the product page and the board, hidden by the shop', async ({ page }) => {
  await page.goto('/products');
  await addFromCard(page, DISH);
  await page.goto('/checkout');
  await signIn(page, '0911999001');
  const order = await placeTransferOrder(page);

  // AC-2: before pickup the order page only explains when reviews open.
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText('只有取貨後才能評價。')).toBeVisible();
  await expect(page.getByRole('button', { name: '送出評價' })).toHaveCount(0);

  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, '0911999001', `/account/orders/${order.id}`);
  const code = await readPickupCode(page);
  await switchAccount(page, '0922000111', '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  // AC-1: after pickup the member rates the dish.
  await switchAccount(page, '0911999001', `/account/orders/${order.id}`);
  await page.getByText('評價這次的菜').waitFor();
  await page.locator('label').filter({ hasText: '4 顆星' }).click();
  await page.getByLabel(/想說的話/).fill('湯很香，加熱十分鐘剛好');
  await page.getByRole('button', { name: '送出評價' }).click();
  await expect(page.getByText('謝謝你的評價，已經放到商品頁了。')).toBeVisible();

  // AC-3: sending again edits the same review.
  await page.getByText('修改評價').click();
  await page.locator('label').filter({ hasText: '5 顆星' }).click();
  await page.getByRole('button', { name: '更新評價' }).click();
  await expect(page.getByText('評價已更新。')).toBeVisible();

  await page.goto(`/products/${SLUG}`);
  const section = page.getByRole('region', { name: '顧客評價' });
  await expect(section.getByText('湯很香，加熱十分鐘剛好')).toHaveCount(1);
  await expect(section.getByTestId('rating-summary')).toContainText('5.0');

  await page.goto('/reviews');
  await expect(page.getByRole('heading', { name: '吃過的人怎麼說' })).toBeVisible();
  await expect(page.getByText('湯很香，加熱十分鐘剛好')).toBeVisible();

  // AC-3: the shop hides it; it leaves the product page and the average.
  await switchAccount(page, ADMIN_PHONE, '/admin/reviews');
  const row = page.getByRole('listitem').filter({ hasText: '湯很香，加熱十分鐘剛好' });
  await row.getByLabel('隱藏這則評價').check();
  await row.getByLabel(/回覆顧客/).fill('謝謝分享！');
  await row.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('已儲存。')).toBeVisible();

  await page.goto(`/products/${SLUG}`);
  await expect(page.getByText('湯很香，加熱十分鐘剛好')).toHaveCount(0);
  await expect(page.getByText('還沒有評價，取貨後歡迎來分享。')).toBeVisible();
});
