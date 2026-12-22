import { expect, test } from '@playwright/test';

test('[31.1][AC-2] a dish with only a few left shows a highlighted stock badge', async ({ page }) => {
  await page.goto('/products/dong-po-rou');
  await expect(page.getByRole('heading', { level: 1, name: '東坡肉' })).toBeVisible();
  await expect(page.getByRole('main').getByText(/^只剩 \d+ 份$/)).toBeVisible();
});

test('[補充][US-12.4][AC-1] the product page suggests other dishes without repeating the one shown', async ({ page }) => {
  await page.goto('/products/ec-sp-004');
  const section = page.getByRole('region', { name: '你可能也喜歡' });
  await expect(section).toBeVisible();
  const links = section.getByRole('link');
  await expect(links).toHaveCount(4);
  for (const href of await links.evaluateAll((els) => els.map((e) => e.getAttribute('href')))) expect(href).not.toBe('/products/ec-sp-004');
  await links.first().click();
  await expect(page).toHaveURL(/\/products\/(?!ec-sp-004)/);
});
