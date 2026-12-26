import { expect, test } from '@playwright/test';
import { addFromCard, confirmTransferAsAdmin, placeTransferOrder, signIn, switchAccount } from './helpers';

// Journey 1 (spec 31.1, 31.2, 11.5): browse → cart → checkout → transfer → staff confirm → pickup QR.
test('[31.2][AC-1] online purchase paid by bank transfer', async ({ page }) => {
  await page.goto('/products/hong-xun-mi-gao');
  await expect(page.getByRole('heading', { name: '紅蟳米糕' })).toBeVisible();
  await expect(page.getByText('食品標示')).toBeVisible();
  await page.getByRole('button', { name: /加入購物車・NT\$880/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();

  await page.goto('/cart');
  await page.getByRole('link', { name: '前往結帳' }).click();
  await signIn(page, '0911222333');
  await expect(page.getByText(/已驗證 0911-\*\*\*-333/)).toBeVisible();
  await expect(page.getByText('銀行轉帳', { exact: true })).toBeVisible();
  await expect(page.getByText('NT$880').last()).toBeVisible();

  const order = await placeTransferOrder(page);
  await expect(page.getByText('NT$880')).toBeVisible();

  await confirmTransferAsAdmin(page, order.number);

  await switchAccount(page, '0911222333', `/checkout/result?order=${order.id}`);
  await expect(page.getByRole('heading', { name: '已確認入帳' })).toBeVisible();
  await page.getByRole('link', { name: '查看取貨 QR' }).click();
  await expect(page.locator('strong.tracking-\\[0\\.2em\\]')).toHaveText(/^\d{6}$/);
});

test('[31.2][AC-1] an unconfirmed order waits for the transfer', async ({ page }) => {
  await page.goto('/products/ec-sp-003');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText('已加入購物車（1 份）', { exact: true })).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911222444');
  const order = await placeTransferOrder(page);
  await page.goto(`/checkout/result?order=${order.id}`);
  await expect(page.getByRole('heading', { name: '等待轉帳確認' })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看轉帳資訊' })).toBeVisible();
});

test('[31.2][AC-3] a checkout the network sends twice is one order; checking out again is another', async ({ page }) => {
  const dish = '酒家風華・魷魚螺肉蒜';
  const orders = async () => {
    await page.goto('/account');
    return page.locator('a[href^="/account/orders/"]').evaluateAll((links) => [...new Set(links.map((a) => (a as HTMLAnchorElement).pathname))]);
  };
  await page.goto('/products');
  await addFromCard(page, dish);
  await page.goto('/checkout');
  await signIn(page, '0911222555');
  await expect(page.getByText(/已驗證 0911-\*\*\*-555/)).toBeVisible();

  const sending = page.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname === '/checkout' && (r.postData() ?? '').includes('acceptTerms'));
  const first = await placeTransferOrder(page);
  const sent = await sending;
  // The very same bytes again, with the cookies (and so the cart) of the first time.
  const { 'content-length': _length, ...headers } = await sent.allHeaders();
  const resent = await page.request.post(sent.url(), {
    headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(':'))),
    data: sent.postDataBuffer()!,
    maxRedirects: 0,
  });
  expect(resent.headers()['x-action-redirect'] ?? resent.headers()['location']).toContain(`order=${first.id}`);
  expect(await orders()).toEqual([`/account/orders/${first.id}`]);

  await page.goto('/products');
  await addFromCard(page, dish);
  await page.goto('/checkout');
  const second = await placeTransferOrder(page);
  expect(second.id).not.toBe(first.id);
  expect((await orders()).sort()).toEqual([first.id, second.id].map((id) => `/account/orders/${id}`).sort());
});
