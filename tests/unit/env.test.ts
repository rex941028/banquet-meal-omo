import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isPaymentMock, paymentMode } from '@/lib/env';

const TRACKED_KEYS = [
  'DATA_MODE',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'PAYMENT_MODE',
  'ECPAY_MERCHANT_ID',
  'ECPAY_HASH_KEY',
  'ECPAY_HASH_IV',
] as const;

type TrackedKey = (typeof TRACKED_KEYS)[number];

let savedEnv: Partial<Record<TrackedKey, string | undefined>> = {};

function setSupabaseEnv() {
  process.env.DATA_MODE = '';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-anon-key';
}

function setRealEcpayEnv() {
  process.env.ECPAY_MERCHANT_ID = '3002607';
  process.env.ECPAY_HASH_KEY = 'pwFHCqoQZGmho4w6';
  process.env.ECPAY_HASH_IV = 'EkRm7iFT261dpevs';
}

beforeEach(() => {
  savedEnv = {};
  for (const key of TRACKED_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of TRACKED_KEYS) {
    const val = savedEnv[key];
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

describe('paymentMode and isPaymentMock', () => {
  it('always returns mock in memory demo mode even when PAYMENT_MODE=ecpay and real credentials exist', () => {
    process.env.DATA_MODE = 'demo';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-anon-key';
    process.env.PAYMENT_MODE = 'ecpay';
    setRealEcpayEnv();

    expect(paymentMode()).toBe('mock');
    expect(isPaymentMock()).toBe(true);
  });

  it('returns mock in supabase mode when PAYMENT_MODE is explicitly mock (case/whitespace insensitive)', () => {
    setSupabaseEnv();
    setRealEcpayEnv();
    process.env.PAYMENT_MODE = ' MOCK ';

    expect(paymentMode()).toBe('mock');
    expect(isPaymentMock()).toBe(true);
  });

  it('returns ecpay in supabase mode when PAYMENT_MODE is explicitly ecpay (case insensitive)', () => {
    setSupabaseEnv();
    process.env.PAYMENT_MODE = 'ECPay';

    expect(paymentMode()).toBe('ecpay');
    expect(isPaymentMock()).toBe(false);
  });

  it('falls back to mock in supabase mode when PAYMENT_MODE is unset and ECPay keys are missing or placeholders', () => {
    setSupabaseEnv();
    process.env.ECPAY_MERCHANT_ID = '3002607';
    process.env.ECPAY_HASH_KEY = 'your-hash-key';
    process.env.ECPAY_HASH_IV = 'your-hash-iv';

    expect(paymentMode()).toBe('mock');
    expect(isPaymentMock()).toBe(true);

    process.env.ECPAY_HASH_KEY = 'pwFHCqoQZGmho4w6';
    process.env.ECPAY_HASH_IV = '   ';
    expect(paymentMode()).toBe('mock');
  });

  it('uses ecpay in supabase mode when PAYMENT_MODE is unset and all ECPay credentials are real', () => {
    setSupabaseEnv();
    setRealEcpayEnv();

    expect(paymentMode()).toBe('ecpay');
    expect(isPaymentMock()).toBe(false);
  });

  it('falls back to credential auto-detection when PAYMENT_MODE has an unknown value', () => {
    setSupabaseEnv();
    process.env.PAYMENT_MODE = 'sandbox';
    process.env.ECPAY_MERCHANT_ID = '3002607';
    process.env.ECPAY_HASH_KEY = 'your-hash-key';
    process.env.ECPAY_HASH_IV = 'your-hash-iv';
    expect(paymentMode()).toBe('mock');

    setRealEcpayEnv();
    expect(paymentMode()).toBe('ecpay');
  });
});
