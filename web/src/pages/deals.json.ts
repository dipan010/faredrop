// /deals.json: the snapshot the pages were built from (the real export on
// deploys, the sample fixture otherwise). The feed and the landing's recent
// deals fetch it in the browser.
import { snapshot } from '../data/source';

export const prerender = true;
export function GET() {
  // The ops counts (G26) are for the owner's ops page, not the public file.
  const { ops: _ops, ...pub } = snapshot;
  return new Response(JSON.stringify(pub), { headers: { 'content-type': 'application/json' } });
}
