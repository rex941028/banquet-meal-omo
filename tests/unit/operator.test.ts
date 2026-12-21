import { describe, expect, it } from 'vitest';
import { OPERATOR, PENDING, orPending, telHref } from '@/lib/content/site';

describe('[US-11.2] business operator details', () => {
  it('[US-11.2][AC-2] values the venue has not provided read 「待確認」 instead of made-up data', () => {
    expect(orPending(null)).toBe(PENDING);
    expect(orPending('  ')).toBe(PENDING);
    expect(orPending('喜宴好味股份有限公司')).toBe('喜宴好味股份有限公司');
    // Nothing invented: the real company record has not been provided yet.
    expect(OPERATOR.company).toBeNull();
    expect(OPERATOR.taxId).toBeNull();
  });

  it('[US-11.2][AC-3] a provided phone number becomes a tap-to-call link', () => {
    expect(telHref('02-2905-2000')).toBe('tel:0229052000');
    expect(telHref(null)).toBeNull();
  });
});
