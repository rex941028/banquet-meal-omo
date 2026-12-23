'use client';
import { useEffect, useRef } from 'react';
import { lookupPickup } from '@/app/actions/store';
import { Input, Label } from '@/components/ui/field';
import { SubmitButton } from '@/components/common/submit-button';

/**
 * Handheld scanners act as a keyboard: they type the code (6-digit pickup code
 * or RD + 6 digits for a redemption ticket) and press
 * Enter. The field keeps focus so staff never have to tap before scanning.
 */
export function ScanInput({ action = lookupPickup, label = '掃描取貨 QR 或兌換券，或輸入號碼', placeholder = '6 位數或 RD 開頭' }: { action?: (formData: FormData) => Promise<void>; label?: string; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form action={action} data-tour="store-scan" className="flex flex-wrap items-end justify-center gap-2">
      <div>
        <Label htmlFor="code">{label}</Label>
        <Input ref={ref} id="code" name="code" maxLength={8} pattern="\d{6}|[Rr][Dd]\d{6}" placeholder={placeholder} required className="w-56 text-xl tracking-[0.2em] uppercase" autoComplete="off" autoCapitalize="characters" />
      </div>
      <SubmitButton variant="secondary" pendingText="查詢中…">
        查詢
      </SubmitButton>
    </form>
  );
}
