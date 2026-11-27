// Landing "Fares we caught recently" (P1 item 4, G43 decided). Reads
// /deals.json: skeletons while loading; if it can't load, the section
// hides itself, so the page never shows an empty grid.
import { useEffect, useState } from 'preact/hooks';
import type { SnapshotDeal } from '../data/types';
import { clockFor } from '../data/clock';
import { loadSnapshot } from '../data/load';
import { recentDeals } from '../data/recent';
import DealCard from '../components/DealCard';
import { Skeleton } from '../components/Feedback';

export default function RecentDeals() {
  const [deals, setDeals] = useState<SnapshotDeal[] | null | 'failed'>(null);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    loadSnapshot().then(({ snap }) => {
      const n = clockFor(snap);
      setNow(n);
      const r = recentDeals(snap.deals, n);
      setDeals(r.length ? r : 'failed');
    }, () => setDeals('failed'));
  }, []);

  useEffect(() => {
    if (deals === 'failed') document.getElementById('deals')?.setAttribute('hidden', '');
  }, [deals]);

  if (deals === 'failed') return null;
  if (deals == null) return <Skeleton shape="block" count={4} />;
  return (
    <ul class="fd-grid-260" role="list" style="list-style: none; margin: 0; padding: 0">
      {deals.map((d) => (
        <li>
          {d.status === 'ended'
            ? <DealCard deal={d} variant="mini" now={now} />
            : <a href={`/deals/${d.deal_id}`} class="fd-recent__link"><DealCard deal={d} variant="mini" now={now} /></a>}
        </li>
      ))}
    </ul>
  );
}
