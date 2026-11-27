import { beforeAll, describe, expect, it } from 'vitest';
import { filterDeals } from '../../web/src/data/query';
import type { SnapshotDeal } from '../../web/src/data/types';
import { call, postSnapshot, sample } from './helpers';

const snap = sample('gf-deals-1');
// Enough rows to page: copies of the fixture's live deals with new ids.
const live = snap.deals.filter((d) => d.status === 'live');
for (let i = 1; i <= 2; i++) {
  for (const d of live) {
    const dep = `2027-0${5 + i}-${d.depart_date.slice(8)}`;
    const ret = new Date(Date.parse(dep) + d.nights * 86400e3).toISOString().slice(0, 10);
    const id = `${d.origin}-${d.destination}-${dep}-${ret}`;
    snap.deals.push({ ...d, deal_id: id, group_id: id, depart_date: dep, return_date: ret, saving_pct: d.saving_pct - i * 0.1 });
  }
}

beforeAll(async () => {
  expect((await postSnapshot(snap)).status).toBe(200);
});

async function all(query: string) {
  const out: SnapshotDeal[] = [];
  let cursor: string | null = null;
  do {
    const r = await call(`/api/deals?${query}${cursor ? `&cursor=${cursor}` : ''}`);
    expect(r.status).toBe(200);
    const page = await r.json<{ deals: SnapshotDeal[]; next_cursor: string | null }>();
    expect(page.deals.length).toBeLessThanOrEqual(12);
    out.push(...page.deals);
    cursor = page.next_cursor;
  } while (cursor);
  return out;
}

describe('GET /api/deals', () => {
  const cases: [string, Parameters<typeof filterDeals>[1]][] = [
    ['', {}],
    ['sort=price', { sort: 'price' }],
    ['sort=soon', { sort: 'soon' }],
    ['city=GOA', { city: 'GOA' }],
    ['city=BOM&sort=price', { city: 'BOM', sort: 'price' }],
    ['region=sea', { region: 'sea' }],
    ['trip=short', { trip: 'short' }],
    ['trip=long&city=GOA', { trip: 'long', city: 'GOA' }],
  ];
  for (const [q, f] of cases) {
    it(`matches the site's filterDeals for "${q || 'no filters'}"`, async () => {
      const want = filterDeals(snap.deals as SnapshotDeal[], f).map((d) => d.deal_id);
      const got = (await all(q)).map((d) => d.deal_id);
      expect(new Set(got)).toEqual(new Set(want));
      if (f?.sort !== 'soon') expect(got).toEqual(want); // 'soon' ties on dates
    });
  }

  it('pages 12 at a time and never lists ended deals', async () => {
    const r = await (await call('/api/deals')).json<{ deals: SnapshotDeal[]; next_cursor: string }>();
    expect(r.deals).toHaveLength(12);
    expect(r.next_cursor).toBe('12');
    expect((await all('')).some((d) => d.status === 'ended')).toBe(false);
  });

  it('returns the snapshot deal shape the site reads', async () => {
    const d = (await all('city=BOM')).find((x) => x.deal_id === 'BOM-SGN-2027-04-05-2027-04-11')!;
    const want = snap.deals.find((x) => x.deal_id === d.deal_id)!;
    expect({ ...d, airline: want.airline }).toEqual(want);
  });

  it('rejects unknown filters', async () => {
    for (const q of ['city=XYZW', 'region=moon', 'trip=forever', 'sort=random', 'cursor=-1']) {
      expect((await call('/api/deals?' + q)).status).toBe(400);
    }
  });
});

describe('GET /api/deals/:id', () => {
  it('returns the deal and its group; ended deals answer 200', async () => {
    const r = await call('/api/deals/GOI-DXB-2026-11-01-2026-11-15');
    expect(r.status).toBe(200);
    expect((await r.json<{ deal: SnapshotDeal }>()).deal.status).toBe('ended');
    expect((await call('/api/deals/BOM-XXX-2020-01-01-2020-01-05')).status).toBe(404);
  });
});
