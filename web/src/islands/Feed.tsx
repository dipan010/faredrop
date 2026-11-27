// P2 Deals feed (island). Reads /deals.json in the browser so the states
// sheet's cases are real: skeletons while loading, the last copy with an
// error banner when a refresh fails, the data-is-behind banner from the
// snapshot's pipeline block. "Not interested" and Undo are local state
// only (no account yet, plan phase 2 step 1); Save says sign-in is coming.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { SnapshotDeal, SortKey, TripFilter } from '../data/types';
import { clockFor } from '../data/clock';
import { loadSnapshot, type Loaded } from '../data/load';
import { destCity, originCity } from '../data/places';
import { filterDeals, PAGE_SIZE } from '../data/query';
import { age, isBehind, timeIST } from '../data/format';
import DealCard from '../components/DealCard';
import { ToggleChip } from '../components/Chips';
import { Select } from '../components/Fields';
import { Banner, EmptyState, Skeleton } from '../components/Feedback';
import Toast from '../components/Toast';
import { usePhone } from './useMedia';
import { SOON } from './soon';

const CITIES: { value: string; label: string }[] = [
  { value: 'BOM', label: 'Mumbai' },
  { value: 'BLR', label: 'Bengaluru' },
  { value: 'GOA', label: 'Goa' },
  { value: 'CCU', label: 'Kolkata' },
  { value: 'HYD', label: 'Hyderabad' },
  { value: 'MAA', label: 'Chennai' },
  { value: 'COK', label: 'Kochi' },
];
const TRIPS = [
  { value: 'any', label: 'Any length' },
  { value: 'short', label: 'Short break (2–5 nights)' },
  { value: 'week', label: 'A week or so' },
  { value: 'long', label: 'Long holiday (2 weeks+)' },
];
const SORTS = [
  { value: 'saving', label: 'Biggest saving' },
  { value: 'price', label: 'Lowest price' },
  { value: 'soon', label: 'Soonest departure' },
];

type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; data: Loaded };

/** One card per group (LLD §2.3 group_id): the biggest saving leads, the
 *  group's other dates become its "also this cheap on" chips. */
function grouped(deals: SnapshotDeal[]) {
  const byGroup = new Map<string, SnapshotDeal[]>();
  for (const d of deals) byGroup.set(d.group_id, [...(byGroup.get(d.group_id) ?? []), d]);
  const lead = new Set<string>();
  for (const g of byGroup.values()) lead.add([...g].sort((a, b) => b.saving_pct - a.saving_pct)[0]!.deal_id);
  return {
    leaders: deals.filter((d) => lead.has(d.deal_id)),
    siblings: (d: SnapshotDeal) =>
      (byGroup.get(d.group_id) ?? [])
        .filter((s) => s.deal_id !== d.deal_id)
        .sort((a, b) => a.depart_date.localeCompare(b.depart_date))
        .map((s) => ({ depart_date: s.depart_date, return_date: s.return_date, href: `/deals/${s.deal_id}` })),
  };
}

