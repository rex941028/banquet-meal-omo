import { beforeEach, describe, expect, it } from 'vitest';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { afterFailure, lineMessage } from '@/lib/notifications/delivery';
import { deliverDueNotifications, type Sender } from '@/lib/notifications/deliver';

const shopper = DEMO_MEMBERS[0]!;
const staff = DEMO_MEMBERS[1]!;
const MIN = 60_000;

/** A paid order creates a ready_for_pickup notification for 小美 (who has LINE linked in the demo data). */
async function paidOrder() {
  const placed = await memoryRepo.placeOrder({ memberId: shopper.id, lines: [{ slug: 'ec-sp-003', qty: 1 }], usePoints: false });
  if (!placed.ok) throw new Error(placed.message);
  await memoryRepo.confirmPayment({ orderId: placed.order.id, amount: placed.order.total, staffId: staff.id });
  return placed.order;
}

beforeEach(() => resetMemoryStore());

describe('LINE delivery rules (4.1)', () => {
  it('[4.1][AC-2] retries after 5, 30 and 120 minutes, then stops', () => {
    const now = new Date('2026-12-20T00:00:00.000Z');
    expect(afterFailure(1, now)).toEqual({ status: 'pending', nextAttemptAt: new Date(now.getTime() + 5 * MIN) });
    expect(afterFailure(2, now)).toEqual({ status: 'pending', nextAttemptAt: new Date(now.getTime() + 30 * MIN) });
    expect(afterFailure(3, now)).toEqual({ status: 'pending', nextAttemptAt: new Date(now.getTime() + 120 * MIN) });
    expect(afterFailure(4, now)).toEqual({ status: 'failed' });
  });

  it('[4.1][AC-1] the message names the order, the reason and links to the order page', () => {
    expect(lineMessage({ kind: 'pickup_reminder', orderId: 'o1', orderNumber: 'BM202612200001' }, 'https://shop.example')).toBe(
      '【喜宴好味】訂單 BM202612200001：取貨期限快到了，請在明天前到門市取貨\nhttps://shop.example/account/orders/o1',
    );
  });
});

describe('demo data driver mirrors the delivery functions', () => {
  it('[4.1][AC-1] a status change notifies the right member once and sends one LINE message', async () => {
    const order = await paidOrder();
    const sent: string[] = [];
    const send: Sender = async (to, text) => {
      sent.push(`${to}|${text}`);
      return { status: 'sent' };
    };
    expect(await deliverDueNotifications(memoryRepo, { send })).toMatchObject({ sent: 1 });
    expect(await deliverDueNotifications(memoryRepo, { send })).toMatchObject({ sent: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(`U-demo-xiaomei|【喜宴好味】訂單 ${order.number}：已確認入帳`);
    const notes = await memoryRepo.listNotifications(shopper.id);
    expect(notes.filter((n) => n.orderId === order.id)).toHaveLength(1);
    expect(await memoryRepo.listNotifications(staff.id)).toEqual([]);
  });

  it('[4.1][AC-2] a failed send keeps the reason, backs off, and staff can retry it', async () => {
    await paidOrder();
    const fail: Sender = async () => ({ status: 'failed', error: 'LINE 回應 500' });
    let now = new Date();
    for (const wait of [0, 6, 31, 121]) {
      now = new Date(now.getTime() + wait * MIN);
      await deliverDueNotifications(memoryRepo, { send: fail, now });
    }
    const [failed] = await memoryRepo.listNotificationDeliveries({ status: 'failed' });
    expect(failed).toMatchObject({ attempts: 4, lastError: 'LINE 回應 500' });
    expect(await deliverDueNotifications(memoryRepo, { send: fail, now: new Date(now.getTime() + 600 * MIN) })).toMatchObject({ failed: 0, retrying: 0 });

    await expect(memoryRepo.retryNotificationDelivery(failed!.id, shopper.id)).rejects.toThrow('forbidden');
    expect(await memoryRepo.retryNotificationDelivery(failed!.id, staff.id)).toEqual({ ok: true, already: false });
    expect(await deliverDueNotifications(memoryRepo, { send: async () => ({ status: 'sent' }) })).toMatchObject({ sent: 1 });
    expect(await memoryRepo.retryNotificationDelivery(failed!.id, staff.id)).toEqual({ ok: false, reason: 'ALREADY_SENT' });
  });

  it('[4.1][AC-2] without a LINE channel the send is skipped, not retried', async () => {
    await paidOrder();
    const skip: Sender = async () => ({ status: 'skipped', error: '尚未設定 LINE 官方帳號' });
    expect(await deliverDueNotifications(memoryRepo, { send: skip })).toMatchObject({ skipped: 1 });
    expect(await deliverDueNotifications(memoryRepo, { send: skip })).toMatchObject({ skipped: 0 });
  });
});
