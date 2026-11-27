// Landing "Fares we caught recently" (gap G43, decided 2026-11-19): the last
// 30 days' deals with a known usual price, leaving out any the owner rated
// wrong. Ended ones may show, marked "Ended" and never linked as bookable.
import type { SnapshotDeal } from './types';

// Verdicts come from the snapshot's owner_verdict (G55, routes/verdicts.json).
export const RECENT_DAYS = 30;
export const RECENT_MAX = 8;

export function recentDeals(all: SnapshotDeal[], now: Date): SnapshotDeal[] {
  const since = now.getTime() - RECENT_DAYS * 24 * 3600 * 1000;
  const live = (d: SnapshotDeal) => (d.status === 'ended' ? 1 : 0);
  return all
    .filter((d) => d.usual != null && d.owner_verdict !== 'wrong')
    .filter((d) => Date.parse(d.detected_at) >= since || d.status !== 'ended')
    .sort((a, b) => live(a) - live(b) || b.saving_pct - a.saving_pct)
    .slice(0, RECENT_MAX);
}
