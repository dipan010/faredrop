// Which "now" the pages use for freshness ("Checked 2 h ago") and the
// data-is-behind banner. Phase 2 runs on the sample fixture, whose prices
// were checked on 15 Nov, so it reads the clock from the snapshot itself
// (docs/fixtures/README.md, "the fixture clock"). Phase 4 switches to
// 'real' when /deals.json is the live export.
import type { Snapshot } from './types';

export const CLOCK: 'snapshot' | 'real' = 'snapshot';

export function clockFor(snap: Pick<Snapshot, 'generated_at'>): Date {
  return CLOCK === 'snapshot' ? new Date(snap.generated_at) : new Date();
}
