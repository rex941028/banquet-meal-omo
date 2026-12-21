import { expect, test } from '@playwright/test';
import { placeTransferOrder, signIn } from './helpers';

// Spec 31.7: choose a pickup slot at checkout, then move it from the order page.
test('[31.7][AC-1] the chosen pickup slot is saved and can be moved to another slot with room', async ({ page }) => {
  await page.goto('/products/ec-sp-003');
  await page.getByRole('button', { name: /加入購物車/ }).click();
  await expect(page.getByText(/已加入購物車/)).toBeVisible();
  await page.goto('/checkout');
  await signIn(page, '0911222555');

  const picker = page.getByLabel('取貨時段');
  await expect(picker).toBeVisible();
  await expect(page.getByText(/自取免運費/)).toBeVisible();
  const options = picker.locator('option:not([disabled])');
  const second = await options.nth(1).getAttribute('value');
  const secondLabel = ((await options.nth(1).textContent()) ?? '').split('・')[0]!;
  await picker.selectOption(second!);

  const order = await placeTransferOrder(page);
  await page.goto(`/account/orders/${order.id}`);
  await expect(page.getByText(`${secondLabel}・[會館名稱] 一樓櫃檯`)).toBeVisible();

  await page.getByRole('button', { name: '改到這個時段' }).click();
  await expect(page.getByText('已改好取貨時段，取貨碼不變。')).toBeVisible();
  await expect(page.getByText(`${secondLabel}・[會館名稱] 一樓櫃檯`)).toHaveCount(0);
});
