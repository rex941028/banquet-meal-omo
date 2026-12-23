import { expect, test, type Locator, type Page } from '@playwright/test';
import { ADMIN_PHONE, signInTo } from './helpers';

const HOTPOT = { slug: 'ec-hotpot-002', lot: 'EC-HOTPOT-002-S01', name: '團圓暖鍋・經典火鍋湯底＋湯圓' };
// No other test orders this dish and it is in no preorder campaign, so emptying its lots really makes it 已售完.
const SOLD = { name: '早生貴子・干貝櫻花蝦迷你粽', lots: ['EC-RC-001-S01', 'EC-RC-001-W01'] };
const LONG = { slug: 'ec-set-001', name: '團圓三喜組合（花膠雞湯＋中封肉＋油飯）' };

const cards = (page: Page) => page.getByTestId('product-card');
const cardOf = (page: Page, name: string) => cards(page).filter({ has: page.getByRole('link', { name, exact: true }) });

/** Earlier tests may have sold some, so read what the lot holds now. */
async function lotQty(page: Page, lotNo: string): Promise<number> {
  await page.goto('/admin/inventory');
  return Number(await page.getByRole('row').filter({ hasText: lotNo }).locator('strong').first().innerText());
}

async function adjustLot(page: Page, lotNo: string, delta: number): Promise<boolean> {
  if (delta === 0) return true;
  await page.goto('/admin/inventory');
  const row = page.getByRole('row').filter({ hasText: lotNo });
  await row.getByText('調整', { exact: true }).click();
  await row.getByLabel('增減數量').fill(String(delta));
  await row.getByLabel('原因（必填）').selectOption('盤點差異');
  await row.getByRole('button', { name: '儲存' }).click();
  const done = row.getByText('已調整並留下紀錄');
  const reserved = row.getByText('調整後會少於已保留給訂單的數量');
  await expect(done.or(reserved)).toBeVisible();
  return done.isVisible();
}

/**
 * Empties what can be sold from a lot. Portions already held for earlier tests' orders cannot be
 * removed, so step down from the full amount until the shop accepts it; returns what was removed.
 */
async function emptyLot(page: Page, lotNo: string): Promise<number> {
  const qty = await lotQty(page, lotNo);
  for (let take = qty; take > Math.max(0, qty - 10); take -= 1) if (await adjustLot(page, lotNo, -take)) return take;
  throw new Error(`${lotNo}: could not empty the lot`);
}

/** Cards whose tops line up form a row; every card in a row must be as tall as the others. */
async function rowsHaveEqualHeights(list: Locator) {
  const boxes = await list.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ y: Math.round(r.top), h: Math.round(r.height) })));
  const rows = new Map<number, number[]>();
  for (const b of boxes) rows.set(b.y, [...(rows.get(b.y) ?? []), b.h]);
  expect(rows.size).toBeGreaterThan(1);
  for (const hs of rows.values()) expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
}

for (const [label, size] of [['phone', { width: 375, height: 812 }], ['desktop', { width: 1280, height: 900 }]] as const) {
  test(`[US-12.6][AC-1] menu cards (${label}): tagline over a bold name, equal heights, one badge at most, servings tag`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/products');
    await expect(cards(page).first()).toBeVisible();
    const card = cardOf(page, HOTPOT.name);
    await expect(card.getByTestId('card-tagline')).toHaveText('團圓暖鍋');
    await expect(card.getByTestId('card-name')).toHaveText('經典火鍋湯底＋湯圓');
    expect(await card.getByTestId('card-name').evaluate((e) => Number(getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(700);
    await expect(card.getByTestId('card-servings')).not.toBeEmpty();

    for (const c of await cards(page).all()) expect(await c.getByTestId('card-badge').count()).toBeLessThanOrEqual(1);
    await rowsHaveEqualHeights(cards(page));

    const add = card.getByRole('button', { name: `把 ${HOTPOT.name} 加入購物車` });
    // The word is hidden on phones (round + button), shown from the md breakpoint up.
    expect((await add.innerText()).trim()).toBe(label === 'desktop' ? '加入' : '');
  });
}

test('[US-12.6][AC-2] a name longer than two lines is cut with …, the full name stays in aria-label and on the product page', async ({ page }) => {
  await page.goto('/products');
  const name = cardOf(page, LONG.name).getByTestId('card-name');
  await expect(name).toBeVisible();
  const m = await name.evaluate((e) => ({ clamp: getComputedStyle(e).webkitLineClamp, cut: e.scrollHeight > e.clientHeight + 1, lines: Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight)) }));
  expect(m).toEqual({ clamp: '2', cut: true, lines: 2 });
  await cardOf(page, LONG.name).getByRole('link', { name: LONG.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/products/${LONG.slug}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(LONG.name);
});

test('[US-12.6][AC-3] a sold-out card shows 已售完 and a disabled button that says why', async ({ page }) => {
  await signInTo(page, ADMIN_PHONE, '/admin/inventory');
  const held: [string, number][] = [];
  try {
    for (const lot of SOLD.lots) held.push([lot, await emptyLot(page, lot)]);
    await page.goto('/products');
    const card = cardOf(page, SOLD.name);
    await expect(card.getByTestId('card-badge')).toHaveText('已售完');
    await expect(card.getByRole('button', { name: `${SOLD.name} 已售完，暫時不能加入購物車` })).toBeDisabled();
    await expect(card.getByRole('button', { name: `把 ${SOLD.name} 加入購物車` })).toHaveCount(0);
  } finally {
    for (const [lot, qty] of held) await adjustLot(page, lot, qty);
  }
});

test('[US-12.6][AC-4] every photo sits in the same fixed 4:3 frame, so a missing photo cannot shift the layout', async ({ page }) => {
  await page.goto('/products');
  const frames = page.getByTestId('card-photo');
  await expect(frames.first()).toBeVisible();
  const ratios = await frames.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.round((r.width / r.height) * 100) / 100; }));
  expect(new Set(ratios)).toEqual(new Set([1.33]));
});

test('[US-12.6][AC-4] a dish whose photo is missing gets the brand-colour block with its name, in the same frame', async ({ page }) => {
  await page.route('**/products/hong-xun-mi-gao.jpg', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/products');
  const card = cardOf(page, '紅蟳米糕');
  const block = card.getByTestId('photo-placeholder');
  await expect(block).toBeVisible();
  await expect(block).toContainText('紅蟳米糕');
  await expect(block).toHaveAttribute('role', 'img');
  expect(await block.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(164, 70, 43)');
  const frame = await card.getByTestId('card-photo').boundingBox();
  const other = await cardOf(page, '東坡肉').getByTestId('card-photo').boundingBox();
  expect(Math.round(frame!.height)).toBe(Math.round(other!.height));
});
