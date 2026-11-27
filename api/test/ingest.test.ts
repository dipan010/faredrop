import { describe, expect, it } from 'vitest';
import { concat, hmacVerify, utf8 } from '../src/crypto';
import { E, call, postSnapshot, sample } from './helpers';

describe('POST /internal/ingest', () => {
  it('verifies a signature made by the Python exporter (export.sign)', async () => {
    // python3 -c "import export; print(export.sign('test-key', 1700000000, b'faredrop'))"
    const sig = '212aba49b5baec03e7ce78e01d25d515cdde7e2e70511d7155fe82ab5964acce';
    expect(await hmacVerify('test-key', concat(utf8('1700000000.'), utf8('faredrop')), sig)).toBe(true);
    expect(await hmacVerify('test-key', concat(utf8('1700000001.'), utf8('faredrop')), sig)).toBe(false);
  });

  it('refuses a wrong key, a tampered body, an old or future timestamp', async () => {
    expect((await postSnapshot(sample('gf-bad-1'), { key: 'other' })).status).toBe(401);
    expect((await postSnapshot(sample('gf-bad-2'), { tamper: true })).status).toBe(401);
    const now = Math.floor(Date.now() / 1000);
    expect((await postSnapshot(sample('gf-bad-3'), { ts: now - 301 })).status).toBe(401);
    expect((await postSnapshot(sample('gf-bad-4'), { ts: now + 301 })).status).toBe(401);
    const runs = await E.DB.prepare('SELECT count(*) AS n FROM ingest_runs').first<{ n: number }>();
    expect(runs?.n).toBe(0);
  });

  it('refuses routes outside the allowlist', async () => {
    const s = sample('gf-bad-5');
    s.deals[0]!.origin = 'DEL';
    s.deals[0]!.deal_id = s.deals[0]!.deal_id.replace(/^BOM/, 'DEL');
    expect((await postSnapshot(s)).status).toBe(400);
  });

  it('applies the fixture once; a repeat run_id changes nothing', async () => {
    const r1 = await postSnapshot(sample('gf-run-1'));
    expect(r1.status).toBe(200);
    const b1 = await r1.json<{ applied: boolean; new_deals: string[] }>();
    expect(b1.applied).toBe(true);
    expect(b1.new_deals).toHaveLength(7);
    const r2 = await postSnapshot(sample('gf-run-1'));
    expect(await r2.json()).toMatchObject({ applied: false });
    const n = await E.DB.prepare('SELECT count(*) AS n FROM deals').first<{ n: number }>();
    expect(n?.n).toBe(7);
    const d = await E.DB.prepare("SELECT * FROM deals WHERE deal_id = 'GOX-BKK-2026-12-03-2026-12-22'").first<Record<string, unknown>>();
    expect(d).toMatchObject({ region: 'sea', stops: 1, via: '["HYD"]', first_price: 35232, updated_run: 'gf-run-1' });
    const goiDxb = await E.DB.prepare("SELECT stops FROM deals WHERE deal_id = 'GOI-DXB-2026-11-01-2026-11-15'").first<{ stops: number | null }>();
    expect(goiDxb?.stops).toBeNull(); // not recorded stays null, never "non-stop"
  });

  it('diffs the next run: new, price changed (>= ₹1,000), ended; keeps first_price', async () => {
    const s = sample('gf-run-2');
    const bkk = s.deals.find((d) => d.deal_id.startsWith('GOX-BKK'))!;
    bkk.price -= 1500; bkk.saving += 1500;
    const sgn = s.deals.find((d) => d.deal_id.startsWith('BOM-SGN'))!;
    sgn.price += 400; // below the threshold
    const bah = s.deals.find((d) => d.deal_id.startsWith('BOM-BAH'))!;
    bah.status = 'ended';
    s.deals.push({ ...sgn, deal_id: 'BOM-SGN-2027-04-07-2027-04-13', group_id: sgn.deal_id, depart_date: '2027-04-07', return_date: '2027-04-13' });
    const body = await (await postSnapshot(s)).json<{ new_deals: string[]; changed: string[]; ended: string[] }>();
    expect(body.new_deals).toEqual(['BOM-SGN-2027-04-07-2027-04-13']);
    expect(body.changed).toEqual([bkk.deal_id]);
    expect(body.ended).toEqual([bah.deal_id]);
    const row = await E.DB.prepare('SELECT price, first_price FROM deals WHERE deal_id = ?').bind(bkk.deal_id).first();
    expect(row).toEqual({ price: 35232 - 1500, first_price: 35232 });
    const run = await E.DB.prepare("SELECT new_deals, changed, ended FROM ingest_runs WHERE run_id = 'gf-run-2'").first();
    expect(run).toEqual({ new_deals: 1, changed: 1, ended: 1 });
  });

  it('ends deals missing from the snapshot once not checked for 14 days', async () => {
    await E.DB.prepare("UPDATE deals SET checked_at = '2026-01-01T00:00:00Z' WHERE deal_id = 'CCU-FRA-2027-01-24-2027-01-28'").run();
    const s = sample('gf-run-3');
    s.deals = s.deals.filter((d) => !d.deal_id.startsWith('CCU-FRA') && !d.deal_id.startsWith('BLR-SGN'));
    const body = await (await postSnapshot(s)).json<{ ended: string[] }>();
    expect(body.ended).toContain('CCU-FRA-2027-01-24-2027-01-28');
    expect(body.ended).not.toContain('BLR-SGN-2027-02-10-2027-02-26'); // missing, but checked recently
  });

  it('replaces route prices and keeps the pipeline for /api/meta', async () => {
    const s = sample('gf-run-4');
    s.route_prices = [{ origin: 'BOM', destination: 'LON', month: '2027-01', price: 58210, fetched_at: '2026-11-15T09:00:00Z' }] as never;
    await postSnapshot(s);
    const rp = await E.DB.prepare('SELECT * FROM route_prices').all();
    expect(rp.results).toHaveLength(1);
    const meta = await (await call('/api/meta')).json<{ run_id: string; pipeline: { gf_budget: number } }>();
    expect(meta.run_id).toBe('gf-run-4');
    expect(meta.pipeline.gf_budget).toBe(60);
  });
});
