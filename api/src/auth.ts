// Sign-in with an emailed 6-digit code (docs/lld.md 5, Auth). /start always
// answers the same way, so it never reveals whether an account exists or
// whether a limit was hit. Codes are stored only as SHA-256(pepper || email
// || code); sessions only as the SHA-256 of the cookie value.
import type { Env } from './env';
import { randomCode, randomId, randomToken, safeEqual, sha256hex } from './crypto';
import { send } from './email';
import { cookie, error, json, nowIso, readJson } from './http';
import { REGION_NAMES } from './regions';

export const CODE_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const SESSION_DAYS = 30;
export const COOKIE = 'fd_session';
export const LIMITS = {
  startEmail: { max: 3, minutes: 15 },
  startIp: { max: 20, minutes: 60 },
  verifyIp: { max: 30, minutes: 15 },
};

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
export function normEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}

export function clientIp(req: Request): string {
  return req.headers.get('cf-connecting-ip') ?? 'unknown';
}

/** Fixed-window counter in the `rate` table; true while under the limit. */
export async function underLimit(db: D1Database, key: string, max: number, minutes: number, now = Date.now()): Promise<boolean> {
  const start = nowIso(now - minutes * 60e3);
  const row = await db
    .prepare(`INSERT INTO rate (key, window_start, count) VALUES (?1, ?2, 1)
              ON CONFLICT (key) DO UPDATE SET
                count = CASE WHEN window_start < ?3 THEN 1 ELSE count + 1 END,
                window_start = CASE WHEN window_start < ?3 THEN ?2 ELSE window_start END
              RETURNING count`)
    .bind(key, nowIso(now), start)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= max;
}

export const codeHash = (pepper: string, email: string, code: string) => sha256hex(`${pepper}|${email}|${code}`);

const OK = () => json({ ok: true });

export async function start(req: Request, env: Env): Promise<Response> {
  if (!env.FAREDROP_CODE_PEPPER) return error(503, 'not_configured', 'Sign-in is not configured.');
  const body = await readJson(req);
  const email = normEmail(body?.email);
  if (!email) return error(400, 'bad_email', 'Enter a valid email address.');
  const db = env.DB;
  const emailKey = 'start:email:' + (await sha256hex(email));
  const ipKey = 'start:ip:' + (await sha256hex(clientIp(req)));
  const okEmail = await underLimit(db, emailKey, LIMITS.startEmail.max, LIMITS.startEmail.minutes);
  const okIp = await underLimit(db, ipKey, LIMITS.startIp.max, LIMITS.startIp.minutes);
  if (!okEmail || !okIp) return OK();

  const now = nowIso();
  let user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>();
  if (!user) {
    if (body?.consent !== true) return OK(); // no account is made without consent (DPDP)
    const id = randomId();
    await db.batch([
      db.prepare('INSERT INTO users (id, email, created_at, consent_at) VALUES (?, ?, ?, ?)').bind(id, email, now, now),
      db.prepare(`INSERT INTO prefs (user_id, origins, regions, updated_at) VALUES (?, '[]', ?, ?)`)
        .bind(id, JSON.stringify(REGION_NAMES), now),
    ]);
    user = { id };
  }
  const code = randomCode();
  const expires = nowIso(Date.now() + CODE_MINUTES * 60e3);
  await db.batch([
    db.prepare('DELETE FROM auth_codes WHERE email = ?').bind(email),
    db.prepare('INSERT INTO auth_codes (email, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind(email, await codeHash(env.FAREDROP_CODE_PEPPER, email, code), expires, now),
  ]);
  try {
    await send(env, {
      to: email,
      subject: `${code} is your faredrop code`,
      text: `Your faredrop sign-in code is ${code}. It works for ${CODE_MINUTES} minutes.\n\nIf you didn't ask for it, ignore this email.`,
    });
  } catch {
    // Same answer either way; the person can ask again.
  }
  return OK();
}

export async function verify(req: Request, env: Env): Promise<Response> {
  if (!env.FAREDROP_CODE_PEPPER) return error(503, 'not_configured', 'Sign-in is not configured.');
  const body = await readJson(req);
  const email = normEmail(body?.email);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  const bad = () => error(400, 'bad_code', "That code didn't work. Check it, or ask for a new one.");
  if (!email || !/^\d{6}$/.test(code)) return bad();
  const db = env.DB;
  if (!(await underLimit(db, 'verify:ip:' + (await sha256hex(clientIp(req))), LIMITS.verifyIp.max, LIMITS.verifyIp.minutes))) {
    return error(429, 'slow_down', 'Too many tries. Wait a few minutes.');
  }
  const row = await db
    .prepare('SELECT rowid AS id, code_hash, expires_at, attempts FROM auth_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1')
    .bind(email)
    .first<{ id: number; code_hash: string; expires_at: string; attempts: number }>();
  if (!row || row.expires_at < nowIso() || row.attempts >= MAX_ATTEMPTS) return bad();
  const match = safeEqual(row.code_hash, await codeHash(env.FAREDROP_CODE_PEPPER, email, code));
  if (!match) {
    await db.prepare('UPDATE auth_codes SET attempts = attempts + 1 WHERE rowid = ?').bind(row.id).run();
    return bad();
  }
  const user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>();
  if (!user) return bad();
  const token = randomToken();
  const now = nowIso();
  await db.batch([
    db.prepare('DELETE FROM auth_codes WHERE email = ?').bind(email),
    db.prepare('UPDATE users SET verified_at = COALESCE(verified_at, ?) WHERE id = ?').bind(now, user.id),
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256hex(token), user.id, now, nowIso(Date.now() + SESSION_DAYS * 86400e3)),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) });
}

export function sessionCookie(value: string, maxAge: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function logout(req: Request, env: Env): Promise<Response> {
  const token = cookie(req, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
}

export interface User {
  id: string; email: string; plan: 'free' | 'trial' | 'plus'; plan_until: string | null;
}

/** The signed-in user, sliding the session's expiry; null when signed out. */
export async function currentUser(req: Request, env: Env): Promise<User | null> {
  const token = cookie(req, COOKIE);
  if (!token || token.length > 64) return null;
  const hash = await sha256hex(token);
  const now = nowIso();
  const row = await env.DB
    .prepare(`SELECT u.id, u.email, u.plan, u.plan_until, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
              WHERE s.token_hash = ? AND s.expires_at > ? AND u.deleted_at IS NULL`)
    .bind(hash, now)
    .first<User & { expires_at: string }>();
  if (!row) return null;
  const renewAt = nowIso(Date.now() + (SESSION_DAYS - 1) * 86400e3);
  if (row.expires_at < renewAt) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
      .bind(nowIso(Date.now() + SESSION_DAYS * 86400e3), hash).run();
  }
  return { id: row.id, email: row.email, plan: row.plan, plan_until: row.plan_until };
}

/** Cookie-authenticated writes must come from the site itself. */
export function sameOrigin(req: Request, env: Env): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return req.headers.get('sec-fetch-site') !== 'cross-site';
  const allowed = new Set([new URL(req.url).origin]);
  if (env.SITE_ORIGIN) allowed.add(env.SITE_ORIGIN);
  return allowed.has(origin);
}
