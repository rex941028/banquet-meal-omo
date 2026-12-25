import { expect, test } from '@playwright/test';

// PRs 127, 131, 133 and 134 only added pictures: each one must really load.
const PAGES: { path: string; min: number }[] = [
  { path: '/', min: 5 },
  { path: '/about', min: 3 },
  { path: '/column', min: 9 },
  { path: '/column/gifting', min: 1 },
  { path: '/preorder', min: 1 },
  { path: '/reviews', min: 1 },
  { path: '/login', min: 1 },
];

for (const { path, min } of PAGES) {
  test(`[6.1][AC-1] every picture on ${path} loads`, async ({ page }) => {
    await page.goto(path);
    // Pictures served by this site; some dish photos live on another host.
    const images = page.locator('main img[src^="/"]');
    await expect.poll(() => images.count()).toBeGreaterThanOrEqual(min);
    for (const image of await images.all()) {
      await image.scrollIntoViewIfNeeded();
      await expect(image, (await image.getAttribute('src')) ?? '').toHaveJSProperty('complete', true);
      expect(await image.evaluate((el: HTMLImageElement) => el.naturalWidth), (await image.getAttribute('src')) ?? '').toBeGreaterThan(0);
    }
  });
}
