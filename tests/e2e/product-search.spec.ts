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
  // The form also sends the empty advanced fields; the page tidies the URL.
  await expect(page).toHaveURL(/\/products\?q=%E9%9B%9E%E6%B9%AF$/);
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

const prices = async (page: import('@playwright/test').Page) =>
  (await cards(page).getByText(/^NT\$[\d,]+$/).allTextContents()).map((t) => Number(t.replace(/[^\d]/g, '')));

test('[補充][US-08.3][AC-1] [AC-2] [AC-4] advanced search: wider scope, price range and vegetarian combine, chips remove one condition', async ({ page }) => {
  await page.goto('/products');
  const all = await cards(page).count();

  // AC-1: 「干貝」 is only in one dish name, but another dish lists it as an ingredient.
  await page.getByRole('searchbox', { name: '菜名' }).fill('干貝');
  await page.getByRole('button', { name: '搜尋', exact: true }).click();
  await expect(page).toHaveURL(/\/products\?q=%E5%B9%B2%E8%B2%9D$/);
  const byName = await cards(page).count();
  await page.getByText('進階搜尋與篩選').click();
  await page.getByLabel(/菜名、介紹與食材都搜/).check();
  await page.getByRole('button', { name: '套用條件' }).click();
  await expect(page).toHaveURL(/\/products\?q=%E5%B9%B2%E8%B2%9D&scope=all$/);
  expect(await cards(page).count()).toBeGreaterThan(byName);

  // AC-2: price range and vegetarian, on top of no search text.
  await page.goto('/products');
  await page.getByText('進階搜尋與篩選').click();
  await page.getByLabel('最高價格').fill('600');
  await page.getByLabel(/只看素食/).check();
  await page.getByRole('button', { name: '套用條件' }).click();
  await expect(page).toHaveURL(/\/products\?max=600&veg=1$/);
  expect(await cards(page).count()).toBeGreaterThan(0);
  expect(await cards(page).count()).toBeLessThan(all);
  for (const p of await prices(page)) expect(p).toBeLessThanOrEqual(600);
  await expect(page.getByText('進階搜尋與篩選（2）')).toBeVisible();

  // AC-4: each condition shows as a chip; removing one keeps the other, and a reload keeps both.
  const chips = page.getByRole('list', { name: '目前的篩選條件' });
  await page.reload();
  await expect(chips.getByRole('link')).toHaveCount(2);
  await chips.getByRole('link', { name: '取消「NT$600 以下」' }).click();
  await expect(page).toHaveURL(/\/products\?veg=1$/);
  await expect(chips.getByRole('link')).toHaveCount(1);
  await page.getByRole('link', { name: '清除篩選' }).first().click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(cards(page)).toHaveCount(all);
});

test('[補充][US-08.3][AC-2] [AC-3] no match explains, sort orders by price and keeps the category', async ({ page }) => {
  await page.goto('/products?min=99999');
  await expect(page.getByText('沒有符合條件的商品')).toBeVisible();
  await expect(page.getByText('放寬一些篩選條件試試。')).toBeVisible();

  await page.goto('/products');
  const sort = page.getByRole('navigation', { name: '排序' });
  await sort.getByRole('link', { name: '價格低到高' }).click();
  await expect(page).toHaveURL(/\/products\?sort=price_asc$/);
  const up = await prices(page);
  expect(up).toEqual([...up].sort((a, b) => a - b));
  await sort.getByRole('link', { name: '價格高到低' }).click();
  await expect(page).toHaveURL(/\/products\?sort=price_desc$/);
  const down = await prices(page);
  expect(down).toEqual([...down].sort((a, b) => b - a));

  // The category keeps the sort, and the sort keeps the category.
  await page.getByRole('navigation', { name: '商品分類' }).getByRole('link', { name: /^湯品/ }).click();
  await expect(page).toHaveURL(/cat=%E6%B9%AF%E5%93%81&sort=price_desc/);
  await expect(sort.getByRole('link', { name: '價格高到低' })).toHaveAttribute('aria-current', 'page');
});
