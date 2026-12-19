'use client';
import { useMemo, useState } from 'react';
import { SCENARIOS, scenarioInput, simulate, type ScenarioKey, type SimInput } from '@/lib/analytics/simulate';
import { cn } from '@/lib/utils';

const money = (v: number) => `${v < 0 ? '−' : ''}NT$ ${Math.abs(v).toLocaleString('en-US')}`;

const FIELDS: { key: keyof SimInput; label: string; min: number; max: number; step: number; unit: 'n' | '%' | '$' }[] = [
  { key: 'dailyOrders', label: '每日訂單', min: 0, max: 60, step: 0.5, unit: 'n' },
  { key: 'aov', label: '客單價', min: 300, max: 5000, step: 50, unit: '$' },
  { key: 'costRate', label: '食材與包材成本率', min: 0.2, max: 0.8, step: 0.01, unit: '%' },
  { key: 'overdueRate', label: '逾期未取率', min: 0, max: 0.3, step: 0.01, unit: '%' },
  { key: 'pointsRate', label: '點數折抵占營收', min: 0, max: 0.05, step: 0.005, unit: '%' },
  { key: 'fixedMonthly', label: '每月固定成本', min: 0, max: 500_000, step: 5_000, unit: '$' },
];

const show = (unit: 'n' | '%' | '$', v: number) => (unit === '%' ? `${(v * 100).toFixed(1).replace(/\.0$/, '')}%` : unit === '$' ? `NT$ ${v.toLocaleString('en-US')}` : `${v} 筆`);

/** 補充 US-13.6: what-if model; the base case starts from the last 30 days of real orders. */
export function Simulator({ base, fromActuals }: { base: SimInput; fromActuals: boolean }) {
  const [input, setInput] = useState<SimInput>(base);
  const [scenario, setScenario] = useState<ScenarioKey>('base');
  const results = useMemo(() => SCENARIOS.map((s) => ({ ...s, out: simulate(scenarioInput(input, s.key)) })), [input]);
  const current = results.find((r) => r.key === scenario) ?? (results[1] as (typeof results)[number]);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <section aria-labelledby="sim-in" className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4">
        <div>
          <h2 id="sim-in" className="text-[17px] font-bold">基準參數</h2>
          <p className="text-[13px] text-muted">{fromActuals ? '每日訂單、客單價、逾期率取自近 30 天實際資料，其他為假設值。' : '資料還不夠，先用預設假設值。'}</p>
        </div>
        {FIELDS.map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-sm">
            <span className="flex justify-between">
              <span>{f.label}</span>
              <b className="tabular-nums">{show(f.unit, input[f.key])}</b>
            </span>
            <input
              type="range"
              min={f.min}
              max={f.max}
              step={f.step}
              value={input[f.key]}
              onChange={(e) => setInput({ ...input, [f.key]: Number(e.target.value) })}
              className="h-11 accent-[var(--primary)]"
            />
          </label>
        ))}
        <button type="button" onClick={() => setInput(base)} className="min-h-11 self-start rounded-full bg-subtle px-4 text-[15px] hover:bg-border">
          回到基準值
        </button>
      </section>

      <div className="flex flex-col gap-4">
        <div role="tablist" aria-label="情境" className="flex gap-1">
          {results.map((r) => (
            <button
              key={r.key}
              type="button"
              role="tab"
              aria-selected={r.key === scenario}
              onClick={() => setScenario(r.key)}
              className={cn('min-h-11 rounded-full px-4 text-[15px]', r.key === scenario ? 'bg-primary font-bold text-white' : 'bg-subtle hover:bg-border')}
            >
              {r.label}
            </button>
          ))}
        </div>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {[
            ['每月營收', money(current.out.revenue)],
            ['毛利', money(current.out.grossProfit)],
            ['淨利', money(current.out.net)],
            ['淨利率', `${Math.round(current.out.margin * 100)}%`],
            ['損益兩平', current.out.breakEvenDaily === null ? '每筆都虧損' : `每日 ${current.out.breakEvenDaily} 筆`],
            ['逾期退款損失', money(current.out.overdueLoss)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-3xl border border-border bg-card p-4">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className={cn('mt-1 font-serif text-2xl tabular-nums', k === '淨利' && current.out.net < 0 ? 'text-primary-hover' : 'text-primary')}>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="overflow-x-auto rounded-3xl border border-border bg-card">
          <table className="w-full min-w-[520px] text-[15px]">
            <caption className="px-4 pt-3 text-left text-sm text-muted">三情境比較（每月，30 天）</caption>
            <thead className="text-left text-[13px] text-muted">
              <tr>
                {['情境', '每日訂單', '客單價', '營收', '淨利'].map((h) => (
                  <th key={h} className="px-4 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map((r) => {
                const i = scenarioInput(input, r.key);
                return (
                  <tr key={r.key} className={cn('border-t border-border', r.key === scenario && 'bg-primary-soft')}>
                    <td className="px-4 py-2 font-bold">{r.label}</td>
                    <td className="px-4 py-2 tabular-nums">{i.dailyOrders.toFixed(1)}</td>
                    <td className="px-4 py-2 tabular-nums">{money(i.aov)}</td>
                    <td className="px-4 py-2 tabular-nums">{money(r.out.revenue)}</td>
                    <td className={cn('px-4 py-2 tabular-nums', r.out.net < 0 && 'text-primary-hover')}>{money(r.out.net)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[13px] text-muted">
          保守：訂單 ×0.75、客單價 ×0.95、逾期 ×1.5；樂觀：訂單 ×1.3、客單價 ×1.05、逾期 ×0.7。逾期的冷凍品不退款但報廢，常溫品要退款（估逾期金額的 3 成）。這是決策支援的試算，不是預測。
        </p>
      </div>
    </div>
  );
}
