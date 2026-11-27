// Deal page actions (P3 aside and phone bars). No accounts in phase 2:
// Save explains that sign-in is coming (G54); Share copies /d/:deal_id.
import { useState } from 'preact/hooks';
import type { SnapshotDeal } from '../data/types';
import BookingPanel from '../components/BookingPanel';
import Toast from '../components/Toast';
import { Bookmark, Share } from '../components/icons';
import { bookingUrl } from '../data/format';
import { SOON } from './soon';

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
const shareUrl = (id: string) => `${location.origin}/d/${id}`;

/** Desktop aside: "Book this fare" + panel, then Save / Share. */
export function DealAside({ deal }: { deal: SnapshotDeal }) {
  const [copied, setCopied] = useState(false);
  const [soon, setSoon] = useState(false);
  return (
    <>
      <BookingPanel deal={deal} compareHref={bookingUrl(deal)} />
      <div class="fd-pair">
        <button type="button" class="fd-toggle-save" aria-pressed="false" onClick={() => setSoon(true)}>Save</button>
        <button type="button" class="fd-toggle-save" onClick={async () => setCopied(await copy(shareUrl(deal.deal_id)))}>{copied ? 'Link copied' : 'Share'}</button>
      </div>
      <span role="status" class="visually-hidden">{copied ? 'Link copied' : ''}</span>
      {soon && <Toast small message={SOON.save} timeout={5000} onDone={() => setSoon(false)} />}
    </>
  );
}

/** Phone top bar's share icon, with "Link copied. Paste it into any chat." */
export function PhoneShareButton({ dealId }: { dealId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button type="button" class="fd-icon-btn" aria-label="Share" onClick={async () => setCopied(await copy(shareUrl(dealId)))}><Share /></button>
      {copied && (
        <div class="fd-phone-toast"><Toast small message="Link copied. Paste it into any chat." timeout={4000} onDone={() => setCopied(false)} /></div>
      )}
    </>
  );
}

/** Phone sticky bar: save bookmark + "Book for ₹x" opening the sheet. */
export function PhoneBookBar({ deal }: { deal: SnapshotDeal }) {
  const [soon, setSoon] = useState(false);
  return (
    <>
      {soon && <div class="fd-phone-toast fd-phone-toast--bottom"><Toast small message={SOON.save} timeout={5000} onDone={() => setSoon(false)} /></div>}
      <button type="button" class="fd-save-btn fd-save-btn--52" aria-pressed="false" aria-label="Save this deal" onClick={() => setSoon(true)}><Bookmark /></button>
      <BookingPanel deal={deal} variant="sheet" compareHref={bookingUrl(deal)} />
    </>
  );
}
