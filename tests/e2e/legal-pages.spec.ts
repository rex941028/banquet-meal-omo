import { expect, test } from '@playwright/test';
import { placeTransferOrder, signIn } from './helpers';

test('[US-11.1][AC-1] each policy page shows its full text, last-updated date and links to the other two', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: '隱私權政策', level: 1 })).toBeVisible();
  await expect(page.getByText(/最後更新：2026 年 12 月 19 日/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '二、蒐集目的' })).toBeVisible();
  await expect(page.getByText('待會館與法務確認').first()).toBeVisible();

  const footer = page.getByRole('contentinfo');
  await footer.getByRole('link', { name: '服務條款' }).click();
  await expect(page.getByRole('heading', { name: '服務條款', level: 1 })).toBeVisible();
  await footer.getByRole('link', { name: '退換貨政策' }).click();
  await expect(page.getByRole('heading', { name: '退換貨政策', level: 1 })).toBeVisible();
  await expect(page.getByText(/不適用 7 天解除權/)).toBeVisible();
});

test('[US-11.1][AC-1] the login page says why the phone number is collected', async ({ page }) => {
  await page.goto('/login');
  const notice = page.getByTestId('privacy-notice');
  await expect(notice).toContainText('手機號碼只用來驗證身分');
  await notice.getByRole('link', { name: '隱私權政策' }).click();
  await expect(page.getByRole('heading', { name: '隱私權政策', level: 1 })).toBeVisible();
});

test('[US-11.1][AC-2] checkout refuses to place the order until the terms are agreed to', async ({ page }) => {
  await page.goto('/products/ec-sp-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText('已加入購物車（1 份）', { exact: true })).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911555111');
  await page.getByRole('button', { name: '確認訂單並取得轉帳資訊' }).click();
  await expect(page.getByText('請先勾選同意服務條款與退換貨政策，才能建立訂單')).toBeVisible();
  await expect(page).toHaveURL(/\/checkout$/);
  await page.goto('/account');
  await expect(page.getByText('還沒有訂單')).toBeVisible();
});

test('[US-11.1][AC-3] the order keeps the terms version agreed to at checkout', async ({ page }) => {
  await page.goto('/products/ec-sp-002');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText('已加入購物車（1 份）', { exact: true })).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911555222');
  const order = await placeTransferOrder(page);
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByTestId('terms-consent')).toContainText('版本 2026-12-19');
});

test('[US-11.2][AC-1] every storefront page footer shows the operator and how to reach them', async ({ page }) => {
  for (const path of ['/', '/products', '/faq']) {
    await page.goto(path);
    const info = page.getByRole('contentinfo').getByTestId('operator-info');
    for (const label of ['公司名稱', '統一編號', '客服電話', '服務時間', '門市地址', 'LINE 客服']) await expect(info.getByText(label, { exact: true })).toBeVisible();
    await expect(info.getByRole('link', { name: '@609gshdb' })).toHaveAttribute('href', 'https://line.me/R/ti/p/@609gshdb');
  }
  await page.goto('/guide');
  await expect(page.getByRole('heading', { name: '營業人資訊' })).toBeVisible();
});

test('[US-11.2][AC-2] details not provided yet read 「待確認」', async ({ page }) => {
  await page.goto('/');
  const info = page.getByRole('contentinfo').getByTestId('operator-info');
  await expect(info.getByText('待確認')).toHaveCount(3);
});

test('[US-11.2][AC-3] at 375px the footer is not covered by the bottom tab bar', async ({ page }) => {
  await page.goto('/products');
  await page.waitForLoadState('networkidle');
  const line = page.getByRole('contentinfo').getByRole('link', { name: '@609gshdb' });
  // The product grid can still grow after load, so scroll again until the footer link is on screen.
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(line).toBeInViewport({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  const tabBar = page.getByRole('navigation', { name: '主要導覽' });
  const lineBox = (await line.boundingBox())!;
  const policyBox = (await page.getByRole('contentinfo').getByRole('link', { name: '退換貨政策' }).boundingBox())!;
  if (await tabBar.isVisible()) {
    const barBox = (await tabBar.boundingBox())!;
    expect(lineBox.y + lineBox.height).toBeLessThanOrEqual(barBox.y);
    expect(policyBox.y + policyBox.height).toBeLessThanOrEqual(barBox.y);
  }
  // The floating 「問小約」 button must not sit on top of the last footer links either.
  const chat = page.getByRole('button', { name: '開啟小約客服' });
  if (await chat.isVisible()) {
    const chatBox = (await chat.boundingBox())!;
    const overlaps = (a: typeof chatBox, b: typeof chatBox) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    for (const name of ['隱私權政策', '服務條款', '退換貨政策']) {
      const box = (await page.getByRole('contentinfo').getByRole('link', { name }).boundingBox())!;
      expect(overlaps(box, chatBox), name).toBe(false);
    }
    expect(overlaps(lineBox, chatBox)).toBe(false);
  }
});

test('[US-11.2][AC-3] on a product page the 「問小約」 button drops back down and does not cover the footer', async ({ page }) => {
  await page.goto('/products/ec-sp-001');
  // Wait for hydration so the footer observer is attached, then bring the footer's last row into view.
  await page.waitForLoadState('networkidle');
  const chat = page.getByRole('button', { name: '開啟小約客服' });
  await expect(chat).toBeVisible();
  const lastRow = page.getByRole('contentinfo').getByRole('link', { name: '退換貨政策' });
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(lastRow).toBeInViewport();
    await expect(chat.getByText('問小約')).toBeHidden({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  const chatBox = (await chat.boundingBox())!;
  for (const name of ['@609gshdb', '隱私權政策', '服務條款', '退換貨政策']) {
    const box = (await page.getByRole('contentinfo').getByRole('link', { name }).boundingBox())!;
    const overlap = box.x < chatBox.x + chatBox.width && chatBox.x < box.x + box.width && box.y < chatBox.y + chatBox.height && chatBox.y < box.y + box.height;
    expect(overlap, name).toBe(false);
  }
});

test('[US-11.2][AC-3] the 「問小約」 button shrinks to the avatar while scrolling down and comes back when scrolling up', async ({ page }) => {
  await page.goto('/products');
  await page.waitForLoadState('networkidle');
  const chat = page.getByRole('button', { name: '開啟小約客服' });
  await expect(chat.getByText('問小約')).toBeVisible();
  // Reading down the menu: only the avatar is left, so it covers less of the cards.
  await page.mouse.wheel(0, 600);
  await expect(chat.getByText('問小約')).toBeHidden();
  const small = (await chat.boundingBox())!;
  expect(small.width).toBeLessThanOrEqual(60);
  // Scrolling back up shows the label again.
  await page.mouse.wheel(0, -300);
  await expect(chat.getByText('問小約')).toBeVisible();
});
