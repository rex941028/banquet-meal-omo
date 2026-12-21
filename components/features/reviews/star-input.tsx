'use client';
import { useState } from 'react';
import { cn } from '@/lib/utils';

/** 1–5 star picker. Plain radio buttons underneath, so the form posts `rating` like any field. */
export function StarInput({ name, defaultValue, label }: { name: string; defaultValue?: number; label: string }) {
  const [value, setValue] = useState(defaultValue ?? 0);
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-bold">{label}</legend>
      <div className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer" onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} defaultChecked={defaultValue === n} required onChange={() => setValue(n)} className="peer sr-only" />
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex size-11 items-center justify-center rounded-full text-[28px] leading-none peer-focus-visible:outline-2 peer-focus-visible:outline-primary',
                n <= shown ? 'text-[#d99a2b]' : 'text-border',
              )}
            >
              ★
            </span>
            <span className="sr-only">{n} 顆星</span>
          </label>
        ))}
        <span className="ml-2 text-sm text-muted">{shown ? `${shown} 顆星` : '請選星等'}</span>
      </div>
    </fieldset>
  );
}
