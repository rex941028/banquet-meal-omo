import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, switchAccount } from './helpers';

test('[22.5][AC-1] 小約 opens from any storefront page and answers from the FAQ', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '開啟小約客服' }).click();
  const chat = page.getByRole('dialog', { name: '小約客服' });
  await expect(chat).toBeVisible();
  await chat.getByLabel('輸入問題').fill('可以宅配嗎');
  await chat.getByRole('button', { name: '送出' }).click();
  await expect(chat.getByText('不提供宅配')).toBeVisible();
  await chat.getByLabel('輸入問題').fill('我要找真人');
  await chat.getByRole('button', { name: '送出' }).click();
  // 喜宴好味 has no LINE account yet: the hand-off link opens the on-site mock screen, never line.me.
  const line = chat.getByRole('link', { name: 'LINE @喜宴好味（示意）' });
  await expect(line).toHaveAttribute('href', '/line-demo');
  await line.click();
  await expect(page).toHaveURL(/\/line-demo$/);
  await expect(page.getByRole('note')).toContainText('這是示意畫面');
});

test('[22.5][AC-2] the chat button stays out of the checkout flow', async ({ page }) => {
  await page.goto('/cart');
  await expect(page.getByRole('button', { name: '開啟小約客服' })).toHaveCount(0);
});

test('[22.5][AC-3] a dropped connection is explained and the next question still works', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '開啟小約客服' }).click();
  const chat = page.getByRole('dialog', { name: '小約客服' });
  await page.route('**/api/chat', (route) => route.abort());
  await chat.getByLabel('輸入問題').fill('可以宅配嗎');
  await chat.getByRole('button', { name: '送出' }).click();
  await expect(chat.getByText('網路好像斷了')).toBeVisible();
  await page.unroute('**/api/chat');
  await chat.getByLabel('輸入問題').fill('可以宅配嗎');
  await chat.getByRole('button', { name: '送出' }).click();
  await expect(chat.getByText('不提供宅配')).toBeVisible();
});

test('[22.5][AC-4] a blank question is not sent', async ({ page }) => {
  let sent = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/chat')) sent += 1;
  });
  await page.goto('/');
  await page.getByRole('button', { name: '開啟小約客服' }).click();
  const chat = page.getByRole('dialog', { name: '小約客服' });
  const before = await chat.getByRole('listitem').count();
  await chat.getByLabel('輸入問題').fill('   ');
  await chat.getByLabel('輸入問題').press('Enter');
  // A real question afterwards proves the blank one added neither a request nor a bubble.
  await chat.getByLabel('輸入問題').fill('可以宅配嗎');
  await chat.getByLabel('輸入問題').press('Enter');
  await expect(chat.getByText('不提供宅配')).toBeVisible();
  expect(sent).toBe(1);
  expect(await chat.getByRole('listitem').count()).toBe(before + 2);
});

test('[22.10][AC-4] guests and customers cannot open the support log', async ({ page }) => {
  await page.goto('/admin/chat');
  await expect(page).toHaveURL(/\/login\?next=/);
  await switchAccount(page, '0912345678', '/admin/chat');
  await expect(page).toHaveURL(/denied=1/);
  await expect(page.getByRole('heading', { name: 'AI 客服紀錄' })).toHaveCount(0);
});

test('[22.10][AC-3] staff see the handoff in the AI support log and close it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '開啟小約客服' }).click();
  const chat = page.getByRole('dialog', { name: '小約客服' });
  await chat.getByLabel('輸入問題').fill('收到的佛跳牆壞掉了，電話 0912345678');
  await chat.getByRole('button', { name: '送出' }).click();
  await expect(chat.getByText('很抱歉讓您遇到這個狀況')).toBeVisible();

  await switchAccount(page, ADMIN_PHONE, '/admin/chat');
  const item = page.getByRole('listitem').filter({ hasText: '佛跳牆壞掉了' });
  await expect(item).toContainText('[phone]');
  await expect(item).not.toContainText('0912345678');
  await item.getByRole('button', { name: '已處理' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '佛跳牆壞掉了' })).toHaveCount(0);
});
