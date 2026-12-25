import { expect, test, type Page } from '@playwright/test';
import { ADMIN_PHONE, placeTransferOrder, signIn, switchAccount } from './helpers';

// Acceptance tests for stories that had no test yet; names map to docs/test-traceability.md.
const HOTPOT = { slug: 'ec-hotpot-002', lot: 'EC-HOTPOT-002-S01', name: '團圓暖鍋・經典火鍋湯底＋湯圓' };

async function adjustLot(page: Page, lotNo: string, delta: number) {
  await page.goto('/admin/inventory');
  const row = page.getByRole('row').filter({ hasText: lotNo });
  await expect(row).toBeVisible();
  await row.getByText('調整', { exact: true }).click();
  await row.getByLabel('增減數量').fill(String(delta));
  await row.getByLabel('原因（必填）').selectOption('盤點差異');
  await row.getByRole('button', { name: '儲存' }).click();
  await expect(row.getByText('已調整並留下紀錄')).toBeVisible();
}

test('[31.1][AC-2][31.5][AC-1] low stock is flagged and sold-out items cannot be added', async ({ page }) => {
  await page.goto(`/login?next=/admin/inventory`);
  await signIn(page, ADMIN_PHONE);
  await expect(page.getByRole('link', { name: '庫存與批號' })).toBeVisible();
  await adjustLot(page, HOTPOT.lot, -3);
  await page.goto(`/products/${HOTPOT.slug}`);
  await expect(page.getByText(/只剩 2 份/)).toBeVisible();

  await adjustLot(page, HOTPOT.lot, -2);
  await page.goto(`/products/${HOTPOT.slug}`);
  await expect(page.getByText(/已售完/)).toBeVisible();
  // US-12.3: a sold-out product page offers 貨到通知我 instead of the cart button.
  await expect(page.getByRole('button', { name: /加入購物車/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `${HOTPOT.name} 貨到通知我` })).toBeVisible();
  await page.goto('/products');
  // US-12.6 AC-3: the disabled card button tells a screen reader why.
  await expect(page.getByRole('button', { name: `${HOTPOT.name} 已售完，暫時不能加入購物車` })).toBeDisabled();

  await adjustLot(page, HOTPOT.lot, 5);
  await page.goto(`/products/${HOTPOT.slug}`);
  await expect(page.getByText(/現貨供應/)).toBeVisible();
});

test('[US-02.2][AC-1] the product page shows the full food label and heating steps', async ({ page }) => {
  await page.goto('/products/ec-sp-004');
  for (const label of ['加熱方式', '食品標示', '內容物', '過敏原', '淨重', '保存方式', '有效期限']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText(/^\d[\d,]* 公克$/)).toBeVisible();
  await expect(page.getByText(/\d+ 天，日期見包裝/)).toBeVisible();
});

test('[US-02.2][AC-2] a product with an incomplete label is not offered for sale', async ({ page }) => {
  await page.goto('/products');
  await expect(page.getByText('五柳居')).toHaveCount(0);
  await page.goto('/products/wu-liu-ju');
  await expect(page.getByText('找不到這個頁面')).toBeVisible();
  await expect(page.getByRole('button', { name: /加入購物車/ })).toHaveCount(0);
});

test('[US-02.2][AC-3] an unknown or removed product link points back to the menu', async ({ page }) => {
  await page.goto('/products/no-such-dish');
  await expect(page.getByText('找不到這個頁面')).toBeVisible();
  await page.getByRole('link', { name: '看菜單' }).click();
  await expect(page).toHaveURL(/\/products$/);
});

test('[US-02.3][AC-1] adding and changing quantities keeps the cart and subtotal right after reload', async ({ page }) => {
  await page.goto('/products/ec-bakery-003');
  const add = page.getByRole('button', { name: /加入購物車/ });
  await add.click();
  await expect(page.getByText('已加入購物車（1 份）', { exact: true })).toBeVisible();
  await page.goto('/cart');
  await page.getByRole('button', { name: /^增加 / }).click();
  await expect(page.getByLabel(/數量$/)).toHaveText('2');
  const unit = Number((await page.locator('li p.text-muted').first().textContent())!.match(/NT\$([\d,]+)/)![1]!.replace(/,/g, ''));
  await page.reload();
  await expect(page.getByLabel(/數量$/)).toHaveText('2');
  await expect(page.getByRole('link', { name: /購物車，2/ })).toBeVisible();
  await expect(page.locator('li strong').last()).toHaveText(`NT$${(unit * 2).toLocaleString('en-US')}`);
});

