'use client';
import { parseTourState, type TourState } from '@/lib/tour/flows';

/** 補充 US-14.2: the tour lives in localStorage so it survives page changes and closed tabs (AC-3). */
const KEY = 'bmo-admin-tour';
const EVENT = 'bmo-admin-tour';

export function readTour(): TourState | null {
  if (typeof window === 'undefined') return null;
  return parseTourState(window.localStorage.getItem(KEY));
}

export function writeTour(s: TourState | null): void {
  if (s) window.localStorage.setItem(KEY, JSON.stringify(s));
  else window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

export function onTourChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener('storage', fn);
  };
}
