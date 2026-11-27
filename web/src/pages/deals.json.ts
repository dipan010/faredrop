// Phase 2: /deals.json is the sample fixture. Phase 4 replaces it with the
// real export (LLD §3), same shape.
import { sample } from '../data/fixture';

export const prerender = true;
export function GET() {
  return new Response(JSON.stringify(sample), { headers: { 'content-type': 'application/json' } });
}
