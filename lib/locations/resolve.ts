import { SEED_LOCATIONS, STORE_ID } from '@/lib/data/seed';
import type { Location } from '@/types/domain';

/**
 * Resolve the pickup store by type and deterministic ID ordering (mirroring
 * SQL `_pickup_location`), falling back to the single demo store.
 */
export function resolveStoreLocationId(locations: readonly Location[] = SEED_LOCATIONS): string {
  const matched = locations.filter((l) => l.type === 'store').sort((a, b) => a.id.localeCompare(b.id));
  return matched[0]?.id ?? STORE_ID;
}
