import { expect, test, type Page } from '@playwright/test';
import { confirmTransferAsAdmin, placeTransferOrder, readPickupCode, signInTo, switchAccount } from './helpers';

const DISH = 'ec-sp-005'; // NT$780, frozen
const STAFF = '0922000111';
const FRIEND = '0911666301';
const NEWBIE = '0911666302';

const card = (page: Page) => page.getByRole('region', { name: '推薦好友' });

test('[21.14][AC-1] a new member enters a friend\'s code, and the first pickup gives both 50 points and a notice', async ({ page }) => {
  await signInTo(page, FRIEND, '/account');
  const code = (await card(page).getByTestId('referral-code').innerText()).trim();
  expect(code).toMatch(/^R[A-HJ-NP-Z2-9]{6}$/);

  await switchAccount(page, NEWBIE, '/account');
  await card(page).getByLabel('朋友的推薦碼').fill(code.toLowerCase());
  await card(page).getByRole('button', { name: '送出推薦碼' }).click();
  await expect(card(page).getByText('已登記推薦碼，第一筆訂單取貨後你和朋友各得 50 點。')).toBeVisible();
  await expect(card(page).getByLabel('朋友的推薦碼')).toHaveCount(0);

  await page.goto(`/products/${DISH}`);
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  const order = await placeTransferOrder(page);
  await confirmTransferAsAdmin(page, order.number);
  await switchAccount(page, NEWBIE, `/account/orders/${order.id}`);
  const pickup = await readPickupCode(page);
  await switchAccount(page, STAFF, '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(pickup);
  await page.getByRole('button', { name: '查詢' }).click();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  for (const phone of [NEWBIE, FRIEND]) {
    await switchAccount(page, phone, '/account/points');
    await expect(page.getByText(`推薦好禮（訂單 ${order.number} 取貨）`)).toHaveCount(1);
    await page.goto('/account/notifications');
    await expect(page.getByRole('link', { name: /推薦好禮：你和朋友各得推薦點數/ })).toHaveCount(1);
  }
  await page.goto('/account');
  await expect(card(page)).toContainText('已有 1 位朋友完成首購。');
});

test('[21.14][AC-2] entering your own code or an unknown code is refused with the reason', async ({ page }) => {
  await signInTo(page, '0911666303', '/account');
  const own = (await card(page).getByTestId('referral-code').innerText()).trim();
  await card(page).getByLabel('朋友的推薦碼').fill(own);
  await card(page).getByRole('button', { name: '送出推薦碼' }).click();
  await expect(card(page).getByText('不能輸入自己的推薦碼')).toBeVisible();
  await card(page).getByLabel('朋友的推薦碼').fill('RZZZZZZ');
  await card(page).getByRole('button', { name: '送出推薦碼' }).click();
  await expect(card(page).getByText('查無這組推薦碼，請確認後再輸入')).toBeVisible();
  await expect(card(page).getByLabel('朋友的推薦碼')).toBeVisible();
});
