'use client';
import { useState } from 'react';
import { checkInvoice, INVOICE_FIELD, INVOICE_TYPE_LABEL, type InvoiceType } from '@/lib/orders/invoice';
import { Input, Label } from '@/components/ui/field';

const TYPES: InvoiceType[] = ['member', 'mobile', 'citizen', 'company', 'donation'];

/**
 * Spec 11.10 (#43): pick the e-invoice type, then type only the number that type
 * needs. Switching type clears the old value so a carrier and a donation code
 * are never sent together; the format is checked while typing and again on the server.
 */
export function InvoiceFields() {
  const [type, setType] = useState<InvoiceType>('member');
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const field = type === 'member' ? null : INVOICE_FIELD[type];
  const check = checkInvoice({ type, value });
  const error = field && touched && !check.ok ? check.message : null;

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">發票類型</legend>
        {TYPES.map((t) => (
          <label key={t} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 has-[:checked]:border-primary">
            <input
              type="radio"
              name="invoiceType"
              value={t}
              checked={type === t}
              onChange={() => {
                setType(t);
                setValue('');
                setTouched(false);
              }}
              className="size-4 accent-[var(--primary)]"
            />
            {INVOICE_TYPE_LABEL[t]}
          </label>
        ))}
      </fieldset>
      {field ? (
        <div>
          <Label htmlFor="invoiceValue">{field.label}</Label>
          <Input
            id="invoiceValue"
            name="invoiceValue"
            value={value}
            placeholder={field.placeholder}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby="invoice-hint"
            onChange={(e) => {
              setValue(e.target.value);
              setTouched(true);
            }}
            onBlur={() => setTouched(true)}
            required
          />
          <p id="invoice-hint" role={error ? 'alert' : undefined} className={error ? 'mt-1 text-sm text-primary-hover' : 'mt-1 text-[13px] text-muted'}>
            {error ?? field.hint}
          </p>
        </div>
      ) : (
        <p className="text-[13px] text-muted">發票會存在你的會員載具，中獎會通知你。</p>
      )}
    </div>
  );
}
