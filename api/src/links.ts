// Signed one-click links from emails (docs/lld.md 5): base64url(user_id |
// purpose | subject | expiry) + "." + hex HMAC of that base64url string,
// keyed with FAREDROP_LINK_KEY. Each part is URI-encoded, so no part can
// smuggle in a "|".
import type { Env } from './env';
import { b64url, fromB64url, hmacHex, hmacVerify, utf8 } from './crypto';
import { error, escapeHtml, html, nowIso } from './http';

export type Purpose = 'fb' | 'unsub' | 'pause';
export const LIFETIME_DAYS: Record<Purpose, number> = { fb: 30, unsub: 365, pause: 365 };

export interface LinkClaims { userId: string; purpose: Purpose; subject: string; expires: number }

export async function signLink(key: string, c: Omit<LinkClaims, 'expires'>, now = Date.now()): Promise<string> {
  const expires = Math.floor(now / 1000) + LIFETIME_DAYS[c.purpose] * 86400;
  const payload = b64url(utf8([c.userId, c.purpose, c.subject, String(expires)].map(encodeURIComponent).join('|')));
  return `${payload}.${await hmacHex(key, utf8(payload))}`;
}

export async function readLink(key: string, token: string, now = Date.now()): Promise<LinkClaims | null> {
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined || payload.length > 600) return null;
  if (!(await hmacVerify(key, utf8(payload), sig))) return null;
  const bytes = fromB64url(payload);
  if (!bytes) return null;
  const parts = new TextDecoder().decode(bytes).split('|');
  if (parts.length !== 4) return null;
  const [userId, purpose, subject, exp] = parts.map(decodeURIComponent) as [string, string, string, string];
  if (!['fb', 'unsub', 'pause'].includes(purpose)) return null;
  const expires = Number(exp);
  if (!Number.isInteger(expires) || expires * 1000 < now) return null;
  return { userId, purpose: purpose as Purpose, subject, expires };
}

/** Headers every alert email carries (RFC 8058 one-click unsubscribe). */
export function unsubscribeHeaders(apiOrigin: string, token: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${apiOrigin}/u/${token}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

const page = (title: string, body: string) => html(`<!doctype html><html lang="en-IN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)} · faredrop</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;color:#15171C;background:#F6F5F1}
button{font:inherit;padding:10px 16px;border-radius:10px;border:1px solid #15171C;background:#15171C;color:#fff;margin:6px 6px 0 0;cursor:pointer}
button.alt{background:transparent;color:#15171C}</style></head><body>${body}</body></html>`);

async function claims(token: string, env: Env): Promise<LinkClaims | null> {
  if (!env.FAREDROP_LINK_KEY) return null;
  const c = await readLink(env.FAREDROP_LINK_KEY, token);
  return c && (c.purpose === 'unsub' || c.purpose === 'pause') ? c : null;
}

/** GET /u/:token: a confirmation page only. Mail scanners fetch links, so a
 *  GET must never unsubscribe anyone. */
export async function unsubscribePage(token: string, env: Env): Promise<Response> {
  if (!(await claims(token, env))) return page('Link expired', '<h1>This link has expired</h1><p>Sign in to change your emails.</p>');
  return page('Unsubscribe', `<h1>Stop faredrop emails?</h1>
<form method="post"><input type="hidden" name="action" value="unsubscribe"><button>Unsubscribe from all deal emails</button></form>
<form method="post"><input type="hidden" name="action" value="pause"><button class="alt">Pause for a month instead</button></form>`);
}

/** POST /u/:token: the RFC 8058 one-click target (body
 *  "List-Unsubscribe=One-Click") and the page's buttons. No session needed. */
export async function unsubscribe(req: Request, token: string, env: Env): Promise<Response> {
  const c = await claims(token, env);
  if (!c) return error(400, 'bad_link', 'This link has expired.');
  const form = new URLSearchParams(new TextDecoder().decode(await req.arrayBuffer()).slice(0, 2048));
  const pause = form.get('action') === 'pause';
  if (pause) {
    await env.DB.prepare('UPDATE prefs SET paused_until = ?, updated_at = ? WHERE user_id = ?')
      .bind(nowIso(Date.now() + 30 * 86400e3), nowIso(), c.userId).run();
    return page('Paused', '<h1>Paused for a month</h1><p>Deal emails start again after that.</p>');
  }
  await env.DB.prepare('UPDATE prefs SET instant_email = 0, weekly_digest = 0, updated_at = ? WHERE user_id = ?')
    .bind(nowIso(), c.userId).run();
  return page('Unsubscribed', "<h1>You're unsubscribed</h1><p>You won't get deal emails. Sign-in codes still arrive when you ask for one.</p>");
}
