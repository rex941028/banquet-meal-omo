import { expect, test, type Page } from '@playwright/test';
import { ADMIN_PHONE, signInTo } from './helpers';
import { TOUR_FLOWS } from '../../lib/tour/flows';

const card = (page: Page) => page.getByTestId('tour-card');

async function openFlow(page: Page, label: string) {
  await page.getByRole('button', { name: '導覽' }).click();
  await page.getByRole('dialog', { name: '選一條流程' }).getByRole('button', { name: new RegExp(`^${label}`) }).click();
}

test('[US-14.2][AC-1] every flow walks its steps with a progress count, lighting each step\'s element', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/analytics');
  for (const flow of TOUR_FLOWS) {
    await page.goto('/admin/analytics');
    await openFlow(page, flow.label);
    for (let n = 0; n < flow.steps.length; n += 1) {
      const step = flow.steps[n]!;
      await expect(page).toHaveURL(new RegExp(`${step.path.replace(/\//g, '\\/')}$`), { timeout: 15_000 });
      await expect(card(page)).toContainText(`${flow.label}・第 ${n + 1} / ${flow.steps.length} 步`);
      await expect(card(page).getByRole('heading', { name: step.title })).toBeVisible();
      // Steps that need data to exist (an empty cart, no transfer waiting) may fall back to the centred box.
      if (!['cart-checkout', 'checkout-submit', 'confirm-transfer'].some((t) => step.target.includes(t))) {
        await expect(card(page).getByText(/目前不在畫面上/), `${flow.id} ${step.target}`).toHaveCount(0);
      }
      await card(page).getByRole('button', { name: n === flow.steps.length - 1 ? '完成' : '下一步' }).click();
    }
    await expect(card(page)).toHaveCount(0);
  }
});

test('[US-14.2][AC-2] a step whose element is not on the page explains itself in the middle and can go on', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/analytics');
  await page.evaluate(() => window.localStorage.setItem('bmo-admin-tour', JSON.stringify({ flowId: 'order', step: 2, active: true })));
  await page.reload();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(card(page)).toContainText('這一步要指的地方目前不在畫面上');
  await card(page).getByRole('button', { name: '下一步' }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(card(page)).toContainText('第 4 / 4 步');
});

test('[US-14.2][AC-3] after 跳出 the tour can continue from the same step or start over', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/analytics');
  await openFlow(page, '庫存與效期警示');
  await card(page).getByRole('button', { name: '下一步' }).click();
  await expect(card(page)).toContainText('第 2 / 2 步');
  await card(page).getByRole('button', { name: '跳出' }).click();
  await expect(card(page)).toHaveCount(0);

  await page.goto('/admin/analytics');
  await page.getByRole('button', { name: '導覽' }).click();
  const pick = page.getByRole('dialog', { name: '選一條流程' });
  await expect(pick).toContainText('上次看到「庫存與效期警示」第 2 步。');
  await pick.getByRole('button', { name: '從第 2 步繼續' }).click();
  await expect(page).toHaveURL(/\/admin\/alerts$/);
  await expect(card(page)).toContainText('第 2 / 2 步');
  await card(page).getByRole('button', { name: '跳出' }).click();
  await page.getByRole('button', { name: '導覽' }).click();
  await page.getByRole('dialog', { name: '選一條流程' }).getByRole('button', { name: '重新開始' }).click();
  await expect(page).toHaveURL(/\/admin\/inventory$/);
  await expect(card(page)).toContainText('第 1 / 2 步');
});

test('[US-14.2][AC-4] at 375px the box stays on screen, does not cover 下一步, and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signInTo(page, ADMIN_PHONE, '/admin/analytics');
  await openFlow(page, '商品上架與食品標示');
  for (let n = 0; n < 2; n += 1) {
    const box = (await card(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(667);
    const next = card(page).getByRole('button', { name: n === 1 ? '完成' : '下一步' });
    await expect(next).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await next.click();
  }
});
