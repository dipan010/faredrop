// Deal-page wording built from the data (spec P3 items 6–8, with the owner's
// 2026-11-19 decision G44 for the fifth check). Pure: the page and the
// tests both call it.
import type { SnapshotDeal } from './types';
import { inr, pct } from './format';
import { destCity, originCity } from './places';
import { rangeVariant, type RangeVariant } from '../components/PriceRangeBar';

export function variantOf(d: SnapshotDeal): RangeVariant {
  return rangeVariant(d.usual, d.range_low, d.range_high);
}

/** Cap of the broken scale, shown in its sub-line (G6/G46: the bar's max). */
export function brokenCap(usual: number): number {
  return Math.ceil((usual * 1.1) / 5000) * 5000;
}

export function priceSection(d: SnapshotDeal): { title: string; sub: string; note: string | null } {
  const v = variantOf(d);
  if (v === 'range') {
    return { title: 'Where this price sits', sub: "What this trip normally costs on these dates, and where today's fare lands.", note: null };
  }
  if (v === 'broken') {
    return {
      title: 'Where this price sits',
      sub: `The normal range for these dates is unusually wide, so the scale is cut at ${inr(brokenCap(d.usual!))}.`,
      note: 'The top of the range comes from long trips with several airlines. We judge this fare against the usual price and the cheapest normal fare, not the top.',
    };
  }
  return {
    title: 'How it compares',
    sub: 'We know the usual price for these dates but not the full range, so this is a straight comparison.',
    note: 'Prices can differ a little between sites, and a signed-in browser sometimes shows a lower one. If you see a different price, tell us from the booking panel.',
  };
}

export function checks(d: SnapshotDeal): { title: string; detail: string }[] {
  const v = variantOf(d);
  const usual = d.usual ?? d.price + d.saving;
  const about = d.usual_is_estimate ? 'about ' : '';
  const first =
    v === 'range'
      ? `Normal fares for these dates run ${inr(d.range_low!)}–${inr(d.range_high!).slice(1)}. This is ${inr(d.range_low! - d.price)} below even the cheapest of those.`
      : v === 'broken'
        ? `The usual price for these dates is ${inr(usual)}. This is also below the cheapest normal fare, ${inr(d.range_low!)}.`
        : `The usual price for these dates is ${about}${inr(usual)}.`;
  const via = d.via?.length ? d.via.map(destCity).join(' and ') : null;
  const stop =
    d.stops === 0
      ? { title: 'Non-stop both ways', detail: 'We never show deals with more than one stop.' }
      : { title: via ? `One stop, in ${via}` : 'One stop', detail: 'Allowed: we never show deals with more than one stop.' };
  const out = [
    { title: `${pct(d.saving_pct)}% under what this trip usually costs`, detail: first },
    { title: `You save ${inr(d.saving)}`, detail: v === 'range' ? `Against the usual ${inr(usual)}, for one adult, return.` : 'For one adult, return.' },
  ];
  if (d.stops != null) out.push(stop);
  out.push(
    { title: 'A real, bookable fare', detail: 'Priced on a public flight search from India, not a foreign reseller.' },
    { title: 'Confirmed on a second check', detail: 'We price every fare twice, at different times, before we tell anyone.' },
  );
  return out;
}

/** "Why we sent it". Public visitors don't get "Sent to you because…"
 *  (G8): that needs the signed-in user's cities. */
export function timeline(d: SnapshotDeal): { when: string; title: string; detail: string }[] {
  return [
    { when: 'Day 1', title: 'Spotted', detail: `A ${originCity(d.origin)} to ${destCity(d.destination)} fare looked low.` },
    {
      when: 'Day 1',
      title: 'Compared',
      detail: variantOf(d) === 'none' ? 'Measured against the usual price for these dates.' : 'Measured against what these dates normally cost.',
    },
    { when: 'Day 1', title: 'Re-checked', detail: 'Priced again to make sure it is real.' },
  ];
}

/** "About the stop" from `via` alone (G8): no partner-airline sentence. */
export function aboutStop(d: SnapshotDeal): string | null {
  if (d.stops !== 1 || !d.via?.length) return null;
  return `You change planes in ${d.via.map(destCity).join(' and ')} both ways. Check the connection time on the booking page before you pay.`;
}
