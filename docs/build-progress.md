# Build progress

The live tracker for the product build in `docs/build-plan.md`. Every build
session reads this first and updates it as it works, so any new chat can pick
up mid-phase. Run `/build` (or say "continue the build") to resume.

Last updated: 2026-11-27 (phase 2 done; phase 3 next)

## Now

- **Current phase:** 3 · Exporter (phase 2 done 2026-11-27)
- **Status:** not started
- **Branch:** `phase-3-exporter`, to be created. The exporter is engine-side
  (`src/export.py`) and needs only phase 0, so branch it from `main` or from
  `phase-2-public-pages`; say which when starting.
- **Next step:** when phase 3 starts, fill this checklist from its prompt in
  `docs/build-plan.md`. Its inputs are gaps G3, G7, G8, G26, G34–G36 and
  G55 (owner verdicts in the snapshot).
- **Blocked on owner:** nothing for phase 1. Phase 6 needs G15/G42 decided
  (see "Blocked on owner").
- **Can run in parallel:** phase 3 (exporter) now; its inputs are gaps G3,
  G7, G8, G26, G34–G36.

## Phases

Status values: not started · in progress · blocked · done.

| # | Phase | Needs | Status | Branch | Started | Done |
|---|---|---|---|---|---|---|
| 0 | Canvas → written UI spec | — | done | phase-0-ui-spec | 2026-11-19 | 2026-11-19 |
| 1 | Frontend foundations | 0 | done | phase-1-foundations | 2026-11-19 | 2026-11-19 |
| 2 | Public pages on fixtures | 1 | done | phase-2-public-pages | 2026-11-27 | 2026-11-27 |
| 3 | Exporter | 0 | not started | | | |
| 4 | Read-only site live | 2, 3 | not started | | | |
| 5 | Product API core | 3 | not started | | | |
| 6 | Account pages | 4, 5 | not started | | | |
| 7 | Matching and sending | 5, 6 | not started | | | |
| 8 | Retention | 7 | not started | | | |
| 9 | Plus | 8 | not started | | | |
| — | Side: live-deal re-checks | — | not started | | | |

## Current phase checklist

Copied from the phase's prompt and "Done when" in `docs/build-plan.md` when the
phase starts. Tick items as they are finished; add sub-items as work reveals
them.

- [x] 0. Page routes and shared layout: `/`, `/deals`, `/deals/[id]` (incl.
  ended and gone), `/d/[id]`, `/privacy`, `/contact`; only phase-1
  components; 390–1440, light and dark.
- [x] 1. Feed: city chips, trip length, sort on fixture data; "Not
  interested" + Undo as local state; paging after 12 cards; group chips
  ("also this cheap on").
- [x] 2. Deal page: price-range bar (normal, broken scale when range_high is
  far above, comparison bars with no range); booking panel with the
  exact-dates Google Flights link (`src/digest.py booking_url` format).
- [x] 3. States: loading skeletons, couldn't-refresh with the last copy,
  data-is-behind banner (fixture pipeline timestamps), ended, empty.
- [x] 4. Save buttons and sign-in links render with "coming soon"
  behaviour; no fake persistence.
- [x] 5. Shared deal `/d/:id` with Open Graph tags and the 1200×630 preview
  card design.
- [x] 6. Playwright: landing → feed → filter → deal → booking panel; shared
  page has OG tags; axe on every page in both themes.
- [ ] Done when:
  - [x] tests pass locally: 29 Playwright tests (22 new in
    `web/tests/pages.spec.ts`, 7 gallery), `astro check` 0 errors, tokens ok.
  - [x] CI green: run 46058675552 on cb122c2, `check` and `web` passed
    (started by hand: `check.yml` only runs on pushes to `main`).
  - [x] the owner compared the pages with the boards on 2026-11-27: "looks
    fine to me". Any differences get raised later, as in phase 1.
- Out of scope: real data, deployment, accounts.

