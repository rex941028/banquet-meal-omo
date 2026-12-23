import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { BIRTHDAY_GIFT_POINTS, taipeiYearMonth, validBirthday } from '@/lib/members/birthday';
import { NOTIFICATION_TEXT, notificationPath } from '@/lib/notifications/delivery';

const at = (iso: string) => new Date(iso);
const gifts = async (memberId: string) => (await memoryRepo.listPointEntries(memberId)).filter((e) => e.kind === 'birthday');
const notes = async (memberId: string) => (await memoryRepo.listNotifications(memberId)).filter((n) => n.kind === 'birthday_gift');

beforeEach(() => {
  resetMemoryStore();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at('2027-02-10T04:00:00Z')); // 10 Feb, Taipei
});
afterEach(() => vi.useRealTimers());

describe('[補充][US-04.5] birthday gifts', () => {
  it('[補充][US-04.5][AC-1] on the 1st of the birthday month the job gives the gift once, with a notice', async () => {
    const m = demoUpsertMember('0955300001');
    expect(await memoryRepo.setBirthday(m.id, 3, 14)).toEqual({ ok: true, gifted: false });
    expect(await memoryRepo.grantBirthdayGifts(at('2027-02-28T15:00:00Z'))).toBe(0); // still February in Taipei

    expect(await memoryRepo.grantBirthdayGifts(at('2027-02-28T16:05:00Z'))).toBe(1); // 1 March 00:05 Taipei
    const [gift] = await gifts(m.id);
    expect(gift).toMatchObject({ delta: BIRTHDAY_GIFT_POINTS, reason: '2027 年生日禮', orderId: null });
    const [note] = await notes(m.id);
    expect(note).toBeDefined();
    expect(notificationPath(note!)).toBe('/account/points');
    expect(NOTIFICATION_TEXT.birthday_gift).toContain('生日');
    expect((await memoryRepo.getMember(m.id))!.points).toBe(BIRTHDAY_GIFT_POINTS);
  });

  it('[補充][US-04.5][AC-2] re-runs and later days of the month give nothing more; next year gives one more', async () => {
    const m = demoUpsertMember('0955300002');
    await memoryRepo.setBirthday(m.id, 3, 14);
    expect(await memoryRepo.grantBirthdayGifts(at('2027-03-01T01:00:00Z'))).toBe(1);
    expect(await memoryRepo.grantBirthdayGifts(at('2027-03-01T01:00:00Z'))).toBe(0);
    expect(await memoryRepo.grantBirthdayGifts(at('2027-03-20T01:00:00Z'))).toBe(0);
    expect(await gifts(m.id)).toHaveLength(1);
    expect(await notes(m.id)).toHaveLength(1);
    expect(await memoryRepo.grantBirthdayGifts(at('2028-03-01T01:00:00Z'))).toBe(1);
    expect((await gifts(m.id)).map((g) => g.reason).sort()).toEqual(['2027 年生日禮', '2028 年生日禮']);
  });

  it('[補充][US-04.5][AC-3] entering a birthday in its month gives the gift at once; one change, then refused', async () => {
    const m = demoUpsertMember('0955300003');
    expect(await memoryRepo.setBirthday(m.id, 2, 30)).toMatchObject({ ok: false, code: 'INVALID' });
    expect(validBirthday(2, 29)).toBe(true);
    expect(taipeiYearMonth(new Date())).toEqual({ year: 2027, month: 2 });

    expect(await memoryRepo.setBirthday(m.id, 2, 20)).toEqual({ ok: true, gifted: true });
    expect(await memoryRepo.getBirthday(m.id)).toEqual({ month: 2, day: 20, changesLeft: 1, giftedThisYear: true });

    // Changing to a later month in the same year never gives a second gift that year.
    expect(await memoryRepo.setBirthday(m.id, 3, 1)).toEqual({ ok: true, gifted: false });
    expect(await memoryRepo.grantBirthdayGifts(at('2027-03-01T01:00:00Z'))).toBe(0);
    expect(await gifts(m.id)).toHaveLength(1);

    expect(await memoryRepo.setBirthday(m.id, 4, 1)).toMatchObject({ ok: false, code: 'LOCKED' });
    expect(await memoryRepo.getBirthday(m.id)).toMatchObject({ month: 3, day: 1, changesLeft: 0 });
    // Saving the same date again is not a change.
    expect(await memoryRepo.setBirthday(m.id, 3, 1)).toEqual({ ok: true, gifted: false });
  });
});
