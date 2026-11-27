import { describe, expect, it } from 'vitest';
import { E, call, lastCode, outbox } from './helpers';

const start = (email: string, extra: Record<string, unknown> = {}, ip = '10.1.1.1') =>
  call('/api/auth/start', { method: 'POST', body: JSON.stringify({ email, ...extra }), headers: { 'cf-connecting-ip': ip } });
const verify = (email: string, code: string) =>
  call('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email, code }) });

describe('sign-in', () => {
  it('answers the same whether or not an account exists, and makes none without consent', async () => {
    const a = await start('nobody@example.com', {}, '10.1.0.1');
    const b = await start('new@example.com', { consent: true }, '10.1.0.2');
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual(await b.json());
    expect(outbox.some((m) => m.to === 'nobody@example.com')).toBe(false);
    expect(await E.DB.prepare("SELECT count(*) AS n FROM users WHERE email = 'nobody@example.com'").first('n')).toBe(0);
  });

  it('stores only a hash of the code, normalises the email, and signs in', async () => {
    await start('  Mixed.Case@Example.com ', { consent: true }, '10.1.0.3');
    const code = lastCode('mixed.case@example.com');
    const row = await E.DB.prepare("SELECT code_hash FROM auth_codes WHERE email = 'mixed.case@example.com'").first<{ code_hash: string }>();
    expect(row?.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.code_hash).not.toContain(code);
    const r = await verify('MIXED.case@example.com', code);
    expect(r.status).toBe(200);
    const cookie = r.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^fd_session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/);
    const me = await call('/api/me', { headers: { cookie: cookie.split(';')[0]! } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ email: 'mixed.case@example.com', plan: 'free' });
    expect(await E.DB.prepare("SELECT count(*) AS n FROM auth_codes WHERE email = 'mixed.case@example.com'").first('n')).toBe(0);
  });

  it('allows 5 wrong tries per code, then refuses even the right one', async () => {
    await start('tries@example.com', { consent: true }, '10.1.0.4');
    const code = lastCode('tries@example.com');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await verify('tries@example.com', wrong)).status).toBe(400);
    expect((await verify('tries@example.com', code)).status).toBe(400);
  });

  it('refuses an expired code', async () => {
    await start('late@example.com', { consent: true }, '10.1.0.5');
    const code = lastCode('late@example.com');
    await E.DB.prepare("UPDATE auth_codes SET expires_at = '2000-01-01T00:00:00Z' WHERE email = 'late@example.com'").run();
    expect((await verify('late@example.com', code)).status).toBe(400);
  });

  it('limits codes to 3 per email per 15 minutes, silently', async () => {
    const before = outbox.filter((m) => m.to === 'limit@example.com').length;
    for (let i = 0; i < 5; i++) expect((await start('limit@example.com', { consent: true }, `10.2.0.${i}`)).status).toBe(200);
    expect(outbox.filter((m) => m.to === 'limit@example.com').length - before).toBe(3);
  });

  it('limits 20 starts per IP per hour, silently', async () => {
    for (let i = 0; i < 22; i++) await start(`ip${i}@example.com`, { consent: true }, '10.3.0.1');
    expect(outbox.filter((m) => /^ip(20|21)@/.test(m.to))).toHaveLength(0);
    expect(outbox.filter((m) => /^ip19@/.test(m.to))).toHaveLength(1);
  });

  it('refuses cross-site writes and signs out', async () => {
    const r = await call('/api/auth/start', { method: 'POST', body: '{}', headers: { origin: 'https://evil.example' } });
    expect(r.status).toBe(403);
    await start('out@example.com', { consent: true }, '10.1.0.6');
    const c = (await verify('out@example.com', lastCode('out@example.com'))).headers.get('set-cookie')!.split(';')[0]!;
    const out = await call('/api/auth/logout', { method: 'POST', headers: { cookie: c } });
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await call('/api/me', { headers: { cookie: c } })).status).toBe(401);
  });
});
