import { expect, test } from '@playwright/test';
import { ADMIN_PHONE, confirmTransferAsAdmin, readPickupCode, signIn, signInTo, switchAccount } from './helpers';

// US-12.1: a member preorders for a pickup date at the early price.
test('[補充][US-12.1][AC-1] the menu marks preorders, and a preorder records the pickup date at the early price', async ({ page }) => {
  await page.goto('/products/ec-hotpot-001');
  const card = page.getByLabel('預購', { exact: true });
  await expect(card).toContainText('2027 春節年菜預購');
  await expect(card).toContainText(/還有 \d+ 天 \d+ 小時截止・預購剩 \d+ 份/);
  await card.getByRole('link', { name: '選取貨日預購' }).click();

  await expect(page.getByRole('heading', { name: '2027 春節年菜預購' })).toBeVisible();
  await signIn(page, '0912345678');
  await expect(page.getByText('已驗證')).toBeVisible();
  const items = page.getByLabel('預購商品');
  await expect(items).toContainText('早鳥價 NT$1,080（原價 NT$1,180）');
  await page.locator('select[name="qty_ec-hotpot-001"]').selectOption('1');
  const date = page.getByLabel('到門市取貨的日期');
  await date.selectOption({ index: 1 });
  const pickupOn = await date.inputValue();
  await page.getByRole('checkbox', { name: /我已閱讀並同意/ }).check();
  await page.getByRole('button', { name: '確認預購並取得轉帳資訊' }).click();
  await expect(page.getByRole('heading', { name: '訂單已建立，請轉帳' })).toBeVisible();
  await expect(page.getByText('NT$1,080').first()).toBeVisible();

  const id = new URL(page.url()).searchParams.get('order')!;
  await page.goto(`/account/orders/${id}`);
  const box = page.getByLabel('預購取貨日');
  await expect(box).toContainText('2027 春節年菜預購');
  await expect(box).toContainText(pickupOn.replaceAll('-', '/'));
});

test('[補充][US-12.1][AC-1] an admin cannot save an early price above the normal price', async ({ page }) => {
  const day = (days: number) => new Date(Date.now() + 8 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
  await signInTo(page, ADMIN_PHONE, '/admin/preorders');
  await page.getByLabel('檔期名稱').fill('早鳥價填錯的檔期');
  await page.getByLabel('開放日').fill(day(1));
  await page.getByLabel('截止日（當天 23:59）').fill(day(10));
  await page.getByLabel('早鳥價到（可空白）').fill(day(5));
  await page.getByLabel('可取貨日起').fill(day(12));
  await page.getByLabel('可取貨日迄').fill(day(14));
  await page.locator('#slug0').selectOption('ec-hotpot-002');
  await page.locator('#early0').fill('1200');
  await page.getByRole('button', { name: '新增檔期' }).click();
  await expect(page.getByText(/早鳥價要低於原價：.+的原價是 NT\$680/)).toBeVisible();
  await expect(page.getByText('早鳥價填錯的檔期')).toHaveCount(0);
});

// The seed store lot holds 5, fewer once earlier tests have ordered some. A preorder of 7 waits until
// the delivery of 7 is registered, and pickup brings the lot back to what it held before.
test('[補充][US-12.1][AC-2] [US-13.2][AC-1] a preorder is handed over once its goods are on record, and a recall lookup finds it', async ({ page }, info) => {
  const buyer = `091155508${2 + info.retry}`; // a retry starts with an empty wallet
  await signInTo(page, ADMIN_PHONE, '/admin/inventory');
  const lot = page.getByRole('row').filter({ hasText: 'EC-HOTPOT-001-S01' });
  const before = Number(await lot.locator('strong').textContent());

  await switchAccount(page, buyer, '/preorder/55555555-0000-4000-8000-000000000001');
  await page.locator('select[name="qty_ec-hotpot-001"]').selectOption('7');
  await page.getByLabel('到門市取貨的日期').selectOption({ index: 1 });
  await page.getByRole('checkbox', { name: /我已閱讀並同意/ }).check();
  await page.getByRole('button', { name: '確認預購並取得轉帳資訊' }).click();
  await expect(page.getByRole('heading', { name: '訂單已建立，請轉帳' })).toBeVisible();
  const id = new URL(page.url()).searchParams.get('order')!;
  const number = (await page.locator('dd.font-mono').textContent())!.trim();
  await confirmTransferAsAdmin(page, number);
  await switchAccount(page, buyer, `/account/orders/${id}`);
  const code = await readPickupCode(page);

  const scan = async () => {
    await switchAccount(page, '0922000111', '/store');
    await page.getByLabel(/掃描取貨 QR/).fill(code);
    await page.getByRole('button', { name: '查詢' }).click();
  };
  await scan();
  await expect(page.getByRole('alert').filter({ hasText: '庫存還沒登記' })).toContainText(/圍爐守歲・御膳漢方薑母鴨 [1-7] 份/);
  await expect(page.getByRole('button', { name: '已交給顧客，完成核銷' })).toHaveCount(0);

  await switchAccount(page, ADMIN_PHONE, '/admin/inventory');
  await lot.getByText('調整', { exact: true }).click();
  await lot.getByLabel('增減數量').fill('7');
  await lot.getByLabel('原因（必填）').selectOption('新批次入庫');
  await lot.getByRole('button', { name: '儲存' }).click();
  await expect(lot.locator('strong')).toHaveText(String(before + 7));

  await scan();
  await page.getByRole('button', { name: '已交給顧客，完成核銷' }).click();
  await expect(page.getByText('核銷完成')).toBeVisible();

  await switchAccount(page, ADMIN_PHONE, '/admin/inventory');
  await expect(lot.locator('strong')).toHaveText(String(before));
  await page.goto('/admin/recalls');
  await page.getByLabel('批號').fill('EC-HOTPOT-001-S01');
  await page.getByRole('button', { name: '查詢' }).click();
  await expect(page.getByRole('list', { name: '已取貨訂單' }).getByRole('listitem').filter({ hasText: number })).toContainText('7 份');
});

test('[補充][US-12.1][AC-2] a closed campaign cannot be ordered', async ({ page }) => {
  await page.goto('/preorder');
  await expect(page.getByRole('listitem').filter({ hasText: '2026 中秋禮盒預購（已截止）' }).getByText('已截止', { exact: true })).toBeVisible();
  await page.goto('/preorder/55555555-0000-4000-8000-000000000002');
  await expect(page.getByText('這個檔期已截止，不能再預購。')).toBeVisible();
  await expect(page.getByRole('button', { name: '已截止' })).toBeDisabled();
});
