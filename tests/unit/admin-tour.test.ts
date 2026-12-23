import { describe, expect, it } from 'vitest';
import { nextStep, parseTourState, placeCard, prevStep, resumable, skipTour, startTour, TOUR_FLOWS } from '@/lib/tour/flows';

describe('[US-14.2] back-office tour', () => {
  it('[US-14.2][AC-1] six flows, each step on a page with an element to light, with previous, next and the last step ending the tour', () => {
    expect(TOUR_FLOWS.map((f) => f.label)).toEqual(['顧客下單到結帳', '轉帳對帳到取貨', '門市核銷', '商品上架與食品標示', '庫存與效期警示', '報表與模擬']);
    for (const f of TOUR_FLOWS) {
      expect(f.steps.length).toBeGreaterThanOrEqual(2);
      for (const s of f.steps) {
        expect(s.path).toMatch(/^\//);
        expect(s.target.trim().length).toBeGreaterThan(0);
        expect(s.title.length).toBeGreaterThan(0);
      }
    }
    let s = startTour('transfer')!;
    expect(s).toEqual({ flowId: 'transfer', step: 0, active: true });
    expect(prevStep(s).step).toBe(0);
    s = nextStep(s)!;
    s = nextStep(s)!;
    expect(s.step).toBe(2);
    expect(prevStep(s).step).toBe(1);
    expect(nextStep(s)).toBeNull();
    expect(startTour('nope')).toBeNull();
  });

  it('[US-14.2][AC-2] a step with nothing to point at gets a centred box', () => {
    const pos = placeCard(null, { width: 1280, height: 800 }, { width: 360, height: 200 });
    expect(pos).toEqual({ top: 300, left: 460, width: 360 });
  });

  it('[US-14.2][AC-3] skipping keeps the place; a saved tour resumes there, and a broken one is ignored', () => {
    const s = skipTour({ flowId: 'stock', step: 1, active: true });
    expect(s).toEqual({ flowId: 'stock', step: 1, active: false });
    expect(parseTourState(JSON.stringify(s))).toEqual(s);
    expect(resumable({ flowId: 'stock', step: 9, active: false })).toBeNull();
    expect(parseTourState('{oops')).toBeNull();
    expect(parseTourState(JSON.stringify({ flowId: 'gone', step: 0 }))).toBeNull();
  });

  it('[US-14.2][AC-4] at 375px the box docks inside the screen; on wide screens it moves above when there is no room below', () => {
    const phone = placeCard({ top: 500, bottom: 560, left: 20 }, { width: 375, height: 667 }, { width: 360, height: 240 });
    expect(phone.left).toBeGreaterThanOrEqual(12);
    expect(phone.left + phone.width).toBeLessThanOrEqual(375 - 12);
    expect(phone.top + 240).toBeLessThanOrEqual(667 - 12);
    const wide = placeCard({ top: 650, bottom: 700, left: 1100 }, { width: 1280, height: 800 }, { width: 360, height: 200 });
    expect(wide.top).toBe(650 - 200 - 12);
    expect(wide.left + wide.width).toBeLessThanOrEqual(1280 - 12);
  });
});
