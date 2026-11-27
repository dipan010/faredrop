// After a build from an external snapshot (FAREDROP_SNAPSHOT), check that
// the site serves that snapshot and has a page, a shared page and a preview
// PNG for each deal. Used by check.yml; site.yml runs it before deploying.
//   node scripts/check-deploy-build.mjs <dist> <snapshot.json>
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [dist, snapPath] = process.argv.slice(2);
const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
const errors = [];
const served = JSON.parse(readFileSync(join(dist, 'deals.json'), 'utf8'));
if (served.run_id !== snap.run_id || served.deals.length !== snap.deals.length) errors.push('dist/deals.json is not the given snapshot');
for (const d of snap.deals) {
  for (const p of [`deals/${d.deal_id}/index.html`, `d/${d.deal_id}/index.html`]) {
    if (!existsSync(join(dist, p))) errors.push(`missing ${p}`);
  }
  if (d.status !== 'ended') {
    const png = join(dist, 'og', `${d.deal_id}.png`);
    if (!existsSync(png) || readFileSync(png).subarray(1, 4).toString() !== 'PNG') errors.push(`missing or bad og/${d.deal_id}.png`);
  }
}
const shared = snap.deals.find((d) => d.status !== 'ended');
if (shared) {
  const html = readFileSync(join(dist, 'd', shared.deal_id, 'index.html'), 'utf8');
  if (!/property="og:image" content="https?:\/\/[^"]+\/og\/[^"]+\.png"/.test(html)) errors.push('shared page og:image is not an absolute PNG URL');
  if (!html.includes('data-checked-at')) errors.push('shared page has no data-checked-at for the live clock');
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`deploy build ok: ${snap.deals.length} deals, run ${snap.run_id}`);
