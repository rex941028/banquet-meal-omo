import { expect, test } from '@playwright/test';

const cards = (page: import('@playwright/test').Page) => page.locator('article');

test('[補充][US-08.1][AC-1] searching part of a dish name with Enter shows only matching dishes', async ({ page }) => {
  await page.goto('/products');
  const box = page.getByRole('searchbox', { name: '菜名' });
  await box.fill('  佛跳 ');
  await box.press('Enter');
  // US-08.1 AC-2: the spaces around the text are dropped.
  await expect(page).toHaveURL(/\/products\?q=%E4%BD%9B%E8%B7%B3$/);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole('link', { name: '佛光普照・頂級佛跳牆', exact: true })).toBeVisible();
  await expect(page.getByText('名稱有「佛跳」的商品共 1 項')).toBeVisible();
});

test('[補充][US-08.1][AC-3] no match says so and offers to clear the search', async ({ page }) => {
  await page.goto('/products?q=%E7%89%9B%E6%8E%92');
  await expect(page.getByText('找不到符合「牛排」的商品')).toBeVisible();
  await page.getByRole('link', { name: '清除搜尋' }).last().click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole('searchbox', { name: '菜名' })).toHaveValue('');
  expect(await cards(page).count()).toBeGreaterThan(5);
});

test('[補充][US-08.2][AC-1] [AC-2] [AC-3] switching category keeps the search, empty categories explain, the URL keeps both', async ({ page }) => {
  await page.goto('/products');
  await page.getByRole('searchbox', { name: '菜名' }).fill('雞湯');
  await page.getByRole('button', { name: '搜尋', exact: true }).click();
  await expect(page).toHaveURL(/q=/);
  const across = await cards(page).count();
  expect(across).toBeGreaterThan(2);

  // AC-1: the category narrows the search and the search text stays.
  const nav = page.getByRole('navigation', { name: '商品分類' });
  await nav.getByRole('link', { name: /^湯品/ }).click();
  await expect(page).toHaveURL(/q=%E9%9B%9E%E6%B9%AF&cat=%E6%B9%AF%E5%93%81/);
  await expect(page.getByRole('searchbox', { name: '菜名' })).toHaveValue('雞湯');
  await expect(cards(page)).toHaveCount(2);

  // AC-3: a reload shows the same list.
  await page.reload();
  await expect(page.getByRole('searchbox', { name: '菜名' })).toHaveValue('雞湯');
  await expect(cards(page)).toHaveCount(2);

  // AC-2: a category with no match explains and offers a way back.
  await nav.getByRole('link', { name: /^主食/ }).click();
  await expect(page.getByText('「主食」分類沒有符合「雞湯」的商品')).toBeVisible();
  await page.getByRole('link', { name: '看全部分類' }).click();
  await expect(cards(page)).toHaveCount(across);

  // AC-3: clearing the search returns to the plain list of the chosen category.
  await nav.getByRole('link', { name: /^湯品/ }).click();
  await page.getByRole('link', { name: '清除搜尋' }).click();
  await expect(page).toHaveURL(/\/products\?cat=%E6%B9%AF%E5%93%81$/);
  await expect(page.getByRole('searchbox', { name: '菜名' })).toHaveValue('');
});
