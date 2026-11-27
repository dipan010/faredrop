// Signed-in endpoints for this phase (docs/lld.md 5): profile, preferences,
// the DPDP data export and account deletion. Saved, hidden, watches and
// feedback come with the account pages (phase 6).
import type { Env } from './env';
import type { User } from './auth';
import { sessionCookie } from './auth';
import { sha256hex } from './crypto';
import { send } from './email';
import { error, json, nowIso, readJson } from './http';
import { CITY_OF, EXPORT_ORIGINS, REGION_NAMES } from './regions';

export const CITY_LIMIT = { free: 1, trial: 5, plus: 5 } as const;

interface PrefsRow {
  origins: string; regions: string; nights_min: number; nights_max: number; min_saving: number;
  instant_email: number; weekly_digest: number; quiet_start: string | null; quiet_end: string | null;
  paused_until: string | null;
}

function toPrefs(r: PrefsRow) {
  return {
    origins: JSON.parse(r.origins) as string[], regions: JSON.parse(r.regions) as string[],
    nights_min: r.nights_min, nights_max: r.nights_max, min_saving: r.min_saving,
    instant_email: !!r.instant_email, weekly_digest: !!r.weekly_digest,
    quiet_start: r.quiet_start, quiet_end: r.quiet_end, paused_until: r.paused_until,
  };
}
type Prefs = ReturnType<typeof toPrefs>;

async function loadPrefs(env: Env, userId: string): Promise<Prefs> {
  const r = await env.DB.prepare('SELECT * FROM prefs WHERE user_id = ?').bind(userId).first<PrefsRow>();
  return r
    ? toPrefs(r)
    : { origins: [], regions: [...REGION_NAMES], nights_min: 2, nights_max: 21, min_saving: 4000,
        instant_email: false, weekly_digest: true, quiet_start: '23:00', quiet_end: '07:00', paused_until: null };
}

