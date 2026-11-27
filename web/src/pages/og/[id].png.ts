// P6 link preview as a 1200 x 630 PNG (gap G56), rendered at build time
// from the same design as /og/:id/ with satori (layout -> SVG) and resvg
// (SVG -> PNG). Both are free, MIT/MPL npm packages that run in Node; no
// browser or service. Fonts are the site's own self-hosted files (woff, as
// satori can't read woff2).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { dateRange, destCity, inr, originCity, pct, stopsShort } from '../../data';
import type { SnapshotDeal } from '../../data/types';
import { siteSource } from '../../data/source';

export const prerender = true;

export async function getStaticPaths() {
  const snap = await siteSource().snapshot();
  return snap.deals.filter((d) => d.status !== 'ended').map((d) => ({ params: { id: d.deal_id } }));
}

const require = createRequire(import.meta.url);
const font = (pkg: string, file: string) => readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`));
let fonts: { name: string; data: Buffer; weight: 400 | 700; style: 'normal' }[] | null = null;
function loadFonts() {
  fonts ??= [
    { name: 'Inter', data: font('inter', 'inter-latin-400-normal.woff'), weight: 400, style: 'normal' },
    { name: 'Inter', data: font('inter', 'inter-latin-700-normal.woff'), weight: 700, style: 'normal' },
    { name: 'Space Grotesk', data: font('space-grotesk', 'space-grotesk-latin-700-normal.woff'), weight: 700, style: 'normal' },
  ];
  return fonts;
}

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node => ({
  type,
  props: { style, children: children.length === 1 ? children[0] : children },
});
const svg = (w: number, inner: Node[], viewBox: string): Node => ({
  type: 'svg',
  props: { width: w, height: w, viewBox, children: inner },
});
const path = (d: string, stroke: string, width: number): Node => ({
  type: 'path',
  props: { d, stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' },
});

// Neither self-hosted font has a rupee glyph (the site falls back to system
// fonts for it), so the preview draws one: Lucide's indian-rupee icon (ISC).
const rupee = (size: number, color: string, stroke: number): Node => ({
  type: 'svg',
  props: {
    width: size, height: size, viewBox: '0 0 24 24', style: { marginRight: Math.round(size * 0.04) },
    children: [path('M6 3h12M6 8h12M6 13l8.5 8M6 13h3M9 13c6.667 0 6.667-10 0-10', color, stroke)],
  },
});
const amount = (n: number) => inr(n).replace('₹', '');

export function previewTree(d: SnapshotDeal): Node {
  const meta = [dateRange(d.depart_date, d.return_date), stopsShort(d.stops), 'return'].filter(Boolean).join(' · ');
  const logo = svg(44, [
    { type: 'rect', props: { fill: '#F6F5F1', width: 28, height: 28, rx: 7 } },
    path('M8 9h12M8 14h8M8 19h4', '#15171C', 2.2),
    path('M20 15v6m0 0-2.5-2.5M20 21l2.5-2.5', '#C2410C', 2),
  ], '0 0 28 28');
  const arrow = svg(30, [path('M4 12h16m0 0-6-6m6 6-6 6', '#C9CBD0', 2)], '0 0 24 24');
  // Sized inner box rather than root padding: satori adds padding outside
  // the root's width here, which pushed the price off the canvas.
  return h('div', { display: 'flex', width: 1200, height: 630, background: '#15171C' }, h('div', {
    width: 1056, height: 502, margin: '64px 72px', color: '#F6F5F1',
    display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'Inter',
  },
    h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
      h('div', { display: 'flex', alignItems: 'center', gap: 14, fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 34 }, logo, 'faredrop'),
      h('div', { display: 'flex', padding: '10px 20px', borderRadius: 999, background: '#F08A4B', color: '#15171C', fontWeight: 700, fontSize: 26 },
        `${pct(d.saving_pct)}% off usual`)),
    h('div', { display: 'flex', flexDirection: 'column', gap: 14 },
      h('div', { display: 'flex', alignItems: 'center', gap: 12, fontSize: 30, color: '#C9CBD0' }, originCity(d.origin), arrow),
      h('div', { display: 'flex', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 88, letterSpacing: '-0.03em', lineHeight: 0.95 }, destCity(d.destination)),
      h('div', { display: 'flex', fontSize: 28, color: '#C9CBD0' }, meta)),
    h('div', { display: 'flex', alignItems: 'center', gap: 24 },
      h('div', { display: 'flex', alignItems: 'center', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 96, letterSpacing: '-0.03em' },
        rupee(76, '#F6F5F1', 2.6), amount(d.price)),
      ...(d.usual != null ? [h('div', { display: 'flex', alignItems: 'center', fontFamily: 'Inter', fontSize: 36, color: '#9A9DA4', textDecoration: 'line-through' }, rupee(30, '#9A9DA4', 2), amount(d.usual))] : [])),
  ));
}

export async function GET({ params }: { params: { id: string } }) {
  const found = await siteSource().deal(params.id);
  if (!found) return new Response('Not found', { status: 404 });
  const svgText = await satori(previewTree(found.deal) as never, { width: 1200, height: 630, fonts: loadFonts() });
  const png = new Resvg(svgText, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
}
