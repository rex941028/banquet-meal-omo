import { expect, test, type Page } from '@playwright/test';
import { confirmTransferAsAdmin, placeTransferOrder, readPickupCode, signIn, switchAccount } from './helpers';

const DISH = { slug: 'ec-sp-005', name: '酒家風華・魷魚螺肉蒜' }; // NT$780, frozen
const STAFF = '0922000111';

/** The member buys `qty` of the dish; staff confirm the transfer and, if asked, hand it over. */
async function buy(page: Page, phone: string, qty: number, pickUp: boolean, signedIn: boolean) {
  await page.goto(`/products/${DISH.slug}`);
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  for (let n = 2; n <= qty; n += 1) {
    await page.getByRole('button', { name: /^增加 / }).click();
    await expect(page.getByLabel(/數量$/)).toHaveText(String(n));
  }
  await page.goto('/checkout');
  if (!signedIn) await signIn(page, phone);
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);
  if (pickUp) {
    await switchAccount(page, phone, `/account/orders/${order.id}`);
    const code = await readPickupCode(page);
    await switchAccount(page, STAFF, '/store');
    await page.getByLabel(/掃描取貨 QR/).fill(code);
    await page.getByRole('button', { name: '查詢' }).click();
    await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
    await expect(page.getByText('核銷完成')).toBeVisible();
  }
  return order;
}

const memberCard = (page: Page) => page.getByRole('region', { name: '會員資訊' });

test('[21.1][AC-1] picking up NT$3,000 raises the member to 銀卡, and the next order earns 1.5 times', async ({ page }) => {
  const phone = '0911666101';
  await buy(page, phone, 4, true, false);

  await switchAccount(page, phone, '/account');
  await expect(memberCard(page)).toContainText('銀卡會員');
  await expect(memberCard(page)).toContainText('點數 1.5 倍');
  await expect(memberCard(page)).toContainText(/再 NT\$[\d,]+ 升金卡會員/);

  const second = await buy(page, phone, 1, false, true);
  await switchAccount(page, phone, '/account/points');
  const tier = page.getByRole('region', { name: '會員等級' });
  await expect(tier.getByRole('heading', { name: '銀卡會員・點數 1.5 倍' })).toBeVisible();
  await expect(tier.getByRole('list', { name: '等級異動' })).toContainText('一般會員 → 銀卡會員');
  await expect(page.getByText(`訂單 ${second.number} 累點（銀卡會員 1.5 倍）`)).toBeVisible();
});

test('[21.1][AC-2] a return takes its refund out of the spend and the member drops back to 一般會員', async ({ page }) => {
  const phone = '0911666102';
  const order = await buy(page, phone, 4, true, false);

  await page.getByRole('link', { name: '退貨登錄' }).first().click();
  await page.getByLabel('訂單編號').fill(order.number);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByLabel(/退貨數量/).fill('3');
  await page.getByLabel(/退貨原因/).fill('包裝破損');
  await page.getByRole('button', { name: '登錄退貨' }).click();
  await expect(page.getByText(/已登錄退貨/)).toBeVisible();

  await switchAccount(page, phone, '/account/points');
  const tier = page.getByRole('region', { name: '會員等級' });
  await expect(tier.getByRole('heading', { name: '一般會員・點數 1 倍' })).toBeVisible();
  await expect(tier.getByRole('list', { name: '等級異動' })).toContainText(`銀卡會員 → 一般會員（訂單 ${order.number} 退貨`);
  await expect(page.getByText(`訂單 ${order.number} 退貨，扣回累積點數`)).toBeVisible();
});
