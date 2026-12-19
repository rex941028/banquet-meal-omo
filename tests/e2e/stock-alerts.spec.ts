import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, signIn } from './helpers';

// Spec 30.3: the back office lists low stock and expiring lots, and admins set each product's safety stock.
test('[30.3][AC-1] low stock and expiring lots are listed, and a higher safety stock adds an alert', async ({ page }) => {
  await page.goto('/login?next=/admin/alerts');
  await signIn(page, ADMIN_PHONE);
  await expect(page).toHaveURL(/\/admin/);
  await page.goto('/admin/alerts');
  await expect(page.getByRole('heading', { name: '庫存與效期警示' })).toBeVisible();
  const alerts = page.getByRole('list', { name: '警示' });
  // 東坡肉 has 1 portion at the store, below the default safety stock of 3.
  await expect(alerts.getByRole('listitem').filter({ hasText: '東坡肉' })).toContainText('門市可售 1 份・安全庫存 3');
  // Lots expiring within 30 days show their lot number, units left and date.
  await expect(alerts.getByRole('listitem').filter({ hasText: '30 天內到期' }).first()).toContainText(/S01.*剩 \d+ 份・到期/);

  const row = page.locator('form').filter({ has: page.locator('input[name="slug"][value="ec-sp-003"]') });
  await row.getByRole('spinbutton').fill('999');
  await row.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('已更新安全庫存。')).toBeVisible();
  await expect(alerts.getByRole('listitem').filter({ hasText: '安全庫存 999' })).toBeVisible();

  // Put it back so other tests see the seed state.
  await row.getByRole('spinbutton').fill('3');
  await row.getByRole('button', { name: '儲存' }).click();
  await expect(alerts.getByRole('listitem').filter({ hasText: '安全庫存 999' })).toHaveCount(0);
});

test('[30.3][AC-1] store staff cannot open the alert page', async ({ page }) => {
  await page.goto('/login?next=/admin/alerts');
  await signIn(page, '0922000111');
  await page.goto('/admin/alerts');
  await expect(page.getByRole('heading', { name: '庫存與效期警示' })).toHaveCount(0);
});
