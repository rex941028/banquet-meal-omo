import { describe, expect, it } from 'vitest';
import { resolveStoreLocationId } from '@/lib/locations/resolve';
import { STORE_ID } from '@/lib/data/seed';
import type { Location } from '@/types/domain';

describe('pickup store resolution', () => {
  it('[31.7][AC-1] resolves the default seed store', () => {
    expect(resolveStoreLocationId()).toBe(STORE_ID);
  });

  it('[31.7][AC-1] matches SQL _pickup_location deterministic ID ordering across multiple stores', () => {
    const locations: Location[] = [
      { id: 'wh-south', type: 'warehouse', name: '南區冷凍倉' },
      { id: 'st-north', type: 'store', name: '北區門市' },
      { id: 'st-east', type: 'store', name: '東區門市' },
    ];
    expect(resolveStoreLocationId(locations)).toBe('st-east');
  });

  it('[31.7][AC-1] falls back to the single-venue store when the list has no store', () => {
    expect(resolveStoreLocationId([])).toBe(STORE_ID);
    expect(resolveStoreLocationId([{ id: 'wh-main', type: 'warehouse', name: '倉庫' }])).toBe(STORE_ID);
  });
});