What was built (2026-11-27):
- Pages: `/` (landing), `/deals/` (feed island), `/deals/[id]/` (range,
  broken, none, ended), `404` (gone), `/d/[id]/` (OG tags), `/og/[id]/`
  (preview design, G56), `/contact/`, `/privacy/`, stand-ins for
  `/signin`, `/start`, `/plus`, `/saved`, `/alerts`, `/alerts/delete` (G54).
- `/deals.json` is the fixture (phase 4 swaps in the export). The feed and
  the landing's recent deals fetch it in the browser, so loading, couldn't
  refresh (sessionStorage copy), no-copy and data-is-behind states are real.
- Clock: `web/src/data/clock.ts` reads "now" from the snapshot in phase 2;
  phase 4 sets `CLOCK = 'real'`.
- Booking link = `bookingUrl()` in `web/src/data/format.ts`, same string as
  `src/digest.py booking_url` (a test pins it).
- Changed phase-1 components: DealCard `compact`/`row` meta now match the
  Mobile and Expired boards ("14–18 Apr · Kuwait Airways, 1 stop · +2
  dates", row shows −pct); `mini` can show "Ended"; SiteHeader app variant
  shows "Sign in" when signed out; `serve.mjs` serves `404.html` like Pages.
- Paging and group chips are tested with a test-only `/deals.json` built
  from the fixture's rows (G34: nothing made up ships).

Phase 1's finished checklist is in git history (commit 56946a0).

## Blocked on owner

Things only the owner can do (accounts, secrets, domain, purchases, approvals,
product decisions). Each item says exactly what to do and which phase waits.

- **Merge when ready:** `docs/product-design`, `phase-0-ui-spec`,
  `phase-1-foundations` and `phase-2-public-pages` are pushed but not merged
  into `main`.
- **Before phase 6** (`docs/ui-spec.md` §7):
  - G15/G42: whether Free gets any instant alerts, and whether sign-up starts
    a 14-day trial. These set the setup defaults and My alerts limits.
  - G18: whether "Send me a sample alert" counts as a test card. Keep it or
    drop it.
  - G16: the consent wording at sign-up (or accept the proposed line).
- **Before phase 9:** G25, hosted checkout instead of our own card and UPI
  field (proposed: yes).
- **Optional, any time:** G34, allow copying real sibling-deal rows (prices)
  from a decrypted scratch copy of the DB into the fixture for phase 2's group
  chips. Otherwise phase 2 waits for phase 3's real snapshot.

## Problems and issues

Open problems found while building: failing tests, bugs, things that didn't
work, surprises in the data. Each: date, phase, what happened, current state.
Move to the decisions log or delete when resolved.

- 2026-11-27 · 2 · The fixture has no group siblings and 6 live deals, so
  paging and "also this cheap on" never show on the real pages yet. Tested
  with a test-only snapshot; they'll show once phase 3's real export (or
  owner-approved real rows, G34) arrives.
- 2026-11-27 · 2 · Desktop feed filters wrap to two rows at 1440 (7 city
  chips + Trip + Sort); the canvas shows 4 cities on one row. Fine with a
  signed-in user's 1–5 cities; for the public feed, a city select instead of
  7 chips is an option if the owner prefers one row.

- 2026-11-19 · 1 · `npm audit` flags astro ≤ 7.4.6 (GHSA-r3h5-4585-7x3w,
  moderate). It is in `@astrojs/node`'s image endpoint, which a static Pages
  build doesn't use. Staying on 7.4.5 (the 2-week rule); move to ≥ 7.4.7 once
  it is 2 weeks old (after 2026-11-20 or so).
- 2026-11-19 · 1 · G31's proposed `#8A8D94` is 3.05:1 on `--bg` and 2.91:1 on
  `--chip`, so it fails where unchecked boxes sit on chips. Used `#82858C`
  (3.24:1 or better on surface, bg, surface2 and chip). axe can't check this
  (it only checks text contrast), so `web/scripts/check-tokens.mjs` does.
- 2026-11-19 · 0 · The canvas has 41 boards, not the 48 the plan and handoff
  say (G37). All 41 are covered. Proposed: say 41 in the plan when it's next
  edited.
- 2026-11-19 · 0 · Light `--faint` (#9A9DA4) is 2.7:1 on white, under the 3:1
  that non-text checkbox and radio borders need (G31). Proposed #8A8D94
  (3.3:1); phase 1's axe run confirms it.
- 2026-11-19 · 1 · Astro 7's `astro preview` detaches into the background
  when it has no terminal, so Playwright's webServer saw an early exit, and a
  leftover daemon then served a stale build. Fixed: tests serve `dist/` with
  `web/scripts/serve.mjs`.
- 2026-11-19 · 1 · `@axe-core/playwright` pulled `playwright-core` 1.65.1
  (released that day) as a peer, which broke the types against
  `@playwright/test` 1.64.1. Fixed: `playwright-core` is pinned to 1.64.1.
  Transitive deps (vite and others) follow their ranges, pinned by
  `package-lock.json`.
- 2026-11-19 · 1 · Astro sends anonymous telemetry by default. Turned off in
  every npm script and in CI (`ASTRO_TELEMETRY_DISABLED=1`).

## Gaps and open questions

Mismatches between the canvas, the specs and the code, or anything the plan
didn't cover. Each: date, phase, the gap, proposed resolution.

- 2026-11-27 · 2 · G54–G58 in `docs/ui-spec.md` §7 "Found in phase 2":
  G54 copy with no board (owner OK needed), G55 owner verdicts in the
  snapshot, G56 OG PNG rendering, G57 one card per group, G58 phone deal
  page order.

- 2026-11-15 · plan · Plus price, domain, email provider, and whether Free gets
  any instant alerts are undecided (needed by phases 5 and 9, not before).
- 2026-11-15 · plan · Live Google deals aren't re-checked on a schedule, so
  "checked X ago" can show days. Side thread measures it; owner decides.
- 2026-11-19 · 0 · 45 canvas↔LLD gaps, each with a proposed resolution, are in
  `docs/ui-spec.md` §7 (G1–G45), tagged owner / spec / lld / data.
  - **LLD changes proposed** (to apply when phase 3/5 touch the LLD):
    - G7: `usual_is_estimate`;
    - G8: `found_by`;
    - G26: an `ops` block;
    - G36: `pipeline.dup_rule`;
    - G22: reason storage;
    - G23: a contact endpoint;
    - G24: export as a download;
    - G27/G28: verdict names and the owner's write path;
    - G29: the digest is live-only.
  - **Screens with no board** (G2): the sign-in code email, the
    account-deleted email, the `/f/` thank-you page, the watch email and
    receipts.
- 2026-11-19 · 1 · Phase 1 added gaps G46–G53, written into
  `docs/ui-spec.md` §7 under "Found in phase 1", each with a resolution:
  - G46: the price-bar scale rule;
  - G47: where emails render (phase 7);
  - G48: the dark logo arrow colour;
  - G49: shared components are Preact `.tsx`, not plain Astro;
  - G50: `tokens.css` vs the LLD's `theme.css`;
  - **G51:** copy with no board needs the owner's OK;
  - G52: API response bodies are proposed in `types.ts`;
  - G53: exclude `/dev/` from production in phase 4.

  BookingPanel hides the airline-site row by default (G9 applied
  provisionally, `airlineLink` prop).

## Decisions log

Decisions made during the build, newest first, with who decided.

- 2026-11-27 · owner · Phase 2 pages accepted against the canvas ("looks fine
  to me"), including the phase 2 stand-in copy (G54) as shown on the pages.

- 2026-11-19 · owner · Phase 2 copy decided from a marketing pass: G9, G38,
  G39, G43, G44 and G51. The wording is in `docs/ui-spec.md` §7 under
  "Decided (owner, 2026-11-19)", and it overrides Appendix A.
  - Plus is sold on speed, reach and control: "Hear first, not on Sunday",
    5 cities, "Name your price on any route".
  - The landing section is "Fares we caught recently", without CCU→FRA.
  - Trust lines no longer promise "an hour later".
  - The booking panel has one Google Flights link.

  The built components (WatchRoute, BookingPanel, the gallery samples, the
  email vote note) were updated to match.
- 2026-11-19 · owner · Phase 1 gallery accepted against the canvas ("looks
  fine"). Any visual differences get raised after the product pages are built.
- 2026-11-15 · owner · Build follows `docs/build-plan.md`; one phase at a time
  per thread, tracked here.

## Session log

Newest first. One entry per session: date, phase, what was done, where it
stopped.

- 2026-11-27 · 2 · Phase 2 done. The owner accepted the pages ("looks fine
  to me"); committed cb122c2 and pushed `phase-2-public-pages`; CI run
  46058675552 green on both jobs. Handoff: phase 3 (exporter) is next; phase 4
  needs 2 and 3.
- 2026-11-27 · 2 · Started and built phase 2 on `phase-2-public-pages`
  (from `phase-1-foundations`).
  - Read the boards for Landing, Main, Mobile, DealDetail, PhoneDeal,
    Expired, ShareDeal, SharePreview, Contact and Privacy.
  - Built every page in the phase prompt plus stand-ins (G54); 22 new
    Playwright tests, all 29 pass; `astro check` clean.
  - Stopped at the owner's visual check and the commit. Nothing committed.
  - Not touched: the uncommitted email-redesign copies in `src/`, `tests/`
    and `routes/` (already shipped on `main` as 3bcb1e0).

- 2026-11-19 · 1 · Phase 1 done.
  - The owner accepted the gallery against the canvas.
  - Committed cbb4ae7 and 7713f18 (the fix adds `@types/node` for CI) and
    pushed `phase-1-foundations`. That push also published `docs/product-design`
    and `phase-0-ui-spec`, with the owner's OK.
  - CI is green on both jobs.
  - Handoff: phase 2 builds the public pages from `web/src/components` on the
    sample fixture. Phase 3 (the exporter) can run in parallel.
  - Still open for the owner: G51 copy, and the phase 2 copy items G38, G39,
    G43, G44 and G9.
- 2026-11-19 · 1 · Started phase 1 on `phase-1-foundations`, branched from
  `phase-0-ui-spec`.
  - Built `web/`: pinned toolchain, tokens and the check script, fonts,
    theme switch, all 31 components, the gallery, the data module, Playwright
    + axe (7 tests pass locally), the CI job and `web/README.md`.
  - Updated spec G31 to `#82858C`.
  - Stopped at the owner's canvas sign-off and the push for CI. Nothing is
    committed yet.
  - The owner's WIP in `src/`, `tests/` and `routes/` was not touched.
- 2026-11-19 · 0 · Committed the build files to `docs/product-design`
  (5206662, owner approved). Branched `phase-0-ui-spec` from it, because
  `main` lacks the HLD, LLD and plan.
  - Read all 41 canvas boards (version `1795082767-d03c`).
  - Wrote `docs/ui-spec.md`: the board→page map, 19 pages + 5 emails, a token
    table generated from the canvas CSS, contrast pairs (light computed), the
    email palette, type, spacing, radii and focus, 31 components, the fixture
    summary, placeholders, gaps G1–G45, and Appendix A with verbatim copy
    generated from the boards.
  - Wrote `docs/fixtures/snapshot.sample.json`: 7 deals, values from the
    canvas, STATUS and history only. Its sources are in
    `docs/fixtures/README.md`.
  - Added `tools/check_fixture.py`, which reads the contract from `docs/lld.md`
    and was tested against a deliberately broken copy (it caught all 7 errors).
  - Updated the STATUS.md product-build line.
  - The owner approved the commit on `phase-0-ui-spec`.
    The owner's WIP (`src/config.py`, `src/notify.py`,
    `tests/test_pipeline.py`, `routes/places.json`) was not touched.

- 2026-11-15 · setup · Tracker, `/build` skill and CLAUDE.md pointer created.
  Next: start phase 0.
