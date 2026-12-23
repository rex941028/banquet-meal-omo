import { expect, test, type Page } from '@playwright/test';
import { ADMIN_PHONE, signIn, signInTo, switchAccount } from './helpers';

const VIEWER = '0911666601';
const CLERK = '0911666602';

async function addStaff(page: Page, phone: string, role: string) {
  await page.getByLabel('手機號碼').fill(phone);
  await page.getByLabel('角色', { exact: true }).selectOption({ label: role });
  await page.getByRole('button', { name: '新增員工' }).click();
}

test('[US-14.4][AC-1] a new 報表檢視 signs in with the SMS code and sees only the reports', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/staff');
  await addStaff(page, VIEWER, '報表檢視（只看數據分析與報表）');
  await expect(page.getByText('已新增員工')).toBeVisible();

  await switchAccount(page, VIEWER, '/admin/analytics');
  await expect(page.getByRole('heading', { name: '今天要處理' })).toBeVisible();
  await expect(page.getByRole('link', { name: '商品' })).toHaveCount(0);
  await page.goto('/admin/products');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fproducts&denied=1/);
  await page.goto('/store');
  await expect(page).toHaveURL(/\/login\?next=%2Fstore&denied=1/);
});

test('[US-14.4][AC-2] a disabled clerk is signed out on the next request and cannot sign in again', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/staff');
  await addStaff(page, CLERK, '門市店員（門市核銷、退貨與入帳）');
  await expect(page.getByText('已新增員工')).toBeVisible();

  // The clerk works at the store in another browser.
  const clerk = await page.context().browser()!.newContext();
  const store = await clerk.newPage();
  await store.goto('/login?next=%2Fstore');
  await signIn(store, CLERK);
  await store.waitForURL((u) => u.pathname === '/store');

  await page.getByRole('button', { name: `停用 ${CLERK}` }).click();
  await expect(page.getByText('已停用，對方下一次操作就會被登出。')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '0911-***-602' })).toContainText('已停用');

  await store.reload();
  await expect(store).toHaveURL(/\/login/);
  await store.goto('/login?next=%2Fstore');
  await signIn(store, CLERK);
  await expect(store.getByText('這個帳號已停用，請洽管理者')).toBeVisible();
  await clerk.close();

  await page.goto('/admin/audit');
  await expect(page.getByRole('listitem').filter({ hasText: '0911666602' }).first()).toContainText('權限變更');
});

test('[US-14.4][AC-3] the only admin cannot disable or demote themselves', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/staff');
  await page.getByRole('button', { name: `停用 ${ADMIN_PHONE}` }).click();
  await expect(page.getByText('不能停用自己的帳號')).toBeVisible();
  const me = page.getByRole('listitem').filter({ hasText: '你自己' });
  await me.getByRole('combobox').selectOption('staff');
  await me.getByRole('button', { name: '更新角色' }).click();
  await expect(page.getByText('至少要保留一位管理者，不能把最後一位管理者降級')).toBeVisible();
});

test('[US-14.4][AC-4] a malformed phone or an existing staff phone is refused', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/staff');
  await addStaff(page, '12345', '門市店員（門市核銷、退貨與入帳）');
  await expect(page.getByText('請輸入 09 開頭的 10 碼手機號碼')).toBeVisible();
  await addStaff(page, '0922000111', '門市店員（門市核銷、退貨與入帳）');
  await expect(page.getByText('這個手機號碼已經是員工')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '0922-***-111' })).toHaveCount(1);
});
