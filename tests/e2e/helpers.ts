import { expect, type Page } from '@playwright/test';

export const ADMIN_PHONE = '0933000222';

/** Demo-mode phone OTP: any 6 digits sign in. */
export async function signIn(page: Page, phone: string) {
  await page.getByLabel(/手機號碼/).fill(phone);
  await page.getByRole('button', { name: /傳送驗證碼/ }).click();
  await page.getByLabel(/6 位數驗證碼/).fill('123456');
  await page.getByRole('button', { name: '驗證', exact: true }).click();
}

/**
 * Sign in from the login page and wait until the browser has landed on `path`.
 * Going to another page before the sign-in redirect finishes races with it, so
 * tests that need a signed-in back-office page start here.
 */
export async function signInTo(page: Page, phone: string, path: string) {
  await page.goto(`/login?next=${encodeURIComponent(path)}`);
  await signIn(page, phone);
  await page.waitForURL((u) => u.pathname === path);
}

/** Switch to another account, then land on `next`. */
export async function switchAccount(page: Page, phone: string, next: string) {
  await page.goto(`/login?denied=1&next=${encodeURIComponent(next)}`);
  await signIn(page, phone);
  // Wait for the sign-in redirect, or a click on the next page can race with it.
  const path = new URL(next, 'http://x').pathname;
  await page.waitForURL((u) => u.pathname === path);
  // The client router can still be finishing that redirect; a click before it settles is dropped.
  await page.waitForLoadState('networkidle');
}

export async function addFromCard(page: Page, name: string) {
  await page.getByRole('button', { name: `把 ${name} 加入購物車` }).first().click();
  await expect(page.getByRole('link', { name: /購物車，[1-9]/ })).toBeVisible();
}

/** Places the order on /checkout and returns its id and number from the transfer page. */
export async function placeTransferOrder(page: Page) {
  await page.getByRole('checkbox', { name: /我已閱讀並同意/ }).check();
  await page.getByRole('button', { name: '確認訂單並取得轉帳資訊' }).click();
  await expect(page.getByRole('heading', { name: '訂單已建立，請轉帳' })).toBeVisible();
  const id = new URL(page.url()).searchParams.get('order')!;
  const number = (await page.locator('dd.font-mono').textContent())!.trim();
  return { id, number };
}

/** Staff check the bank and confirm the transfer in the back office (spec 11.5). */
export async function confirmTransferAsAdmin(page: Page, orderNumber: string) {
  await switchAccount(page, ADMIN_PHONE, '/admin/orders');
  const row = page.getByRole('row').filter({ hasText: orderNumber });
  await row.getByRole('button', { name: '確認入帳' }).click();
  await expect(page.getByText('已確認入帳，顧客會收到取貨 QR。')).toBeVisible();
}

/** From the order page, open the pickup pass in the wallet (32.1) and read its 6-digit code. */
export async function readPickupCode(page: Page) {
  await page.getByRole('link', { name: '到票夾出示取貨 QR' }).click();
  await expect(page).toHaveURL(/\/account\/wallet\?tab=pass&show=/);
  const code = (await page.locator('strong.tracking-\\[0\\.2em\\]').textContent())!.trim();
  expect(code).toMatch(/^\d{6}$/);
  return code;
}