export async function getMe(user: User, env: Env): Promise<Response> {
  const counts = await env.DB
    .prepare('SELECT (SELECT count(*) FROM saved WHERE user_id = ?1) AS saved, (SELECT count(*) FROM watches WHERE user_id = ?1) AS watches')
    .bind(user.id)
    .first<{ saved: number; watches: number }>();
  return json({
    email: user.email, plan: user.plan, plan_until: user.plan_until,
    prefs: await loadPrefs(env, user.id), counts: { saved: counts?.saved ?? 0, watches: counts?.watches ?? 0 },
  });
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Merge a partial update onto the current prefs and validate the result. */
export function validatePrefs(cur: Prefs, body: Record<string, unknown>, plan: User['plan']): Prefs | string {
  const next = { ...cur };
  const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
  if ('origins' in body) {
    if (!isStrArray(body.origins)) return 'origins must be a list of airport codes';
    const origins = [...new Set(body.origins)];
    if (origins.some((o) => !(EXPORT_ORIGINS as readonly string[]).includes(o))) return 'origins must be cities faredrop covers';
    const cities = new Set(origins.map((o) => CITY_OF[o]));
    if (cities.size > CITY_LIMIT[plan]) return plan === 'free' ? 'Free covers 1 city; Plus covers up to 5' : 'Up to 5 cities';
    next.origins = origins;
  }
  if ('regions' in body) {
    if (!isStrArray(body.regions)) return 'regions must be a list';
    const regions = [...new Set(body.regions)];
    if (regions.some((r) => !(REGION_NAMES as string[]).includes(r))) return 'unknown region';
    next.regions = regions;
  }
  for (const k of ['nights_min', 'nights_max', 'min_saving'] as const) {
    if (k in body) {
      const v = body[k];
      if (!Number.isInteger(v)) return `${k} must be a whole number`;
      next[k] = v as number;
    }
  }
  if (next.nights_min < 2 || next.nights_max > 21 || next.nights_min > next.nights_max) return 'nights must be within 2–21';
  if (next.min_saving < 0 || next.min_saving > 1_000_000) return 'min_saving out of range';
  for (const k of ['instant_email', 'weekly_digest'] as const) {
    if (k in body) {
      if (typeof body[k] !== 'boolean') return `${k} must be true or false`;
      next[k] = body[k] as boolean;
    }
  }
  if (next.instant_email && plan === 'free') return 'Instant email is a Plus feature';
  for (const k of ['quiet_start', 'quiet_end'] as const) {
    if (k in body) {
      const v = body[k];
      if (v !== null && (typeof v !== 'string' || !HHMM.test(v))) return `${k} must be HH:MM or null`;
      next[k] = v as string | null;
    }
  }
  return next;
}

export async function putPrefs(req: Request, user: User, env: Env): Promise<Response> {
  const body = await readJson(req);
  if (!body) return error(400, 'bad_body', 'Send a JSON object.');
  const next = validatePrefs(await loadPrefs(env, user.id), body, user.plan);
  if (typeof next === 'string') return error(400, 'bad_prefs', next);
  await env.DB.prepare(`
    INSERT INTO prefs (user_id, origins, regions, nights_min, nights_max, min_saving, instant_email,
                       weekly_digest, quiet_start, quiet_end, paused_until, updated_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
    ON CONFLICT (user_id) DO UPDATE SET origins = ?2, regions = ?3, nights_min = ?4, nights_max = ?5,
      min_saving = ?6, instant_email = ?7, weekly_digest = ?8, quiet_start = ?9, quiet_end = ?10,
      paused_until = ?11, updated_at = ?12`)
    .bind(user.id, JSON.stringify(next.origins), JSON.stringify(next.regions), next.nights_min, next.nights_max,
      next.min_saving, next.instant_email ? 1 : 0, next.weekly_digest ? 1 : 0, next.quiet_start, next.quiet_end,
      next.paused_until, nowIso())
    .run();
  return json(next);
}

/** Every table that holds a user's rows, for export and deletion. */
export const USER_TABLES = ['prefs', 'saved', 'hidden', 'watches', 'feedback', 'alerts_sent', 'send_queue', 'subscriptions'] as const;

export async function exportData(user: User, env: Env): Promise<Response> {
  const db = env.DB;
  const profile = await db.prepare('SELECT id, email, created_at, verified_at, plan, plan_until, consent_at FROM users WHERE id = ?')
    .bind(user.id).first();
  const out: Record<string, unknown> = { exported_at: nowIso(), profile };
  for (const t of USER_TABLES) {
    out[t] = (await db.prepare(`SELECT * FROM ${t} WHERE user_id = ?`).bind(user.id).all()).results
      .map(({ user_id: _u, ...rest }) => rest);
  }
  out.payments = (await db.prepare('SELECT amount_paise, status, invoice_no, at FROM payments WHERE user_id = ?').bind(user.id).all()).results;
  out.sessions = (await db.prepare('SELECT created_at, expires_at FROM sessions WHERE user_id = ?').bind(user.id).all()).results;
  return json(out, 200, { 'content-disposition': 'attachment; filename="faredrop-data.json"' });
}

/** POST /api/me/delete {confirm: "DELETE"}: everything goes now; payments
 *  keep only amount and invoice number, with user_id nulled (lld 11). */
export async function deleteAccount(req: Request, user: User, env: Env): Promise<Response> {
  const body = await readJson(req);
  if (body?.confirm !== 'DELETE') return error(400, 'confirm', 'Send {"confirm": "DELETE"}.');
  const db = env.DB;
  const emailHash = await sha256hex(user.email);
  // Children are deleted explicitly as well as by ON DELETE CASCADE, so
  // deletion never depends on foreign-key enforcement being on.
  await db.batch([
    ...USER_TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(user.id)),
    db.prepare('UPDATE payments SET user_id = NULL WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM auth_codes WHERE email = ?').bind(user.email),
    db.prepare('DELETE FROM rate WHERE key = ?').bind('start:email:' + emailHash),
    db.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  try {
    await send(env, {
      to: user.email,
      subject: 'Your faredrop account is deleted',
      text: 'Your faredrop account and everything in it has been deleted. You won\'t get any more emails from us.',
    });
  } catch {
    // The deletion stands even if the confirmation can't be sent.
  }
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
}
