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
  await expect(chat.getByRole('link', { name: 'LINE @609gshdb' })).toHaveAttribute('href', 'https://line.me/R/ti/p/@609gshdb');
});

test('[22.5][AC-2] the chat button stays out of the checkout flow', async ({ page }) => {
  await page.goto('/cart');
  await expect(page.getByRole('button', { name: '開啟小約客服' })).toHaveCount(0);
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
