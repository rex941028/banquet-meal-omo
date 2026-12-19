import { expect, type Page } from '@playwright/test';

export const ADMIN_PHONE = '0933000222';

/** Demo-mode phone OTP: any 6 digits sign in. */
export async function signIn(page: Page, phone: string) {
  await page.getByLabel(/手機號碼/).fill(phone);
  await page.getByRole('button', { name: /傳送驗證碼/ }).click();
  await page.getByLabel(/6 位數驗證碼/).fill('123456');
  await page.getByRole('button', { name: '驗證', exact: true }).click();
}

/** Switch to another account, then land on `next`. */
export async function switchAccount(page: Page, phone: string, next: string) {
  await page.goto(`/login?denied=1&next=${encodeURIComponent(next)}`);
  await signIn(page, phone);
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
