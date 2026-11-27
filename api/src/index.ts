// faredrop product API (docs/lld.md 5): a Cloudflare Worker over D1.
// Phase 5 covers ingest, public deals, sign-in, profile/prefs, export,
// delete and unsubscribe. Matching and sending come in phase 7.
import type { Env } from './env';
import { currentUser, logout, sameOrigin, start, verify } from './auth';
import { getDeal, listDeals, meta } from './deals';
import { error } from './http';
import { handleIngest } from './ingest';
import { unsubscribe, unsubscribePage } from './links';
import { deleteAccount, exportData, getMe, putPrefs } from './me';
import { cleanup } from './retention';

export type { Env };

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;

  if (p === '/internal/ingest') return m === 'POST' ? handleIngest(req, env) : error(405, 'method', 'POST only.');

  if (p === '/api/deals' && m === 'GET') return listDeals(url, env);
  const dealMatch = p.match(/^\/api\/deals\/([A-Z]{3}-[A-Z]{3}-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2})$/);
  if (dealMatch && m === 'GET') return getDeal(dealMatch[1]!, env);
  if (p === '/api/meta' && m === 'GET') return meta(env);

  const unsub = p.match(/^\/u\/([A-Za-z0-9_.-]{10,800})$/);
  if (unsub) {
    if (m === 'GET') return unsubscribePage(unsub[1]!, env);
    if (m === 'POST') return unsubscribe(req, unsub[1]!, env);
    return error(405, 'method', 'GET or POST.');
  }

  if (p.startsWith('/api/auth/') || p.startsWith('/api/me')) {
    if (m !== 'GET' && !sameOrigin(req, env)) return error(403, 'origin', 'Cross-site request refused.');
    if (p === '/api/auth/start' && m === 'POST') return start(req, env);
    if (p === '/api/auth/verify' && m === 'POST') return verify(req, env);
    if (p === '/api/auth/logout' && m === 'POST') return logout(req, env);
    const user = await currentUser(req, env);
    if (p.startsWith('/api/me') && !user) return error(401, 'signed_out', 'Sign in first.');
    if (user) {
      if (p === '/api/me' && m === 'GET') return getMe(user, env);
      if (p === '/api/me/prefs' && m === 'PUT') return putPrefs(req, user, env);
      if (p === '/api/me/export' && m === 'GET') return exportData(user, env);
      if (p === '/api/me/delete' && m === 'POST') return deleteAccount(req, user, env);
    }
  }
  return error(404, 'not_found', 'Not found.');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await route(req, env);
    } catch (e) {
      // No request bodies, cookies or keys in the log; the error class only.
      console.error('unhandled', e instanceof Error ? e.name : 'error');
      return error(500, 'server', 'Something went wrong.');
    }
  },
  async scheduled(_c: ScheduledController, env: Env): Promise<void> {
    await cleanup(env.DB);
  },
} satisfies ExportedHandler<Env>;
