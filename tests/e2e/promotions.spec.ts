import { expect, test, type Page } from '@playwright/test';
import { ADMIN_PHONE, placeTransferOrder, signIn, signInTo } from './helpers';

// Spec 6.3: the cart applies the promotion by itself and says what is missing.
test('[6.3][AC-1] the cart shows what is missing, then applies the promotion through checkout', async ({ page }) => {
  await page.goto('/products/ec-hotpot-001');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  const box = page.getByLabel('滿額活動');
  await expect(box).toContainText('再 1 件可享「火鍋任選 2 件折 NT$150」');

  await page.goto('/products/ec-hotpot-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  await expect(box).toContainText('已套用「火鍋任選 2 件折 NT$150」・折 NT$150');

  await page.goto('/checkout');
  await signIn(page, '0912345678');
  const line = page.locator('div', { hasText: /^活動「火鍋任選 2 件折 NT\$150」/ }).last();
  await expect(line).toContainText('−NT$150');
  const order = await placeTransferOrder(page);
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText('活動「火鍋任選 2 件折 NT$150」')).toBeVisible();
});

test('[6.3][AC-2] an admin pauses a promotion and the cart stops applying it', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/promotions');
  const row = page.getByRole('listitem').filter({ hasText: '火鍋任選 2 件折 NT$150' });
  await expect(row.getByText('進行中')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '已結束' })).toHaveCount(1);
  await row.getByRole('button', { name: '暫停' }).click();
  await expect(row.getByText('已暫停')).toBeVisible();

  await page.goto('/products/ec-hotpot-001');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await page.goto('/products/ec-hotpot-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByText('火鍋任選 2 件折 NT$150')).toHaveCount(0);

  await page.goto('/admin/promotions');
  await row.getByRole('button', { name: '恢復' }).click();
  await expect(row.getByText('進行中')).toBeVisible();
});

/** An admin adds "spend NT$15,000 in `category`, get 10 of `giftSlug`"; returns its row, to pause it afterwards. */
async function addGiftPromotion(page: Page, title: string, category: string, giftSlug: string) {
  await signInTo(page, ADMIN_PHONE, '/admin/promotions');
  await page.getByLabel(/活動名稱/).fill(title);
  await page.getByLabel('類型').selectOption('spend_gift');
  await page.getByLabel(/門檻/).fill('15000');
  await page.getByLabel(/適用分類/).fill(category);
  await page.getByLabel(/贈品（/).selectOption(giftSlug);
  await page.getByLabel('每筆送幾份').fill('10');
  await page.getByLabel('結束日').fill('2099-01-01');
  await page.getByRole('button', { name: '新增活動' }).click();
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row.getByText('進行中')).toBeVisible();
  return row;
}

async function openCart(page: Page, baseURL: string, lines: { slug: string; qty: number }[]) {
  await page.context().addCookies([{ name: 'cart', value: encodeURIComponent(JSON.stringify(lines)), url: baseURL }]);
  await page.goto('/cart');
}

/** How many of a product the store has left, as the cart tells a customer who wants too many. */
async function stockOf(page: Page, baseURL: string, slug: string) {
  await openCart(page, baseURL, [{ slug, qty: 99 }]);
  return Number(/目前剩 (\d+) 份/.exec((await page.getByText(/庫存不足，目前剩/).textContent())!)![1]);
}

test('[6.3][AC-3] sets that use up the gift: the pages say so and the order gets the promotion they showed', async ({ page, baseURL }) => {
  const title = '組合滿 15,000 送中封肉';
  const row = await addGiftPromotion(page, title, '組合', 'ec-mt-001');
  // Each set holds one portion of the gift, so buying every set there is leaves none to give.
  await openCart(page, baseURL!, [{ slug: 'ec-set-001', qty: await stockOf(page, baseURL!, 'ec-set-001') }]);
  const short = `「${title}」的贈品已送完，這筆不附贈。`;
  await expect(page.getByText(short)).toBeVisible();
  await page.goto('/checkout');
  await expect(page.getByText(short)).toBeVisible();
  // "送<gift> × 1" or "−NT$300", whichever is next best.
  const shown = (await page.getByText(/^活動「/).locator('xpath=following-sibling::span').textContent())!;
  const order = await placeTransferOrder(page);
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText(shown.replace(/^送/, '贈品：'), { exact: true })).toBeVisible();
  await expect(page.getByText(/^贈品：.*中封肉/)).toHaveCount(0);

  // Give the portions back and stop the promotion for the tests that follow.
  await page.getByText('不想買了？取消訂單').click();
  await page.getByRole('button', { name: '確定取消這筆訂單' }).click();
  await expect(page).toHaveURL(/cancel=ok/);
  await page.goto('/admin/promotions');
  await row.getByRole('button', { name: '暫停' }).click();
  await expect(row.getByText('已暫停')).toBeVisible();
});

test('[6.3][AC-3] an add-on picked at checkout can use up the gift, and the page says so at once', async ({ page, baseURL }) => {
  const title = '主食滿 15,000 送 10 份';
  const row = await addGiftPromotion(page, title, '主食', 'ec-rc-001');
  // The cart leaves 11 portions: enough for the 10 of the gift, until two more go as add-ons.
  const left = await stockOf(page, baseURL!, 'ec-rc-001');
  await openCart(page, baseURL!, [{ slug: 'ec-rc-001', qty: left - 11 }, { slug: 'ec-sp-005', qty: 1 }]);
  await page.goto('/checkout');
  const gift = page.getByText(`活動「${title}」`);
  const short = page.getByText(`「${title}」的贈品已送完，這筆不附贈。`);
  await expect(gift).toBeVisible();
  await page.locator('#addon_ec-rc-001').selectOption('2');
  await expect(short).toBeVisible();
  await expect(gift).toHaveCount(0);
  await page.locator('#addon_ec-rc-001').selectOption('0');
  await expect(gift).toBeVisible();

  await page.goto('/admin/promotions');
  await row.getByRole('button', { name: '暫停' }).click();
  await expect(row.getByText('已暫停')).toBeVisible();
});
