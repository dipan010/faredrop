// Daily clean-up (docs/lld.md 11).
import { nowIso } from './http';

export async function cleanup(db: D1Database, now = Date.now()): Promise<void> {
  const days = (n: number) => nowIso(now - n * 86400e3);
  await db.batch([
    db.prepare('DELETE FROM auth_codes WHERE created_at < ?').bind(days(1)),
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowIso(now)),
    db.prepare('DELETE FROM rate WHERE window_start < ?').bind(days(1)),
    db.prepare("DELETE FROM deals WHERE status = 'ended' AND checked_at < ?").bind(days(90)),
    db.prepare('DELETE FROM alerts_sent WHERE sent_at < ?').bind(days(180)),
  ]);
}
