import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { daysUntil, lotExpired, lotLevel, sortAlerts, stockLevel, type StockAlert } from '@/lib/inventory/alerts';

const staff = DEMO_MEMBERS[1]!;
const admin = DEMO_MEMBERS[2]!;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000);

beforeEach(() => resetMemoryStore());

describe('stock alert rules (30.3)', () => {
  it('[30.3][AC-1] stock below the safety stock is low, none left is out, 0 turns alerts off', () => {
    expect(stockLevel(2, 3)).toBe('low');
    expect(stockLevel(3, 3)).toBeNull();
    expect(stockLevel(0, 3)).toBe('out');
    expect(stockLevel(0, 0)).toBeNull();
  });

  it('[30.3][AC-1] lots within 30 days are listed, within 7 days urgent', () => {
    expect(lotLevel(31)).toBeNull();
    expect(lotLevel(30)).toBe('d30');
    expect(lotLevel(8)).toBe('d30');
    expect(lotLevel(7)).toBe('d7');
    expect(lotLevel(0)).toBe('d7');
  });

  it('[30.3][AC-2] a lot expires the day after its date, Taipei time', () => {
    // 2026-12-19 23:30 in Taipei is still 15:30 UTC.
    const now = new Date('2026-12-19T15:30:00Z');
    expect(daysUntil('2026-12-19', now)).toBe(0);
    expect(lotExpired('2026-12-19', now)).toBe(false);
    expect(lotLevel(daysUntil('2026-12-18', now))).toBe('expired');
    // 00:30 the next day in Taipei.
    expect(lotExpired('2026-12-19', new Date('2026-12-19T16:30:00Z'))).toBe(true);
  });

  it('[30.3][AC-1] the most urgent alerts come first', () => {
    const a = (level: StockAlert['level'], daysLeft: number | null, qty: number, productName: string) => ({ level, daysLeft, qty, productName });
    const sorted = sortAlerts([a('d30', 20, 5, '甲'), a('low', null, 2, '乙'), a('d7', 3, 4, '丙'), a('out', null, 0, '丁'), a('expired', -1, 6, '戊')]);
    expect(sorted.map((x) => x.level)).toEqual(['out', 'expired', 'd7', 'low', 'd30']);
  });
});

describe('demo data driver mirrors the alert functions', () => {
  it('[30.3][AC-1] lists products below their safety stock with what is left', async () => {
    const before = await memoryRepo.listStockAlerts();
    expect(before.find((x) => x.productName === '東坡肉')).toMatchObject({ kind: 'low_stock', level: 'low', qty: 1, safetyStock: 3, lotNo: null });
    expect(await memoryRepo.setSafetyStock('ec-sp-003', 35, admin.id)).toEqual({ ok: true });
    const after = await memoryRepo.listStockAlerts();
    expect(after.find((x) => x.safetyStock === 35)).toMatchObject({ level: 'low', qty: 30 });
  });

  it('[30.3][AC-1] lists lots near expiry with lot, units and date', async () => {
    const now = inDays(100);
    const hxm = (await memoryRepo.listStockAlerts(now)).find((x) => x.lotNo === 'HXM-S01');
    expect(hxm).toMatchObject({ kind: 'expiring', level: 'd30', qty: 3 });
    expect(hxm?.daysLeft).toBe(daysUntil(hxm!.expiresOn!, now));
    expect(Math.abs(hxm!.daysLeft! - 20)).toBeLessThanOrEqual(1);
  });

  it('[30.3][AC-2] an expired lot is flagged for disposal', async () => {
    const alerts = await memoryRepo.listStockAlerts(inDays(123));
    const hxm = alerts.find((x) => x.lotNo === 'HXM-S01');
    expect(hxm).toMatchObject({ kind: 'expired', level: 'expired' });
    expect(hxm!.daysLeft!).toBeLessThan(0);
    // The store lot no longer counts, so the product is out at the store.
    expect(alerts.find((x) => x.kind === 'low_stock' && x.productId === '11111111-0000-4000-8000-000000000002')).toMatchObject({ level: 'out', qty: 0 });
  });

  it('[30.3][AC-3] a rerun of the daily job notifies nothing again', async () => {
    const first = await memoryRepo.raiseStockAlerts();
    expect(first).toBeGreaterThan(0);
    expect(await memoryRepo.raiseStockAlerts()).toBe(0);
    expect((await memoryRepo.listStockAlertLog()).length).toBe(first);
  });

  it('[30.3][AC-3] with safety stock off no stock alerts are raised', async () => {
    for (const p of await memoryRepo.listSafetyStock()) await memoryRepo.setSafetyStock(p.slug, 0, admin.id);
    const alerts = await memoryRepo.listStockAlerts();
    expect(alerts.filter((x) => x.kind === 'low_stock')).toEqual([]);
    // Only lots near expiry are left, and each is logged once.
    expect(await memoryRepo.raiseStockAlerts()).toBe(alerts.length);
    expect(await memoryRepo.raiseStockAlerts()).toBe(0);
  });

  it('[30.3][AC-1] only admins change the safety stock, within 0 to 9999', async () => {
    await expect(memoryRepo.setSafetyStock('ec-sp-003', 5, staff.id)).rejects.toThrow('forbidden');
    expect(await memoryRepo.setSafetyStock('ec-sp-003', -1, admin.id)).toMatchObject({ ok: false });
    expect(await memoryRepo.setSafetyStock('nope', 5, admin.id)).toEqual({ ok: false, message: '找不到這個商品' });
  });
});
