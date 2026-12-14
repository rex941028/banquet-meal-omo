'use client';
import { useEffect, useRef } from 'react';
import { lookupPickup } from '@/app/actions/store';
import { Input, Label } from '@/components/ui/field';
import { SubmitButton } from '@/components/common/submit-button';

/**
 * Handheld scanners act as a keyboard: they type the voucher/pickup code (PK-123456 or 123456)
 * and press Enter. The field keeps focus so staff never have to tap before scanning.
 */
export function ScanInput() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form action={lookupPickup} className="flex flex-wrap items-end justify-center gap-2">
      <div>
        <Label htmlFor="code">掃描取貨 QR，或輸入憑證碼</Label>
        <Input
          ref={ref}
          id="code"
          name="code"
          maxLength={12}
          pattern="(?:[Pp][Kk]-?)?\d{6}"
          placeholder="PK-123456 或 6 位數"
          required
          className="w-56 text-lg tracking-[0.15em]"
          autoComplete="off"
        />
      </div>
      <SubmitButton variant="secondary" pendingText="查詢中…">
        查詢
      </SubmitButton>
    </form>
  );
}
