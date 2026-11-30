import { SEED_LOCATIONS, STORE_ID, WAREHOUSE_ID } from '@/lib/data/seed';
import type { Fulfillment, Location } from '@/types/domain';

/**
 * Resolve the active location ID for a fulfillment mode by matching location type
 * and deterministic ID ordering (mirroring SQL `_location_for`), with single-venue fallbacks.
 */
export function resolveFulfillmentLocationId(
  fulfillment: Fulfillment,
  locations: readonly Location[] = SEED_LOCATIONS,
): string {
  const targetType = fulfillment === 'pickup' ? 'store' : 'warehouse';
  const matched = locations
    .filter((l) => l.type === targetType)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (matched[0]) return matched[0].id;
  return fulfillment === 'pickup' ? STORE_ID : WAREHOUSE_ID;
}

export function resolveStoreLocationId(locations: readonly Location[] = SEED_LOCATIONS): string {
  return resolveFulfillmentLocationId('pickup', locations);
}

export function resolveWarehouseLocationId(locations: readonly Location[] = SEED_LOCATIONS): string {
  return resolveFulfillmentLocationId('delivery', locations);
}
