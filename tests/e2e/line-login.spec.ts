import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers';

/** Demo mode stands in for LINE's consent screen; the rest of the flow is the real one. */
async function lineConsent(page: Page, next: string, lineUser: string, answer: '同意並登入' | '取消') {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByRole('link', { name: '使用 LINE 登入' }).click();
  await expect(page.getByRole('heading', { name: '模擬 LINE 授權' })).toBeVisible();
  await page.getByLabel('LINE 帳號（展示用 ID）').fill(lineUser);
  await page.getByRole('button', { name: answer }).click();
}

const memberCard = (page: Page) => page.getByRole('region', { name: '會員資訊' });

test('[1.5][AC-1] a customer bound to LINE signs in with LINE and lands on the page they wanted, as the same member', async ({ page }) => {
  await lineConsent(page, '/account/points', 'U-demo-xiaomei', '同意並登入');
  await page.waitForURL((u) => u.pathname === '/account/points');
  await page.goto('/account');
  await expect(memberCard(page)).toContainText('陳小美，您好・0912-***-678');
});

test('[1.5][AC-2] the first LINE login asks for the phone, binds the existing member, and the next LINE login goes straight in', async ({ page }) => {
  // An existing member who has only used the phone so far.
  await page.goto('/login?next=/account');
  await signIn(page, '0911666401');
  await page.waitForURL((u) => u.pathname === '/account');
  await page.context().clearCookies();

  await lineConsent(page, '/account', 'U-e2e-bind-401', '同意並登入');
  await page.waitForURL((u) => u.pathname === '/login' && u.searchParams.get('line') === 'bind');
  await expect(page.getByText('LINE 授權成功，還差一步')).toBeVisible();
  await expect(page.getByRole('link', { name: '使用 LINE 登入' })).toHaveCount(0);
  await signIn(page, '0911666401');
  await page.waitForURL((u) => u.pathname === '/account');
  await expect(memberCard(page)).toContainText('0911-***-401');

  // Signed out, LINE alone now reaches the same member.
  await page.context().clearCookies();
  await lineConsent(page, '/account', 'U-e2e-bind-401', '同意並登入');
  await page.waitForURL((u) => u.pathname === '/account');
  await expect(memberCard(page)).toContainText('0911-***-401');
});

test('[1.5][AC-3] cancelling LINE authorization shows why, offers the phone login, and signs nobody in', async ({ page }) => {
  await lineConsent(page, '/account', 'U-demo-xiaomei', '取消');
  await page.waitForURL((u) => u.pathname === '/login');
  await expect(page.getByText('你取消了 LINE 授權，沒有登入。可以改用手機號碼登入。')).toBeVisible();
  await expect(page.getByLabel(/手機號碼/)).toBeVisible();
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
});
