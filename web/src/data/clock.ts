// Which "now" the pages use for freshness ("Checked 2 h ago") and the
// data-is-behind banner. The sample fixture's prices were checked on 15 Nov,
// so on the fixture the clock is the snapshot's own (docs/fixtures/README.md,
// "the fixture clock"). The deploy build sets PUBLIC_FD_CLOCK=real, because
// /deals.json is then the live export.
import type { Snapshot } from './types';

export const CLOCK: 'snapshot' | 'real' = import.meta.env.PUBLIC_FD_CLOCK === 'real' ? 'real' : 'snapshot';

export function clockFor(snap: Pick<Snapshot, 'generated_at'>): Date {
  return CLOCK === 'snapshot' ? new Date(snap.generated_at) : new Date();
}
