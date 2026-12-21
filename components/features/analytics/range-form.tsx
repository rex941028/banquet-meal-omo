import { PeriodSwitch } from './tabs';

/** 補充 US-13.1: 7/30/90 presets plus a custom Taipei date range; a plain GET form so the URL keeps it. */
export function RangeForm({ base, preset, from, to }: { base: string; preset: number | null; from: string; to: string }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
      <PeriodSwitch days={preset ?? 0} base={base} />
      <form method="get" action={base} className="flex flex-wrap items-end gap-2" aria-label="自訂日期區間">
        <label className="flex flex-col text-sm">
          開始
          <input type="date" name="from" defaultValue={from} required className="min-h-11 rounded-xl border border-input bg-card px-3" />
        </label>
        <label className="flex flex-col text-sm">
          結束
          <input type="date" name="to" defaultValue={to} required className="min-h-11 rounded-xl border border-input bg-card px-3" />
        </label>
        <button type="submit" className="min-h-11 rounded-full bg-subtle px-4 text-[15px] hover:bg-border">
          查詢
        </button>
      </form>
    </div>
  );
}
