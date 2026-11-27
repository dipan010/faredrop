// P5 shared deal: the "Copy link" button and the join form (aside).
// After "Get free alerts" there is no sign-in yet (phase 6), so the form
// goes to /signin with the city and email filled in (G14's route).
import { useState } from 'preact/hooks';

export function CopyLink({ dealId }: { dealId: string }) {
  const [copied, setCopied] = useState(false);
  const go = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/d/${dealId}`); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <>
      <button type="button" class="fd-btn fd-btn--outline-soft fd-btn--52" onClick={go}>{copied ? 'Link copied' : 'Copy link'}</button>
      <span role="status" class="visually-hidden">{copied ? 'Link copied' : ''}</span>
    </>
  );
}