export default function Feed() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [city, setCity] = useState('all');
  const [trip, setTrip] = useState<TripFilter>('any');
  const [sort, setSort] = useState<SortKey>('saving');
  const [hidden, setHidden] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [toast, setToast] = useState<'undo' | 'soon' | null>(null);
  const [online, setOnline] = useState(true);
  const phone = usePhone();

  const load = () => {
    setState({ kind: 'loading' });
    loadSnapshot().then((data) => setState({ kind: 'ready', data }), () => setState({ kind: 'failed' }));
  };
  useEffect(() => {
    load();
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);

  const view = useMemo(() => {
    if (state.kind !== 'ready') return null;
    const snap = state.data.snap;
    const now = clockFor(snap);
    // Phone has no Trip or Sort: biggest saving first (spec P2 item 3).
    const all = filterDeals(snap.deals, { city, trip: phone ? 'any' : trip, sort: phone ? 'saving' : sort });
    const g = grouped(all);
    const shown = g.leaders.filter((d) => !hidden.includes(d.group_id));
    const live = grouped(filterDeals(snap.deals)).leaders;
    return { snap, now, g, shown, live, behind: isBehind(snap.pipeline.last_gf_at, all, now) };
  }, [state, city, trip, sort, hidden, phone]);

  const clear = () => { setCity('all'); setTrip('any'); setHidden([]); setLimit(PAGE_SIZE); };
  const hide = (d: SnapshotDeal) => { setHidden([...hidden, d.group_id]); setToast('undo'); };
  const lastHidden = view && hidden.length
    ? view.snap.deals.find((d) => d.group_id === hidden[hidden.length - 1])
    : null;

  const intro = (count: number | null) => (
    <section class="fd-feed__intro">
      <div class="fd-stack-8" style="max-width: 680px">
        <h1 class="fd-h1">{count == null ? 'International fares well under their usual price' : `${count} international fare${count === 1 ? '' : 's'} well under their usual price`}</h1>
        <p class="fd-muted">Every fare here was priced twice before we showed it to you.</p>
      </div>
    </section>
  );

  const filters = (
    <section aria-label="Filters" class={'fd-feed__filters' + (phone ? ' fd-feed__filters--phone' : '')}>
      <div role="group" aria-label="Departure city" class="fd-chips fd-feed__cities">
        <ToggleChip label={phone ? 'All' : 'All cities'} pressed={city === 'all'} size={phone ? 40 : 40} onToggle={() => { setCity('all'); setLimit(PAGE_SIZE); }} />
        {CITIES.map((c) => (
          <ToggleChip label={c.label} pressed={city === c.value} onToggle={() => { setCity(c.value); setLimit(PAGE_SIZE); }} />
        ))}
      </div>
      {!phone && (
        <>
          <span class="fd-feed__rule" aria-hidden="true" />
          <Select label="Trip" inline size={40} value={trip} options={TRIPS} onChange={(v) => { setTrip(v as TripFilter); setLimit(PAGE_SIZE); }} />
          <span class="fd-feed__sort"><Select label="Sort" inline size={40} value={sort} options={SORTS} onChange={(v) => setSort(v as SortKey)} /></span>
        </>
      )}
    </section>
  );

  if (state.kind === 'loading') {
    return (
      <div class="fd-feed">
        {intro(null)}
        {filters}
        <Skeleton count={3} />
      </div>
    );
  }
  if (state.kind === 'failed') {
    return (
      <div class="fd-feed">
        <EmptyState
          solid
          title="We couldn't load deals"
          body="Check your connection and try again. Nothing is lost: deals are kept for days."
          action={{ label: 'Try again', onClick: load }}
        />
      </div>
    );
  }

  const v = view!;
  const fetched = timeIST(state.data.fetchedAt);
  const page = v.shown.slice(0, limit);
  const lastCheck = v.snap.pipeline.last_gf_at;

  return (
    <div class="fd-feed">
      {state.data.fromCache && (phone && !online
        ? <Banner tone="offline" body={`You're offline · last update ${fetched}`} action={{ label: 'Retry', onClick: load }} />
        : <Banner tone="error" title="We couldn't refresh deals" body={`Showing what we had at ${fetched} today. Check prices before booking.`} action={{ label: 'Try again', onClick: load }} />)}
      {intro(v.live.length - hidden.length)}
      {filters}
      {v.behind && (
        <div class="fd-feed__behind">
          <Banner tone="warn" body={<>Prices below were last checked <strong>{lastCheck ? `${age(lastCheck, v.now)} ago` : 'a while ago'}</strong>. We're catching up; check the price before you book.</>} />
        </div>
      )}
      {toast === 'undo' && lastHidden && (
        <Toast
          message={`Hidden ${originCity(lastHidden.origin)} → ${destCity(lastHidden.destination)}. We'll show you fewer trips like it.`}
          action={{ label: 'Undo', onClick: () => { setHidden(hidden.slice(0, -1)); setToast(null); } }}
        />
      )}
      {toast === 'soon' && <Toast message={SOON.save} small timeout={5000} onDone={() => setToast(null)} />}

      {phone && v.shown.length > 0 && (
        <p class="fd-feed__count">{v.shown.length} deal{v.shown.length === 1 ? '' : 's'} · biggest saving first</p>
      )}

      {v.shown.length === 0 ? (
        <EmptyState
          title="No deals match right now"
          body="Try another city or trip length. We'll message you the moment something fits."
          action={{ label: 'Clear filters', onClick: clear, kind: 'outline' }}
        />
      ) : phone ? (
        <ul class="fd-feed__rows" role="list">
          {page.map((d) => {
            const k = v.g.siblings(d).length;
            return <li><DealCard deal={d} variant="compact" now={v.now} extraDates={k} /></li>;
          })}
        </ul>
      ) : (
        <section class="fd-feed__grid" aria-label="Deals">
          {page.map((d) => (
            <DealCard
              deal={d}
              now={v.now}
              group={v.g.siblings(d)}
              onToggleSave={() => setToast('soon')}
              onHide={() => hide(d)}
              headingLevel={2}
            />
          ))}
        </section>
      )}

      {v.shown.length > limit && (
        <div class="fd-feed__more">
          <span class="fd-muted">Showing {limit} of {v.shown.length} deals</span>
          <button type="button" class="fd-btn fd-btn--outline fd-btn--44" onClick={() => setLimit(limit + PAGE_SIZE)}>Show more deals</button>
        </div>
      )}

      <p class="fd-small fd-feed__foot">Prices are for one adult, return, economy, with at most one stop. Fares change fast and you book directly with the airline or travel site; faredrop never takes your payment for flights.</p>
    </div>
  );
}

