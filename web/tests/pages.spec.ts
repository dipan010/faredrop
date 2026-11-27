// Phase 2 public pages on the sample fixture: axe and overflow on every
// page at both canvas widths in both themes, the main flow, the states
// sheet's cases and the shared page's Open Graph tags. Paging and group
// chips need more deals than the fixture has; those tests serve a
// test-only /deals.json derived from the fixture (same prices, new ids),
// which never ships (gap G34 keeps made-up rows out of the fixture).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sample from '../../docs/fixtures/snapshot.sample.json' with { type: 'json' };

const BOM_SGN = 'BOM-SGN-2027-04-05-2027-04-11';
const GOX_BKK = 'GOX-BKK-2026-12-03-2026-12-22';
const CCU_FRA = 'CCU-FRA-2027-01-24-2027-01-28';
const GOI_DXB = 'GOI-DXB-2026-11-01-2026-11-15';

const PAGES: [string, string][] = [
  ['landing', '/'],
  ['feed', '/deals/'],
  ['deal range', `/deals/${BOM_SGN}/`],
  ['deal broken', `/deals/${GOX_BKK}/`],
  ['deal none', `/deals/${CCU_FRA}/`],
  ['deal ended', `/deals/${GOI_DXB}/`],
  ['deal gone', '/deals/BOM-XXX-2020-01-01-2020-01-05/'],
  ['shared', `/d/${BOM_SGN}/`],
  ['contact', '/contact/'],
  ['privacy', '/privacy/'],
  ['coming soon', '/signin/'],
];

async function settle(page: Page) {
  // Scroll through so client:visible islands hydrate; client:media ones
  // only hydrate at their width, so don't wait on every island.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 20)); }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 10_000 });
}

