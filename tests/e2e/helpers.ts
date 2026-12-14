import { expect, type Page } from '@playwright/test';

/** Demo-mode phone OTP: any 6 digits sign in. */
export async function signIn(page: Page, phone: string) {
  await page.getByLabel(/手機號碼/).fill(phone);
  await page.getByRole('button', { name: /傳送驗證碼/ }).click();
  await page.getByLabel(/6 位數驗證碼/).fill('123456');
  await page.getByRole('button', { name: '驗證', exact: true }).click();
}

export async function addFromCard(page: Page, name: string) {
  await page.getByRole('button', { name: `把 ${name} 加入購物車` }).first().click();
  await expect(page.getByRole('link', { name: /購物車，[1-9]/ })).toBeVisible();
}

export async function submitBankTransfer(page: Page): Promise<string> {
  await page.getByRole('button', { name: '送出轉帳訂單' }).click();
  await expect(page.getByText('待轉帳確認（保留 24 小時）')).toBeVisible();
  await expect(page.getByText(/剩餘時間 \d{2}:\d{2}:\d{2}/)).toBeVisible();
  const heading = await page.getByRole('heading', { name: /訂單 BM.*已成立/ }).textContent();
  const match = heading?.match(/訂單 (BM\S+) 已成立/);
  expect(match).not.toBeNull();
  return match![1]!;
}
