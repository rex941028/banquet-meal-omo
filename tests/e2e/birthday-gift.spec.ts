import { expect, test } from '@playwright/test';
import { signInTo } from './helpers';

const thisMonth = () => new Date(Date.now() + 8 * 60 * 60_000).getUTCMonth() + 1; // Taipei

test('[補充][US-04.5][AC-3] a member who enters a birthday in its month gets the gift at once, may change it once, then not again', async ({ page }) => {
  await signInTo(page, '0911666201', '/account');
  const card = page.getByRole('region', { name: '生日禮' });
  await card.getByLabel('月').selectOption(String(thisMonth()));
  await card.getByLabel('日').selectOption('1');
  await card.getByRole('button', { name: '儲存生日' }).click();
  await expect(card.getByText(/生日快樂！今年的生日禮 100 點已經送到你的帳戶/)).toBeVisible();
  await expect(card.getByText(`${thisMonth()} 月 1 日`)).toBeVisible();
  await expect(page.getByRole('region', { name: '會員資訊' })).toContainText('100');

  // The one change gives no second gift this year.
  await card.getByLabel('月').selectOption(String((thisMonth() % 12) + 1));
  await card.getByRole('button', { name: '修改生日（剩 1 次）' }).click();
  await expect(card.getByText('已儲存生日。')).toBeVisible();
  await expect(card.getByText('生日修改次數已用完，如需更正請洽門市。')).toBeVisible();
  await expect(card.getByRole('button', { name: /修改生日/ })).toHaveCount(0);

  await page.goto('/account/points');
  await expect(page.getByText(/年生日禮/)).toHaveCount(1);
  await page.goto('/account/notifications');
  await expect(page.getByRole('link', { name: /生日快樂！生日禮點數已經送到你的帳戶/ })).toHaveCount(1);
});
