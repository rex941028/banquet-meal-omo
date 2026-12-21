import { beforeEach, describe, expect, it } from 'vitest';
import { checkInvoice, describeInvoice, isValidTaxId } from '@/lib/orders/invoice';
import { memoryRepo, resetMemoryStore } from '@/lib/data/memory';
import { DEMO_MEMBERS } from '@/lib/data/seed';

const shopper = DEMO_MEMBERS[0]!;

describe('e-invoice rules (#43)', () => {
  it('[11.10][AC-1] accepts each carrier type in the right format and keeps only its own field', () => {
    expect(checkInvoice({ type: 'mobile', value: '/abc1234' })).toEqual({
      ok: true,
      invoice: { type: 'mobile', carrier: '/ABC1234', taxId: null, donationCode: null },
    });
    expect(checkInvoice({ type: 'citizen', value: 'AB12345678901234' })).toMatchObject({ ok: true, invoice: { carrier: 'AB12345678901234' } });
    expect(checkInvoice({ type: 'company', value: '04595257' })).toMatchObject({ ok: true, invoice: { taxId: '04595257', carrier: null } });
    expect(checkInvoice({ type: 'member' })).toMatchObject({ ok: true, invoice: { type: 'member', carrier: null } });
    expect(describeInvoice({ type: 'company', carrier: null, taxId: '04595257', donationCode: null })).toBe('公司統編・04595257');
  });

  it('[11.10][AC-2] points at the field when a number is missing or malformed', () => {
    expect(checkInvoice({ type: 'mobile', value: 'ABC1234' })).toMatchObject({ ok: false, message: expect.stringContaining('「/」') });
    expect(checkInvoice({ type: 'citizen', value: 'A1234567890123' })).toMatchObject({ ok: false });
    expect(checkInvoice({ type: 'company', value: '' })).toMatchObject({ ok: false, message: expect.stringContaining('統一編號') });
    expect(checkInvoice({ type: 'donation', value: '12' })).toMatchObject({ ok: false });
  });

  it('[11.10][AC-2] checks the business ID checksum, including the 7th-digit-7 rule', () => {
    expect(isValidTaxId('04595257')).toBe(true);
    expect(isValidTaxId('12345675')).toBe(true);
    expect(isValidTaxId('12345678')).toBe(false);
    expect(isValidTaxId('1234567')).toBe(false);
  });

  it('[11.10][AC-3] a donation keeps only the donation code', () => {
    expect(checkInvoice({ type: 'donation', value: '25885' })).toEqual({
      ok: true,
      invoice: { type: 'donation', carrier: null, taxId: null, donationCode: '25885' },
    });
  });
});

describe('demo data driver: invoice saved with the order', () => {
  beforeEach(() => resetMemoryStore());

  it('[11.10][AC-1] saves the choice with the order, and refuses an invalid one', async () => {
    const lines = [{ slug: 'ec-sp-003', qty: 1 }];
    const bad = await memoryRepo.placeOrder({ memberId: shopper.id, lines, usePoints: false, invoice: { type: 'company', value: '12345678' } });
    expect(bad).toMatchObject({ ok: false, code: 'INVALID_INVOICE' });
    const good = await memoryRepo.placeOrder({ memberId: shopper.id, lines, usePoints: false, invoice: { type: 'mobile', value: '/ABC1234' } });
    expect(good.ok && good.order.invoice).toEqual({ type: 'mobile', carrier: '/ABC1234', taxId: null, donationCode: null });
    const plain = await memoryRepo.placeOrder({ memberId: shopper.id, lines, usePoints: false });
    expect(plain.ok && plain.order.invoice.type).toBe('member');
  });
});