test('[US-02.3][AC-2] quantity cannot pass the stock, and zero removes the line', async ({ page }) => {
  await page.goto('/products/dong-po-rou');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車（1 份）/)).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByRole('button', { name: /^增加 / })).toBeDisabled();
  await expect(page.getByRole('alert').filter({ hasText: '庫存不足，目前剩 1 份' })).toBeVisible();
  await page.getByRole('button', { name: /^減少 / }).click();
  await expect(page.getByText('購物車是空的')).toBeVisible();
});

test('[US-02.3][AC-3] removing the last item shows the empty cart with a way back to the menu', async ({ page }) => {
  await page.goto('/products/ec-bakery-003');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  await page.getByRole('button', { name: /^移除 / }).click();
  await expect(page.getByText('購物車是空的')).toBeVisible();
  await page.getByRole('link', { name: '看菜單' }).click();
  await expect(page).toHaveURL(/\/products$/);
});

test('[3.3][AC-2] a member with no orders sees an empty state and a link to the menu', async ({ page }) => {
  await page.goto('/login?next=/account');
  await signIn(page, '0911000123');
  await expect(page.getByText('還沒有訂單。')).toBeVisible();
  await page.getByRole('link', { name: '看菜單' }).click();
  await expect(page).toHaveURL(/\/products$/);
});

test("[3.3][AC-3] guests must sign in and other members cannot open someone else's order", async ({ page }) => {
  await page.goto('/products/ec-sp-001');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911000456');
  const order = await placeTransferOrder(page);

  await switchAccount(page, '0911000789', `/account/orders/${order.id}`);
  await expect(page.getByText('找不到這個頁面')).toBeVisible();
  await expect(page.getByText(order.number)).toHaveCount(0);

  await page.context().clearCookies();
  await page.goto(`/account/orders/${order.id}`);
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('[US-04.1][AC-2] a malformed phone or code does not sign the shopper in', async ({ page }) => {
  await page.goto('/login?next=/account');
  await page.getByLabel(/手機號碼/).fill('12345');
  await page.getByRole('button', { name: /傳送驗證碼/ }).click();
  await expect(page.getByText('請輸入 09 開頭的 10 碼手機號碼')).toBeVisible();
  await page.getByLabel(/手機號碼/).fill('0911000321');
  await page.getByRole('button', { name: /傳送驗證碼/ }).click();
  await page.getByLabel(/6 位數驗證碼/).fill('12345');
  await page.getByRole('button', { name: '驗證', exact: true }).click();
  await expect(page.getByLabel(/6 位數驗證碼/)).toHaveJSProperty('validity.valid', false);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('[US-04.1][AC-3] after signing out the member pages ask to sign in again', async ({ page }) => {
  await page.goto('/login?next=/account');
  await signIn(page, '0911000654');
  await expect(page.getByRole('button', { name: '登出' })).toBeVisible();
  await page.getByRole('button', { name: '登出' }).click();
  // Leaving before the sign-out request finishes cancels it, so wait for the signed-out page.
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('[32.2][AC-2] the store refuses an unknown or unpaid pickup code and says why', async ({ page }) => {
  await page.goto('/products/ec-sp-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911000987');
  await placeTransferOrder(page);
  await expect(page.getByText(/^\d{6}$/)).toHaveCount(0);

  await switchAccount(page, '0922000111', '/store');
  await page.getByLabel(/掃描取貨 QR/).fill('000000');
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByText('查無此訂單')).toBeVisible();
  await expect(page.getByRole('button', { name: /完成核銷/ })).toHaveCount(0);
});

test('[1.2][AC-1] each role reaches its own back-office pages', async ({ page }) => {
  await page.goto('/login?next=/admin/orders');
  await signIn(page, ADMIN_PHONE);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/orders/);
  await switchAccount(page, '0922000111', '/store');
  await expect(page.getByRole('heading', { name: '自取核銷' })).toBeVisible();
});
