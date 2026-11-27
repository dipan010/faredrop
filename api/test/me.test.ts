import { describe, expect, it } from 'vitest';
import { signLink } from '../src/links';
import { E, call, outbox, postSnapshot, sample, signIn } from './helpers';

const put = (cookie: string, body: unknown) =>
  call('/api/me/prefs', { method: 'PUT', body: JSON.stringify(body), headers: { cookie } });

describe('preferences', () => {
  it('Free gets 1 city (Goa = 2 airports counts once), Plus up to 5', async () => {
    const c = await signIn('prefs@example.com');
    expect((await put(c, { origins: ['GOI', 'GOX'] })).status).toBe(200);
    expect((await put(c, { origins: ['BOM', 'BLR'] })).status).toBe(400);
    expect((await put(c, { origins: ['DEL'] })).status).toBe(400); // 14 Nov city: not in the product
    expect((await put(c, { instant_email: true })).status).toBe(400); // Plus only
    await E.DB.prepare("UPDATE users SET plan = 'plus' WHERE email = 'prefs@example.com'").run();
    expect((await put(c, { origins: ['BOM', 'BLR', 'GOI', 'GOX', 'CCU', 'HYD'] })).status).toBe(200);
    expect((await put(c, { origins: ['BOM', 'BLR', 'GOI', 'CCU', 'HYD', 'MAA'] })).status).toBe(400);
    const ok = await put(c, { regions: ['sea', 'gulf'], nights_min: 3, nights_max: 10, instant_email: true, quiet_start: null });
    expect(await ok.json()).toMatchObject({ regions: ['sea', 'gulf'], nights_min: 3, instant_email: true, quiet_start: null });
    for (const bad of [{ regions: ['moon'] }, { nights_min: 12, nights_max: 5 }, { nights_max: 40 }, { quiet_end: '25:00' }, { weekly_digest: 'yes' }]) {
      expect((await put(c, bad)).status).toBe(400);
    }
  });
});

describe('export and delete', () => {
  it('exports the account, then deletes every row of it', async () => {
    await postSnapshot(sample('gf-me-1'));
    const c = await signIn('gone@example.com');
    const uid = (await E.DB.prepare("SELECT id FROM users WHERE email = 'gone@example.com'").first<{ id: string }>())!.id;
    const now = '2026-11-28T00:00:00Z';
    await E.DB.batch([
      E.DB.prepare('INSERT INTO saved (user_id, deal_id, saved_at, price_at_save) VALUES (?, ?, ?, 1)').bind(uid, 'BOM-SGN-2027-04-05-2027-04-11', now),
      E.DB.prepare('INSERT INTO hidden (user_id, deal_id, hidden_at) VALUES (?, ?, ?)').bind(uid, 'GOX-BKK-2026-12-03-2026-12-22', now),
      E.DB.prepare("INSERT INTO watches (id, user_id, origin, destination, target, created_at) VALUES ('w1', ?, 'BOM', 'LON', 50000, ?)").bind(uid, now),
      E.DB.prepare("INSERT INTO feedback (user_id, deal_id, verdict, at) VALUES (?, 'x', 'good', ?)").bind(uid, now),
      E.DB.prepare("INSERT INTO alerts_sent (user_id, deal_id, kind, sent_at, price) VALUES (?, 'x', 'instant', ?, 1)").bind(uid, now),
      E.DB.prepare("INSERT INTO payments (id, user_id, amount_paise, status, invoice_no, at) VALUES ('p1', ?, 9900, 'paid', 'INV-1', ?)").bind(uid, now),
    ]);
    const ex = await call('/api/me/export', { headers: { cookie: c } });
    const data = await ex.json<Record<string, unknown[]>>();
    expect(data.saved).toHaveLength(1);
    expect(data.watches).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('token_hash');

    expect((await call('/api/me/delete', { method: 'POST', body: '{}', headers: { cookie: c } })).status).toBe(400);
    const del = await call('/api/me/delete', { method: 'POST', body: JSON.stringify({ confirm: 'DELETE' }), headers: { cookie: c } });
    expect(del.status).toBe(200);
    for (const t of ['users', 'prefs', 'saved', 'hidden', 'watches', 'feedback', 'alerts_sent', 'sessions']) {
      const col = t === 'users' ? 'id' : 'user_id';
      expect(await E.DB.prepare(`SELECT count(*) AS n FROM ${t} WHERE ${col} = ?`).bind(uid).first('n'), t).toBe(0);
    }
    expect(await E.DB.prepare("SELECT count(*) AS n FROM auth_codes WHERE email = 'gone@example.com'").first('n')).toBe(0);
    expect(await E.DB.prepare("SELECT user_id, amount_paise, invoice_no FROM payments WHERE id = 'p1'").first())
      .toEqual({ user_id: null, amount_paise: 9900, invoice_no: 'INV-1' });
    expect(outbox.some((m) => m.to === 'gone@example.com' && /deleted/.test(m.subject))).toBe(true);
    expect((await call('/api/me', { headers: { cookie: c } })).status).toBe(401);
  });

  it('D1 enforces ON DELETE CASCADE too', async () => {
    await signIn('cascade@example.com');
    const uid = (await E.DB.prepare("SELECT id FROM users WHERE email = 'cascade@example.com'").first<{ id: string }>())!.id;
    await E.DB.prepare('DELETE FROM users WHERE id = ?').bind(uid).run();
    expect(await E.DB.prepare('SELECT count(*) AS n FROM prefs WHERE user_id = ?').bind(uid).first('n')).toBe(0);
  });
});

describe('unsubscribe links', () => {
  it('GET only shows a page; one-click POST unsubscribes without a session', async () => {
    await signIn('unsub@example.com');
    const uid = (await E.DB.prepare("SELECT id FROM users WHERE email = 'unsub@example.com'").first<{ id: string }>())!.id;
    const token = await signLink('test-link-key', { userId: uid, purpose: 'unsub', subject: 'all' });
    const flags = () => E.DB.prepare('SELECT instant_email, weekly_digest, paused_until FROM prefs WHERE user_id = ?').bind(uid).first();
    const g = await call('/u/' + token);
    expect(g.status).toBe(200);
    expect(await flags()).toMatchObject({ weekly_digest: 1 });
    const p = await call('/u/' + token, {
      method: 'POST', body: 'List-Unsubscribe=One-Click',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://mail.example' },
    });
    expect(p.status).toBe(200);
    expect(await flags()).toMatchObject({ weekly_digest: 0, instant_email: 0 });
    await call('/u/' + token, { method: 'POST', body: 'action=pause', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect((await flags() as { paused_until: string | null }).paused_until).toMatch(/^\d{4}-/);
  });

  it('refuses forged, expired and wrong-purpose tokens', async () => {
    const good = await signLink('test-link-key', { userId: 'u1', purpose: 'unsub', subject: 'all' });
    const forged = good.slice(0, -1) + (good.endsWith('0') ? '1' : '0');
    const old = await signLink('test-link-key', { userId: 'u1', purpose: 'unsub', subject: 'all' }, Date.now() - 400 * 86400e3);
    const fb = await signLink('test-link-key', { userId: 'u1', purpose: 'fb', subject: 'x' });
    const pipe = await signLink('test-link-key', { userId: 'u1|unsub', purpose: 'unsub', subject: 'a|b' });
    for (const t of [forged, old, fb]) expect((await call('/u/' + t, { method: 'POST', body: '' })).status).toBe(400);
    expect((await call('/u/' + pipe, { method: 'POST', body: '' })).status).toBe(200); // encoded, still one user id
  });
});
