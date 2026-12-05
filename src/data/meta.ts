import metaJson from './generated/meta.json';
import type { MetaRow } from '../domain/types';

/**
 * Aggregated hero meta statistics only (no matchup pair table).
 *
 * Keeping meta aggregates separate lets the Meta Snapshot route load without
 * pulling the pairwise matchup table.
 */
export const META = metaJson as MetaRow[];
export const META_BY_ID = new Map<number, MetaRow>(META.map((row) => [row.id, row]));
export const TOTAL_PUB_PICKS = META.reduce((sum, row) => sum + row.pubPicks, 0);

export function heroMeta(heroId: number) {
  return META_BY_ID.get(heroId);
}