for (const [name, url] of PAGES) {
  test(`${name}: axe clean, no overflow, 390 and 1440, light and dark`, async ({ page }, info) => {
    test.setTimeout(90_000);
    for (const width of [390, 1440]) {
      for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.goto(url);
        await settle(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${width} ${theme}: horizontal overflow (px)`).toBeLessThanOrEqual(0);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
        const v = r.violations.map((x) => `${x.id}: ` + x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', '));
        await page.screenshot({ path: info.outputPath(`${name.replace(/ /g, '-')}-${width}-${theme}.png`), fullPage: true });
        expect(v, `${width} ${theme}: axe`).toEqual([]);
      }
    }
  });
}

test('landing → feed → filter → deal → booking panel', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fares we caught recently' })).toBeVisible();
  await expect(page.locator('#deals')).not.toContainText('Frankfurt'); // owner rated CCU→FRA wrong (G43)
  await expect(page.locator('#deals')).toContainText('Ended'); // GOI→DXB, not linked
  await page.getByRole('link', { name: 'See every live deal →' }).click();
  await expect(page).toHaveURL(/\/deals\/?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('6 international fares well under their usual price');

  await page.getByRole('button', { name: 'Goa', exact: true }).click();
  await expect(page.locator('.fd-deal')).toHaveCount(2);
  await page.getByLabel('Trip').selectOption('long');
  await expect(page.locator('.fd-deal')).toHaveCount(1);
  await page.getByRole('link', { name: 'See deal: Goa to Bangkok' }).click();
  await expect(page).toHaveURL(new RegExp(`/deals/${GOX_BKK}/?$`));

  await page.getByRole('button', { name: 'Book this fare' }).click();
  const link = page.getByRole('link', { name: /See this fare on Google Flights/ });
  await expect(link).toHaveAttribute('target', '_blank');
  // Same URL as src/digest.py booking_url().
  await expect(link).toHaveAttribute('href', 'https://www.google.com/travel/flights?q=Flights%20from%20GOX%20to%20BKK%20on%202026-12-03%20through%202026-12-22');
});

test('feed: sort, not interested + undo, clear filters, save says coming soon', async ({ page }) => {
  await page.goto('/deals/');
  const cities = page.locator('.fd-deal .fd-deal__city');
  await expect(cities.first()).toHaveText('Bahrain'); // biggest saving
  await page.getByLabel('Sort').selectOption('price');
  await expect(cities.first()).toHaveText('Bahrain'); // ₹20,231 is also the cheapest
  await page.getByLabel('Sort').selectOption('soon');
  await expect(cities.first()).toHaveText('Bangkok'); // 3 Dec
  await page.getByLabel('Sort').selectOption('saving');

  await page.locator('.fd-deal').first().getByRole('button', { name: 'Not interested' }).click();
  await expect(page.getByRole('status').filter({ hasText: "Hidden Mumbai → Bahrain. We'll show you fewer trips like it." })).toBeVisible();
  await expect(page.locator('.fd-deal')).toHaveCount(5);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.fd-deal')).toHaveCount(6);

  await page.getByRole('button', { name: 'Hyderabad' }).click();
  await expect(page.getByText('No deals match right now')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.fd-deal')).toHaveCount(6);

  await page.getByRole('button', { name: 'Save Mumbai to Bahrain' }).click();
  await expect(page.getByText('Saving deals needs an account. Sign-in is coming soon.')).toBeVisible();
});

/** Test-only snapshot: n copies of the fixture's live deals with new ids. */
function bigSnapshot(copies: number, grouped = false) {
  const s = structuredClone(sample);
  const live = s.deals.filter((d) => d.status === 'live');
  s.deals = [];
  for (let i = 0; i < copies; i++) {
    for (const d of live) {
      const id = `${d.deal_id}-t${i}`;
      s.deals.push({ ...d, deal_id: id, group_id: grouped ? d.group_id : id });
    }
  }
  return s;
}

test('feed: paging after 12 cards', async ({ page }) => {
  await page.route('**/deals.json', (r) => r.fulfill({ json: bigSnapshot(3) })); // 18 cards
  await page.goto('/deals/');
  await expect(page.locator('.fd-deal')).toHaveCount(12);
  await expect(page.getByText('Showing 12 of 18 deals')).toBeVisible();
  await page.getByRole('button', { name: 'Show more deals' }).click();
  await expect(page.locator('.fd-deal')).toHaveCount(18);
  await expect(page.getByRole('button', { name: 'Show more deals' })).toHaveCount(0);
});

test('feed: a group shows one card with its other dates', async ({ page }) => {
  await page.route('**/deals.json', (r) => r.fulfill({ json: bigSnapshot(3, true) }));
  await page.goto('/deals/');
  await expect(page.locator('.fd-deal')).toHaveCount(6);
  await expect(page.locator('.fd-deal').first().locator('.fd-group__title')).toHaveText('Also this cheap on 2 other dates');
});

test('states: loading skeletons, then cards', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/deals.json', async (r) => { await gate; await r.continue(); });
  await page.goto('/deals/');
  await expect(page.locator('.fd-skel').first()).toBeVisible();
  await expect(page.getByRole('status', { name: 'Loading deals' })).toBeVisible();
  release();
  await expect(page.locator('.fd-deal')).toHaveCount(6);
});

test("states: couldn't refresh shows the last copy; no copy shows a full-page message", async ({ page }) => {
  await page.goto('/deals/');
  await expect(page.locator('.fd-deal')).toHaveCount(6);
  await page.route('**/deals.json', (r) => r.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText("We couldn't refresh deals");
  await expect(page.getByRole('alert')).toContainText('Check prices before booking.');
  await expect(page.locator('.fd-deal')).toHaveCount(6);

  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.getByText("We couldn't load deals")).toBeVisible();
  await expect(page.locator('.fd-deal')).toHaveCount(0);
  await page.unroute('**/deals.json');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.fd-deal')).toHaveCount(6);
});

test('states: data is behind when the last check is over 72 h old', async ({ page }) => {
  const s = structuredClone(sample);
  s.pipeline.last_gf_at = '2026-11-11T10:19:40Z'; // 4 days before generated_at
  await page.route('**/deals.json', (r) => r.fulfill({ json: s }));
  await page.goto('/deals/');
  await expect(page.getByRole('status').filter({ hasText: 'Prices below were last checked' })).toContainText('4 days ago');
});

test('landing hides recent deals when they cannot load', async ({ page }) => {
  await page.route('**/deals.json', (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('#deals')).toBeHidden();
});

test('deal pages: the three price-bar variants and the ended page', async ({ page }) => {
  await page.goto(`/deals/${BOM_SGN}/`);
  await expect(page.getByRole('heading', { name: 'Where this price sits' })).toBeVisible();
  await expect(page.getByText('This is ₹5,282 below even the cheapest of those.')).toBeVisible();
  await page.goto(`/deals/${GOX_BKK}/`);
  await expect(page.getByText('so the scale is cut at ₹60,000.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'About the stop' })).toBeVisible();
  await page.goto(`/deals/${CCU_FRA}/`);
  await expect(page.getByRole('heading', { name: 'How it compares' })).toBeVisible();
  await page.goto(`/deals/${GOI_DXB}/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Goa → Dubai has gone back up');
  await expect(page.getByRole('heading', { name: 'Still live from Goa' })).toBeVisible();
  const gone = await page.goto('/deals/BOM-XXX-2020-01-01-2020-01-05/');
  expect(gone?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'This deal is long gone' })).toBeVisible();
});

test('phone deal page: sticky bar opens the booking sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/deals/${BOM_SGN}/`);
  await expect(page.locator('h1 .fd-only-phone')).toBeVisible();
  await expect(page.locator('h1 .fd-only-phone')).toHaveText('Ho Chi Minh City');
  await expect(page.locator('h1 .fd-only-wide')).toBeHidden();
  await page.getByRole('button', { name: 'Book for ₹25,218' }).click();
  const sheet = page.getByRole('dialog', { name: 'Where to book' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

test('shared page has Open Graph tags', async ({ page }) => {
  await page.goto(`/d/${BOM_SGN}/`);
  const og = (p: string) => page.locator(`meta[property="og:${p}"]`);
  await expect(og('title')).toHaveAttribute('content', 'Mumbai → Ho Chi Minh City ₹25,218 return');
  await expect(og('description')).toHaveAttribute('content', /30% under the usual price/);
  await expect(og('image')).toHaveAttribute('content', new RegExp(`/og/${BOM_SGN}\\.png$`));
  await expect(og('image:width')).toHaveAttribute('content', '1200');
  await expect(page.getByRole('link', { name: 'Check it and book' })).toHaveAttribute('href', /flights\?q=Flights%20from%20BOM%20to%20SGN/);
});
