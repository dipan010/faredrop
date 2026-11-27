// Decide whether site.yml redeploys (phase 3 decision, owner 2026-11-28:
// redeploy only when the deals change, plus once a day, to stay well under
// Cloudflare Pages' 500 builds a month).
//   node scripts/should-deploy.mjs <new snapshot.json> <live site URL>
// Prints "deploy=true|false" and "reason=..." lines for $GITHUB_OUTPUT.
import { readFileSync } from 'node:fs';

const DAILY_HOURS = 20; // a run lands every hour; 20 h keeps "once a day" from drifting
const [snapPath, site] = process.argv.slice(2);
const next = JSON.parse(readFileSync(snapPath, 'utf8'));

/** What a visitor would see change: the deals, their prices, statuses, groups. */
export function dealsKey(s) {
  return JSON.stringify(
    s.deals.map((d) => [d.deal_id, d.price, d.status, d.group_id, d.usual, d.owner_verdict ?? null]).sort(),
  );
}

function out(deploy, reason) {
  console.log(`deploy=${deploy}`);
  console.log(`reason=${reason}`);
}

let live = null;
try {
  const r = await fetch(new URL('/deals.json', site), { headers: { 'cache-control': 'no-cache' } });
  if (r.ok) live = await r.json();
} catch {
  live = null;
}
if (!live?.deals) out(true, 'live site has no readable deals.json');
else if (dealsKey(live) !== dealsKey(next)) out(true, 'deals changed');
else if (Date.parse(next.generated_at) - Date.parse(live.generated_at) > DAILY_HOURS * 3600e3) out(true, 'daily refresh');
else out(false, 'no change');
