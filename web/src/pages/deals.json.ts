// /deals.json: the snapshot the pages were built from (the real export on
// deploys, the sample fixture otherwise). The feed and the landing's recent
// deals fetch it in the browser.
import { snapshot } from '../data/source';

export const prerender = true;
export function GET() {
  return new Response(JSON.stringify(snapshot), { headers: { 'content-type': 'application/json' } });
}
