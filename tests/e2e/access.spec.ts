import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, signIn, signInTo, switchAccount } from './helpers';

// US-8.2: back-office routes are role-gated.
test('[1.2][AC-2] guests and customers cannot open the store or admin screens', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  await signIn(page, '0911999000');
  await page.goto('/admin/products');
  await expect(page).toHaveURL(/denied=1/);
  await expect(page.getByText('這個頁面需要其他權限')).toBeVisible();
  await page.goto('/store');
  await expect(page).toHaveURL(/denied=1/);
});

test('[1.2][AC-2] the redirect a guest or customer gets carries no back-office data', async ({ page }) => {
  // The browser only shows the login page, so look inside the redirect response itself.
  const data = { '/admin/inventory': 'HXM-S01', '/admin/coupons': 'WELCOME100', '/admin/staff': '林經理' };
  const body = async (path: string, headers: Record<string, string> = {}) => (await page.request.get(path, { maxRedirects: 0, headers })).text();
  const expectNothing = async () => {
    for (const [path, secret] of Object.entries(data)) {
      expect(await body(path), path).not.toContain(secret);
      expect(await body(path, { RSC: '1' }), `${path} (client navigation)`).not.toContain(secret);
    }
  };
  await expectNothing();
  await signInTo(page, '0911999001', '/account');
  await expectNothing();
  await switchAccount(page, ADMIN_PHONE, '/admin/inventory');
  for (const [path, secret] of Object.entries(data)) expect(await body(path), path).toContain(secret);
});

test('[1.5][AC-1] a login link cannot send the customer to another site', async ({ page }) => {
  await page.goto('/login?next=%2F%09%2Fevil.example');
  await signIn(page, '0911999002');
  await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/account$/);
  // Already signed in: the login page forwards at once.
  await page.goto('/login?next=%2F%09%2Fevil.example');
  await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/account$/);
});

test('[31.8][AC-2] admins cannot publish a product with an incomplete food label', async ({ page }) => {
  await page.goto('/login?next=/admin/products/wu-liu-ju');
  await signIn(page, '0933000222');
  await expect(page.getByRole('button', { name: /上架（還缺 3 項）/ })).toBeDisabled();
  await page.getByLabel('淨重（公克）').fill('900');
  await page.getByLabel('保存方式').fill('冷凍 −18°C 以下保存');
  await page.getByLabel('有效期限（天）').fill('180');
  await expect(page.getByRole('button', { name: '儲存並上架' })).toBeEnabled();
});
