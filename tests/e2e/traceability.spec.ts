import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, signIn } from './helpers';

// Spec 12.10 / 31.3: an admin uploads a lot's certificate, then the package QR page shows it.
test('[12.10][AC-1] an uploaded and published lot record is shown on the package QR page', async ({ page }) => {
  await page.goto('/login?next=/admin/trace');
  await signIn(page, ADMIN_PHONE);
  await page.goto('/admin/trace');
  await page.getByLabel('商品').selectOption({ label: '紅蟳米糕' });
  await page.getByLabel(/批號/).fill('HXM-A01');
  await page.getByLabel('產地').fill('屏東東港');
  await page.getByLabel('供應商').fill('東港海產行');
  await page.getByLabel('驗收日期').fill('2026-12-01');
  await page.getByLabel(/過敏原/).fill('甲殼類、大豆');
  await page.getByLabel(/檢驗證明/).setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') });
  await page.getByLabel(/發布/).check();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('已儲存。')).toBeVisible();

  await page.goto('/trace/hong-xun-mi-gao/HXM-A01');
  await expect(page.getByRole('heading', { name: '產銷履歷' })).toBeVisible();
  await expect(page.getByText('東港海產行')).toBeVisible();
  await expect(page.getByText('甲殼類、大豆')).toBeVisible();
  const res = await page.request.get(await page.getByRole('link', { name: /查看檢驗證明/ }).getAttribute('href').then((h) => h!));
  expect(res.headers()['content-type']).toBe('application/pdf');

  await page.goto('/trace/hong-xun-mi-gao/HXM-S01');
  await expect(page.getByText('查無這個批號的產銷履歷')).toBeVisible();
});
