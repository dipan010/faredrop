// Public deal endpoints (docs/lld.md 5). Response shapes are the site's
// (web/src/data/types.ts DealsPage, DealDetail, Meta; gap G52), and the
// filters match web/src/data/query.ts filterDeals.
import type { Env } from './env';
import { error, json } from './http';
import { CITY_AIRPORTS, REGIONS, TRIP_NIGHTS, type Region } from './regions';

export const PAGE_SIZE = 12;

export interface DealRow {
  deal_id: string; group_id: string; origin: string; destination: string; region: string;
  depart_date: string; return_date: string; nights: number; price: number;
  usual: number | null; range_low: number | null; range_high: number | null;
  saving: number; saving_pct: number; airline_name: string | null; stops: number | null; via: string | null;
  usual_is_estimate: number; found_by: string | null; owner_verdict: string | null;
  status: string; detected_at: string; checked_at: string; card_html: string | null;
}

/** A D1 row as the snapshot's deal shape (the site reads the same type). */
export function toDeal(r: DealRow) {
  return {
    deal_id: r.deal_id, group_id: r.group_id, origin: r.origin, destination: r.destination,
    depart_date: r.depart_date, return_date: r.return_date, nights: r.nights,
    price: r.price, usual: r.usual, usual_is_estimate: !!r.usual_is_estimate,
    range_low: r.range_low, range_high: r.range_high, saving: r.saving, saving_pct: r.saving_pct,
    airline: null, airline_name: r.airline_name, stops: r.stops,
    via: r.via == null ? null : (JSON.parse(r.via) as string[]),
    status: r.status, found_by: r.found_by, owner_verdict: r.owner_verdict,
    detected_at: r.detected_at, checked_at: r.checked_at, card_html: r.card_html,
  };
}

const SORTS: Record<string, string> = {
  saving: 'saving_pct DESC, deal_id',
  price: 'price ASC, deal_id',
  soon: 'depart_date ASC, deal_id',
};

export async function listDeals(url: URL, env: Env): Promise<Response> {
  const q = url.searchParams;
  const where = ["status IN ('live', 'stale')"];
  const args: unknown[] = [];
  const city = q.get('city');
  if (city && city !== 'all') {
    const airports = CITY_AIRPORTS[city] ?? (/^[A-Z]{3}$/.test(city) ? [city] : null);
    if (!airports) return error(400, 'bad_query', 'Unknown city.');
    where.push(`origin IN (${airports.map(() => '?').join(', ')})`);
    args.push(...airports);
  }
  const region = q.get('region');
  if (region) {
    if (!(region in REGIONS)) return error(400, 'bad_query', 'Unknown region.');
    where.push('region = ?');
    args.push(region as Region);
  }
  const trip = q.get('trip');
  if (trip && trip !== 'any') {
    const r = TRIP_NIGHTS[trip as keyof typeof TRIP_NIGHTS];
    if (!r) return error(400, 'bad_query', 'Unknown trip length.');
    where.push('nights BETWEEN ? AND ?');
    args.push(r[0], r[1]);
  }
  const sort = SORTS[q.get('sort') ?? 'saving'];
  if (!sort) return error(400, 'bad_query', 'Unknown sort.');
  const cursor = q.get('cursor');
  const offset = cursor == null ? 0 : Number(cursor);
  if (!Number.isInteger(offset) || offset < 0) return error(400, 'bad_query', 'Bad cursor.');
  const { results } = await env.DB
    .prepare(`SELECT * FROM deals WHERE ${where.join(' AND ')} ORDER BY ${sort} LIMIT ? OFFSET ?`)
    .bind(...args, PAGE_SIZE + 1, offset)
    .all<DealRow>();
  const more = results.length > PAGE_SIZE;
  return json(
    { deals: results.slice(0, PAGE_SIZE).map(toDeal), next_cursor: more ? String(offset + PAGE_SIZE) : null },
    200,
    { 'cache-control': 'public, max-age=60' },
  );
}

export async function getDeal(id: string, env: Env): Promise<Response> {
  const d = await env.DB.prepare('SELECT * FROM deals WHERE deal_id = ?').bind(id).first<DealRow>();
  if (!d) return error(404, 'not_found', 'No such deal.');
  const { results } = await env.DB
    .prepare('SELECT * FROM deals WHERE group_id = ? AND deal_id != ? ORDER BY depart_date')
    .bind(d.group_id, id)
    .all<DealRow>();
  // Ended deals answer 200 with their status, so the page says "Deal ended".
  return json({ deal: toDeal(d), group: results.map(toDeal) }, 200, { 'cache-control': 'public, max-age=60' });
}

export async function meta(env: Env): Promise<Response> {
  const r = await env.DB
    .prepare('SELECT run_id, received_at, pipeline FROM ingest_runs ORDER BY received_at DESC, rowid DESC LIMIT 1')
    .first<{ run_id: string; received_at: string; pipeline: string }>();
  if (!r) return error(503, 'no_data', 'No snapshot received yet.');
  return json({ run_id: r.run_id, received_at: r.received_at, pipeline: JSON.parse(r.pipeline || '{}') }, 200, {
    'cache-control': 'public, max-age=60',
  });
}
