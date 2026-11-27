// POST /internal/ingest (docs/lld.md 3 and 6). The engine posts the gzip
// snapshot as Content-Type: application/gzip; the HMAC covers
// "<timestamp>." + those exact bytes, so it's checked before anything is
// decompressed or parsed. The whole apply is one D1 batch whose first
// statement inserts the ingest_runs row: a repeated run_id fails that insert
// and nothing else is written.
import type { Env } from './env';
import { concat, hmacVerify, utf8 } from './crypto';
import { error, json, nowIso } from './http';
import { exported, REGION_OF } from './regions';

export const MAX_BODY = 5 * 1024 * 1024;
export const WINDOW_S = 300;
export const PRICE_CHANGE = 1000;
export const MISSING_DAYS = 14;

export interface SnapDeal {
  deal_id: string; group_id: string; origin: string; destination: string;
  depart_date: string; return_date: string; nights: number;
  price: number; usual: number | null; usual_is_estimate?: boolean;
  range_low: number | null; range_high: number | null;
  saving: number; saving_pct: number;
  airline: string | null; airline_name: string | null;
  stops: number | null; via: string[] | null;
  status: 'live' | 'stale' | 'ended';
  found_by?: string | null; owner_verdict?: string | null;
  detected_at: string; checked_at: string; card_html: string | null;
}
export interface Snapshot {
  schema: number; run_id: string; generated_at: string;
  pipeline: Record<string, unknown>;
  deals: SnapDeal[];
  route_prices: { origin: string; destination: string; month: string; price: number; fetched_at: string }[];
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

const STATUSES = new Set(['live', 'stale', 'ended']);
const ID = /^[A-Z]{3}-[A-Z]{3}-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}$/;

/** Structural checks the apply relies on (the full contract is the JSON
 *  Schema, checked by the exporter and by test/contract.test.ts). */
export function problems(s: Snapshot): string[] {
  const out: string[] = [];
  if (s?.schema !== 1) return ['schema must be 1'];
  if (typeof s.run_id !== 'string' || !s.run_id) out.push('run_id');
  if (!Array.isArray(s.deals) || !Array.isArray(s.route_prices)) return [...out, 'deals/route_prices'];
  for (const d of s.deals) {
    if (!ID.test(d.deal_id) || !ID.test(d.group_id)) out.push(`${d.deal_id}: id`);
    else if (!exported(d.origin, d.destination)) out.push(`${d.deal_id}: outside the allowlist`);
    if (!Number.isInteger(d.price) || d.price <= 0) out.push(`${d.deal_id}: price`);
    if (!STATUSES.has(d.status)) out.push(`${d.deal_id}: status`);
    if (typeof d.checked_at !== 'string' || typeof d.detected_at !== 'string') out.push(`${d.deal_id}: times`);
  }
  return out;
}

export async function handleIngest(req: Request, env: Env): Promise<Response> {
  if (!env.FAREDROP_INGEST_KEY) return error(503, 'not_configured', 'Ingest is not configured.');
  const ts = req.headers.get('x-faredrop-timestamp') ?? '';
  const sig = req.headers.get('x-faredrop-signature') ?? '';
  const t = /^\d{1,12}$/.test(ts) ? Number(ts) : NaN;
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > WINDOW_S) return error(401, 'bad_signature', 'Stale or missing timestamp.');
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_BODY) return error(413, 'too_large', 'Snapshot too large.');
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length > MAX_BODY) return error(413, 'too_large', 'Snapshot too large.');
  if (!(await hmacVerify(env.FAREDROP_INGEST_KEY, concat(utf8(ts + '.'), body), sig))) {
    return error(401, 'bad_signature', 'Signature does not match.');
  }
  let snap: Snapshot;
  try {
    snap = JSON.parse(await gunzip(body));
  } catch {
    return error(400, 'bad_body', 'Body is not gzip-compressed JSON.');
  }
  const bad = problems(snap);
  if (bad.length) return error(400, 'bad_snapshot', bad.slice(0, 10).join('; '));
  const result = await apply(env.DB, snap);
  return json(result, result.applied ? 200 : 200);
}

export interface ApplyResult {
  applied: boolean;
  run_id: string;
  deals: number;
  new_deals: string[];
  changed: string[];
  ended: string[];
}

