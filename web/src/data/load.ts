// Browser side: fetch /deals.json (the snapshot; LLD §9, phase 1 of the
// cutover), keep the last good copy in sessionStorage, and fall back to it
// when a refresh fails (States 2). Storage is a convenience only: every
// access is wrapped, and the page works without it.
import type { Snapshot } from './types';

const KEY = 'faredrop.deals';
export const DEALS_URL = '/deals.json';

export interface Loaded {
  snap: Snapshot;
  /** true when the network failed and this is the cached copy */
  fromCache: boolean;
  /** when the copy was fetched (ISO) */
  fetchedAt: string;
}

function readCache(): { snap: Snapshot; fetchedAt: string } | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeCache(snap: Snapshot, fetchedAt: string) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ snap, fetchedAt })); } catch { /* quota or blocked */ }
}

/** Resolves with fresh data, or the cached copy marked fromCache; rejects
 *  only when there is neither. */
export async function loadSnapshot(): Promise<Loaded> {
  try {
    const res = await fetch(DEALS_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`deals.json ${res.status}`);
    const snap = (await res.json()) as Snapshot;
    if (!snap || !Array.isArray(snap.deals)) throw new Error('deals.json: bad shape');
    const fetchedAt = new Date().toISOString();
    writeCache(snap, fetchedAt);
    return { snap, fromCache: false, fetchedAt };
  } catch (err) {
    const c = readCache();
    if (c) return { ...c, fromCache: true };
    throw err;
  }
}
