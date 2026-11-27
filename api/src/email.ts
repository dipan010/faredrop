// Email sending, behind one function so tests capture messages and the
// provider can change (still an owner decision; Resend is the HLD's
// assumption). Never logs message bodies, codes or keys.
import type { Env } from './env';

export interface Message {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}
export type Sender = (env: Env, msg: Message) => Promise<void>;

export const resend: Sender = async (env, msg) => {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) throw new Error('email is not configured');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.EMAIL_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html, headers: msg.headers }),
  });
  if (!r.ok) throw new Error(`email provider answered ${r.status}`);
};

let current: Sender = resend;
/** Tests swap the sender; production uses Resend. */
export function setSender(s: Sender | null): void {
  current = s ?? resend;
}
export function send(env: Env, msg: Message): Promise<void> {
  return current(env, msg);
}
