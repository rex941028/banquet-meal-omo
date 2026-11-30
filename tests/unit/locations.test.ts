import { describe, expect, it } from 'vitest';
import { resolveFulfillmentLocationId, resolveStoreLocationId, resolveWarehouseLocationId } from '@/lib/locations/resolve';
import { STORE_ID, WAREHOUSE_ID } from '@/lib/data/seed';
import type { Location } from '@/types/domain';

describe('fulfillment location resolution', () => {
  it('resolves default seed store and warehouse IDs', () => {
    expect(resolveStoreLocationId()).toBe(STORE_ID);
    expect(resolveWarehouseLocationId()).toBe(WAREHOUSE_ID);
    expect(resolveFulfillmentLocationId('pickup')).toBe(STORE_ID);
    expect(resolveFulfillmentLocationId('delivery')).toBe(WAREHOUSE_ID);
  });

  it('matches SQL _location_for deterministic ID ordering across multiple venues', () => {
    const locations: Location[] = [
      { id: 'wh-south', type: 'warehouse', name: '南區冷凍倉' },
      { id: 'st-north', type: 'store', name: '北區門市' },
      { id: 'st-east', type: 'store', name: '東區門市' },
      { id: 'wh-central', type: 'warehouse', name: '中區冷凍倉' },
    ];
    expect(resolveStoreLocationId(locations)).toBe('st-east');
    expect(resolveWarehouseLocationId(locations)).toBe('wh-central');
  });

  it('falls back to single-venue defaults when a location list is empty', () => {
    expect(resolveStoreLocationId([])).toBe(STORE_ID);
    expect(resolveWarehouseLocationId([])).toBe(WAREHOUSE_ID);
  });
});
