import { beforeEach, describe, expect, it } from 'vitest';
import { demoUpsertMember, memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';
import { isLineFailure, LINE_FAILURE_TEXT, LINE_PENDING_SECONDS, lineAuthorizeUrl, lineFailureFor, readPendingLine, safeNext, signPendingLine } from '@/lib/auth/line-rules';

beforeEach(() => resetMemoryStore());

describe('[1.5] LINE Login', () => {
  it('[1.5][AC-1] a bound LINE user finds the same member as the phone login, and the authorize URL carries state and nonce', async () => {
    const xiaomei = DEMO_MEMBERS[0]!;
    expect(await memoryRepo.findMemberByLine('U-demo-xiaomei')).toMatchObject({ id: xiaomei.id, phone: xiaomei.phone });
    expect(demoUpsertMember(xiaomei.phone).id).toBe(xiaomei.id);
    expect(await memoryRepo.findMemberByLine('U-nobody')).toBeNull();

    const url = new URL(lineAuthorizeUrl({ channelId: '1650000000', redirectUri: 'https://shop.example/auth/line/callback', state: 's1', nonce: 'n1' }));
    expect(url.origin + url.pathname).toBe('https://access.line.me/oauth2/v2.1/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: '1650000000',
      redirect_uri: 'https://shop.example/auth/line/callback',
      state: 's1',
      scope: 'openid profile',
      nonce: 'n1',
    });
    expect(safeNext('/account/orders')).toBe('/account/orders');
    expect(safeNext('//evil.example')).toBe('/account');
    expect(safeNext('https://evil.example')).toBe('/account');
  });

  it.each(['/\t/evil.example', '/\n/evil.example', '/\r/evil.example', '/\t\\evil.example', '/\\evil.example', '///evil.example', '/.//evil.example', '/x/..//evil.example', '//', ''])(
    '[1.5][AC-1] signing in never leads to another site: %j',
    (next) => {
      expect(safeNext(next)).toBe('/account');
    },
  );

  it('[1.5][AC-1] signing in keeps the query and hash of the page the customer came from', () => {
    expect(safeNext('/products?q=%E4%BD%9B%E8%B7%B3%E7%89%86&cat=soup#list')).toBe('/products?q=%E4%BD%9B%E8%B7%B3%E7%89%86&cat=soup#list');
  });

  it('[1.5][AC-2] the first LINE login waits, signed, for the phone check and then binds to the existing member without a new account', async () => {
    const now = Date.UTC(2026, 11, 22, 4, 0, 0);
    const token = signPendingLine('U-new-1', 'secret', now);
    expect(readPendingLine(token, 'secret', now)).toBe('U-new-1');
    expect(readPendingLine(token, 'other-secret', now)).toBeNull();
    expect(readPendingLine(token.replace('U-new-1', 'U-demo-xiaomei'), 'secret', now)).toBeNull();
    expect(readPendingLine(token, 'secret', now + (LINE_PENDING_SECONDS + 1) * 1000)).toBeNull();
    expect(readPendingLine('garbage', 'secret', now)).toBeNull();

    const existing = demoUpsertMember('0955300001');
    const before = (await memoryRepo.getMember(existing.id))!;
    expect(await memoryRepo.bindLine(existing.id, 'U-new-1')).toEqual({ ok: true });
    expect(await memoryRepo.bindLine(existing.id, 'U-new-1')).toEqual({ ok: true });
    const found = (await memoryRepo.findMemberByLine('U-new-1'))!;
    expect(found).toMatchObject({ id: existing.id, phone: '0955300001', points: before.points });
  });

  it('[1.5][AC-3] a cancelled or failed authorization says why; a LINE account bound to someone else is not moved', async () => {
    expect(lineFailureFor('access_denied')).toBe('cancelled');
    expect(lineFailureFor('server_error')).toBe('failed');
    expect(LINE_FAILURE_TEXT.cancelled).toContain('手機號碼登入');
    expect(LINE_FAILURE_TEXT.failed).toContain('手機號碼登入');
    expect(['cancelled', 'taken', 'nope', '__proto__', 'constructor'].filter(isLineFailure)).toEqual(['cancelled', 'taken']);

    const other = demoUpsertMember('0955300002');
    expect(await memoryRepo.bindLine(other.id, 'U-demo-xiaomei')).toEqual({ ok: false, code: 'LINE_TAKEN' });
    expect(await memoryRepo.bindLine(other.id, 'U-mine')).toEqual({ ok: true });
    expect(await memoryRepo.bindLine(other.id, 'U-another')).toEqual({ ok: false, code: 'HAS_OTHER_LINE' });
    expect((await memoryRepo.findMemberByLine('U-demo-xiaomei'))!.id).toBe(DEMO_MEMBERS[0]!.id);
  });
});
