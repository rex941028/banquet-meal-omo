'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { flowById, nextStep, placeCard, prevStep, skipTour, type TourState } from '@/lib/tour/flows';
import { onTourChange, readTour, writeTour } from './tour-store';

type Rect = { top: number; bottom: number; left: number; width: number; height: number };

/** The lit frame, kept inside the screen width so a wide table never makes the page scroll sideways. */
function spot(r: Rect, pad: number, vw: number) {
  const left = Math.max(2, r.left - pad);
  const right = Math.min(vw - 2, r.left + r.width + pad);
  return { top: r.top - pad, left, width: Math.max(0, right - left), height: r.height + pad * 2, boxShadow: '0 0 0 9999px rgba(30, 20, 12, 0.6)' };
}

/**
 * 補充 US-14.2 (#136): shows the active tour step on any page. The page dims, the step's element
 * stays lit, and the box explains it. A missing element gets a centred box instead (AC-2).
 */
export function TourRunner() {
  const router = useRouter();
  const path = usePathname();
  const [tour, setTour] = useState<TourState | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const [viewport, setViewport] = useState({ width: 1024, height: 768 });
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ width: 360, height: 220 });

  useEffect(() => {
    const sync = () => setTour(readTour());
    sync();
    return onTourChange(sync);
  }, []);

  const flow = tour?.active ? flowById(tour.flowId) : undefined;
  const step = flow && tour ? flow.steps[tour.step] : undefined;

  // Go to the step's page, then look for its element for a moment before giving up.
  useEffect(() => {
    setRect(null);
    setMissing(false);
    if (!step) return;
    if (path !== step.path) {
      router.push(step.path);
      return;
    }
    let tries = 0;
    let el: Element | null = null;
    const measure = () => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, bottom: r.bottom, left: r.left, width: r.width, height: r.height });
    };
    const timer = window.setInterval(() => {
      el = document.querySelector(step.target);
      tries += 1;
      if (el) {
        window.clearInterval(timer);
        el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
        measure();
      } else if (tries >= 15) {
        window.clearInterval(timer);
        setMissing(true);
      }
    }, 100);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, path, router]);

  useLayoutEffect(() => {
    const update = () => setViewport({ width: document.documentElement.clientWidth, height: window.innerHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useLayoutEffect(() => {
    if (cardRef.current) setCardSize({ width: 360, height: cardRef.current.offsetHeight });
  }, [step, missing, rect, viewport.width]);

  const go = useCallback((s: TourState | null) => writeTour(s), []);

  useEffect(() => {
    if (!tour?.active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') go(skipTour(tour));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tour, go]);

  if (!tour || !flow || !step || path !== step.path || (!rect && !missing)) return null;

  const pos = placeCard(rect, viewport, cardSize);
  const last = tour.step === flow.steps.length - 1;
  const pad = 6;
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-2xl ring-2 ring-white transition-all"
          style={spot(rect, pad, viewport.width)}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-[rgba(30,20,12,0.6)]" />
      )}
      <div
        ref={cardRef}
        data-testid="tour-card"
        className="fixed flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-xl"
        style={{ top: pos.top, left: pos.left, width: pos.width }}
      >
        <div className="flex items-center justify-between gap-2 text-sm text-muted">
          <span>
            {flow.label}・第 {tour.step + 1} / {flow.steps.length} 步
          </span>
          <button type="button" onClick={() => go(skipTour(tour))} className="min-h-11 rounded-full px-3 font-bold text-foreground hover:bg-subtle">
            跳出
          </button>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-label="導覽進度" aria-valuemin={1} aria-valuemax={flow.steps.length} aria-valuenow={tour.step + 1}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${((tour.step + 1) / flow.steps.length) * 100}%` }} />
        </div>
        <h2 id="tour-title" className="text-[17px] font-bold">
          {step.title}
        </h2>
        <p className="text-[15px] leading-relaxed">{step.body}</p>
        {missing ? <p className="rounded-2xl bg-subtle p-3 text-sm text-muted">這一步要指的地方目前不在畫面上（例如現在沒有待處理的資料），可以直接看下一步。</p> : null}
        <div className="flex justify-between gap-2">
          <button
            type="button"
            onClick={() => go(prevStep(tour))}
            disabled={tour.step === 0}
            className="min-h-11 rounded-full border border-input px-4 font-bold disabled:text-muted"
          >
            上一步
          </button>
          <button type="button" onClick={() => go(nextStep(tour))} className="min-h-11 rounded-full bg-primary px-5 font-bold text-white hover:bg-primary-hover">
            {last ? '完成' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  );
}
