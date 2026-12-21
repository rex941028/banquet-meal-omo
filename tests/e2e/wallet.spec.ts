import { expect, test } from '@playwright/test';
import { addFromCard, ADMIN_PHONE, confirmTransferAsAdmin, placeTransferOrder, readPickupCode, signIn, switchAccount } from './helpers';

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
  // The second row sorts tickets into usable / used / void; the used pass moves to 「已取貨」.
  await switchAccount(page, '0911888001', '/account/wallet?tab=pass');
  await expect(page.locator(`#pass-${order.id}`)).toHaveCount(0);
  await page.getByRole('navigation', { name: '票券狀態' }).getByRole('link', { name: /^已取貨/ }).click();
  await expect(page).toHaveURL(/tab=pass&status=used$/);
  const used = page.locator(`#pass-${order.id}`);
  await expect(used.getByText('已使用', { exact: true })).toBeVisible();
  await expect(used.getByText(/已取貨・使用時間/)).toBeVisible();
  await expect(used.getByRole('img', { name: /取貨 QR code/ })).toHaveCount(0);
  await expect(used.getByText(code)).toHaveCount(0);
});

test('[32.1][AC-2] expired tickets and coupons are not shown as usable; an empty tab says so', async ({ page }) => {
  await page.goto('/login?next=%2Faccount%2Fwallet%3Ftab%3Dredeem');
  await signIn(page, '0912345678');
  // The tab shows how many can be used as a filled dot; the usable group is first.
  const tabs = page.getByRole('navigation', { name: '票券分類' });
  await expect(tabs.getByRole('link', { name: '兌換券 2 張可使用' })).toBeVisible();
  const statuses = page.getByRole('navigation', { name: '票券狀態' });
  await expect(statuses.getByRole('link', { name: /^可使用/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('listitem').filter({ hasText: '喜宴小菜兌換券' }).getByText('出示兌換 QR')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '中秋月餅兌換券' })).toHaveCount(0);
  await statuses.getByRole('link', { name: /^已失效/ }).click();
  const old = page.getByRole('listitem').filter({ hasText: '中秋月餅兌換券' });
  await expect(old.getByText('已過期', { exact: true })).toBeVisible();
  await expect(old.getByText('出示兌換 QR')).toHaveCount(0);
  await statuses.getByRole('link', { name: /^已兌換/ }).click();
  await expect(page.getByText('沒有已兌換的兌換券')).toBeVisible();

  await page.getByRole('navigation', { name: '票券分類' }).getByRole('link', { name: /優惠券/ }).click();
  await expect(page).toHaveURL(/tab=coupon$/);
  await page.getByRole('navigation', { name: '票券狀態' }).getByRole('link', { name: /^已失效/ }).click();
  const expired = page.getByRole('listitem').filter({ hasText: '秋季回饋 NT$50（已過期）' });
  await expect(expired.getByText('已過期', { exact: true })).toBeVisible();
  await expect(expired.getByText('可使用', { exact: true })).toHaveCount(0);
  await expect(page.getByText('優惠券使用規則')).toBeVisible();
});

test('[32.1][AC-1] [AC-2] [AC-3] an issued redemption ticket is shown as a QR and redeemed once at the store', async ({ page }) => {
  // The member signs in once so the account exists, then the admin hands them a ticket.
  await page.goto('/login?next=%2Faccount%2Fwallet%3Ftab%3Dredeem');
  await signIn(page, '0911888003');
  await expect(page.getByText('目前沒有兌換券')).toBeVisible();
  await switchAccount(page, ADMIN_PHONE, '/admin/tickets');
  await page.getByLabel('名稱').fill('來店禮兌換券');
  await page.getByLabel('兌換內容').fill('到門市兌換小菜一份');
  await page.getByLabel(/發給哪位會員/).fill('0911888003');
  await page.getByRole('button', { name: '發出兌換券' }).click();
  await expect(page.getByText('已發出 1 張兌換券。')).toBeVisible();

  await switchAccount(page, '0911888003', '/account/wallet?tab=redeem');
  const card = page.getByRole('listitem').filter({ hasText: '來店禮兌換券' });
  await expect(card.getByText('可使用', { exact: true })).toBeVisible();
  await card.getByText('出示兌換 QR').click();
  await expect(card.getByRole('img', { name: /兌換券 QR code/ })).toBeVisible();
  const code = (await card.locator('strong').textContent())!.trim();
  expect(code).toMatch(/^RD\d{6}$/);

  // The pickup scanner takes ticket codes too and opens the ticket screen.
  await switchAccount(page, '0922000111', '/store');
  await page.getByLabel(/掃描取貨 QR/).fill(code.toLowerCase());
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page).toHaveURL(new RegExp(`/store/tickets\\?code=${code}`));
  await expect(page.getByText('可兌換')).toBeVisible();
  await page.getByRole('button', { name: '已交給顧客，完成兌換' }).click();
  await expect(page.getByText('兌換完成')).toBeVisible();

  // AC-2: the same ticket cannot be used again.
  await page.getByRole('link', { name: '掃下一張' }).click();
  await page.getByLabel(/掃描兌換券 QR/).fill(code);
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText('這張券已兌換過')).toBeVisible();

  await switchAccount(page, '0911888003', '/account/wallet?tab=redeem&status=used');
  const used = page.getByRole('listitem').filter({ hasText: '來店禮兌換券' });
  await expect(used.getByText('已使用', { exact: true })).toBeVisible();
  await expect(used.getByText('出示兌換 QR')).toHaveCount(0);
});
