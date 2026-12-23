import { expect, test } from '@playwright/test';

test('[6.1][AC-1] the home page is a brand front door that leads to the menu', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /喜宴上的招牌菜/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '怎麼買？三步驟帶回家' })).toBeVisible();
  await page.getByRole('link', { name: '看菜單' }).first().click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole('heading', { level: 1, name: '菜單' })).toBeVisible();
});

for (const [path, heading] of [
  ['/about', '從宴席廚房，到你家餐桌'],
  ['/guide', '訂購與取貨說明'],
  ['/faq', '常見問題'],
  ['/column', '喜宴好味專欄'],
  ['/column/first-order', '從下單到取貨：第一次購買就上手'],
] as const) {
  test(`[6.1][AC-2] content page ${path} renders without horizontal scroll at 375px`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test('[6.1][AC-3] FAQ answers open and close', async ({ page }) => {
  await page.goto('/faq');
  const q = page.locator('summary', { hasText: '可以宅配嗎？' });
  const answer = page.getByText('目前只提供會館門市自取，不提供宅配。');
  await expect(answer).toBeHidden();
  await q.click();
  await expect(answer).toBeVisible();
  await q.click();
  await expect(answer).toBeHidden();
});

test('[6.1][AC-1] the about and guide pages name the Xinzhuang founding store', async ({ page }) => {
  await page.goto('/about');
  await expect(page.getByText('新莊創始店', { exact: true })).toBeVisible();
  await expect(page.getByText('台北忠孝館', { exact: true })).toBeVisible();
  await page.goto('/guide');
  await expect(page.getByRole('main').getByText('喜宴好味 新莊創始店')).toBeVisible();
  await expect(page.getByRole('main').getByText('捷運新莊線「輔大站」1 號出口', { exact: false })).toBeVisible();
  // The storefront picture, marked as an illustration since the store is fictional.
  const photo = page.getByRole('main').getByRole('img', { name: /新莊創始店的店面/ });
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.getByRole('main').getByText('示意圖', { exact: true })).toBeVisible();
});

test('[6.1][AC-4] an unknown column article shows not found with a way back to the column list', async ({ page }) => {
  await page.goto('/column/no-such-article');
  await expect(page.getByRole('heading', { name: '找不到這篇文章' })).toBeVisible();
  await page.getByRole('link', { name: '回到專欄列表' }).click();
  await expect(page).toHaveURL(/\/column$/);
});
