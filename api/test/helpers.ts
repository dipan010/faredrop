import { env } from 'cloudflare:workers';
import worker from '../src/index';
import type { Env } from '../src/env';
import { hmacHex, concat, utf8 } from '../src/crypto';
import { setSender, type Message } from '../src/email';
import fixture from '../../docs/fixtures/snapshot.sample.json';

export const E = env as unknown as Env;
export const ORIGIN = 'https://faredrop.test';

export function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.method && init.method !== 'GET' && !headers.has('origin')) headers.set('origin', ORIGIN);
  return worker.fetch(new Request(ORIGIN + path, { ...init, headers }), E);
}

export async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function postSnapshot(snap: unknown, opts: { key?: string; ts?: number; tamper?: boolean } = {}) {
  const body = await gzip(JSON.stringify(snap));
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const sig = await hmacHex(opts.key ?? 'test-ingest-key', concat(utf8(ts + '.'), body));
  if (opts.tamper) body[body.length - 1] ^= 1;
  return call('/internal/ingest', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/gzip', 'x-faredrop-timestamp': ts, 'x-faredrop-signature': sig },
  });
}

/** The sample fixture with fresh times, so status rules see it as current. */
export function sample(runId = 'gf-test-1') {
  const s = structuredClone(fixture) as typeof fixture;
  s.run_id = runId;
  return s;
}

export const outbox: Message[] = [];
setSender(async (_env, msg) => { outbox.push(msg); });

export function lastCode(to: string): string {
  const m = [...outbox].reverse().find((x) => x.to === to);
  const code = m?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error('no code sent to ' + to);
  return code;
}

export async function signIn(email: string): Promise<string> {
  await call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email, consent: true }), headers: { 'cf-connecting-ip': '10.0.0.' + Math.floor(Math.random() * 250) } });
  const r = await call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email, code: lastCode(email) }) });
  const c = r.headers.get('set-cookie') ?? '';
  return c.split(';')[0]!;
}