/** docs/lld.md 6. Returns what changed, for matching and sending (phase 7). */
export async function apply(db: D1Database, s: Snapshot, now = Date.now()): Promise<ApplyResult> {
  const done = await db.prepare('SELECT 1 FROM ingest_runs WHERE run_id = ?').bind(s.run_id).first();
  const base = { run_id: s.run_id, deals: s.deals.length };
  if (done) return { applied: false, ...base, new_deals: [], changed: [], ended: [] };

  const ids = s.deals.map((d) => d.deal_id);
  const { results: oldRows } = await db
    .prepare('SELECT deal_id, price, status FROM deals WHERE deal_id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(ids))
    .all<{ deal_id: string; price: number; status: string }>();
  const old = new Map(oldRows.map((r) => [r.deal_id, r]));
  const fresh: string[] = [], changed: string[] = [], ended: string[] = [];
  for (const d of s.deals) {
    const o = old.get(d.deal_id);
    if (!o) fresh.push(d.deal_id);
    else if (d.status === 'ended' && o.status !== 'ended') ended.push(d.deal_id);
    else if (Math.abs(d.price - o.price) >= PRICE_CHANGE) changed.push(d.deal_id);
  }
  const received = nowIso(now);
  const cutoff = nowIso(now - MISSING_DAYS * 86400e3);
  const { results: missing } = await db
    .prepare(`SELECT deal_id FROM deals WHERE status != 'ended' AND checked_at < ?
              AND deal_id NOT IN (SELECT value FROM json_each(?))`)
    .bind(cutoff, JSON.stringify(ids))
    .all<{ deal_id: string }>();
  ended.push(...missing.map((r) => r.deal_id));

  const stmts: D1PreparedStatement[] = [
    db.prepare(`INSERT INTO ingest_runs (run_id, received_at, deals, new_deals, changed, ended, pipeline)
                VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(s.run_id, received, s.deals.length, fresh.length, changed.length, ended.length, JSON.stringify(s.pipeline ?? {})),
  ];
  const upsert = db.prepare(`
    INSERT INTO deals (deal_id, group_id, origin, destination, region, depart_date, return_date, nights,
      price, usual, range_low, range_high, saving, saving_pct, airline_name, stops, via,
      usual_is_estimate, found_by, owner_verdict, status, detected_at, checked_at, first_price, card_html, updated_run)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?9, ?24, ?25)
    ON CONFLICT (deal_id) DO UPDATE SET
      group_id = excluded.group_id, region = excluded.region, nights = excluded.nights,
      price = excluded.price, usual = excluded.usual, range_low = excluded.range_low, range_high = excluded.range_high,
      saving = excluded.saving, saving_pct = excluded.saving_pct, airline_name = excluded.airline_name,
      stops = excluded.stops, via = excluded.via, usual_is_estimate = excluded.usual_is_estimate,
      found_by = excluded.found_by, owner_verdict = excluded.owner_verdict, status = excluded.status,
      detected_at = excluded.detected_at, checked_at = excluded.checked_at,
      card_html = excluded.card_html, updated_run = excluded.updated_run`);
  for (const d of s.deals) {
    stmts.push(upsert.bind(
      d.deal_id, d.group_id, d.origin, d.destination, REGION_OF[d.destination]!, d.depart_date, d.return_date, d.nights,
      d.price, d.usual, d.range_low, d.range_high, d.saving, d.saving_pct, d.airline_name, d.stops,
      d.via == null ? null : JSON.stringify(d.via), d.usual_is_estimate ? 1 : 0, d.found_by ?? null,
      d.owner_verdict ?? null, d.status, d.detected_at, d.checked_at, d.card_html, s.run_id,
    ));
  }
  if (missing.length) {
    stmts.push(db.prepare(`UPDATE deals SET status = 'ended', updated_run = ?
                           WHERE deal_id IN (SELECT value FROM json_each(?))`)
      .bind(s.run_id, JSON.stringify(missing.map((r) => r.deal_id))));
  }
  stmts.push(db.prepare('DELETE FROM route_prices'));
  const rp = db.prepare('INSERT INTO route_prices (origin, destination, month, price, fetched_at) VALUES (?, ?, ?, ?, ?)');
  for (const r of s.route_prices) {
    if (exported(r.origin, r.destination)) stmts.push(rp.bind(r.origin, r.destination, r.month, r.price, r.fetched_at));
  }
  try {
    await db.batch(stmts);
  } catch (e) {
    // A concurrent delivery of the same run won the ingest_runs insert.
    if (String(e).includes('UNIQUE') && String(e).includes('ingest_runs')) {
      return { applied: false, ...base, new_deals: [], changed: [], ended: [] };
    }
    throw e;
  }
  return { applied: true, ...base, new_deals: fresh, changed, ended };
}
