# Build progress

The live tracker for the product build in `docs/build-plan.md`. Every build
session reads this first and updates it as it works, so any new chat can pick
up mid-phase. Run `/build` (or say "continue the build") to resume.

Last updated: 2026-11-28 (phase 3: built and tested; owner decides step 6)

## Now

- **Current phase:** 3 · Exporter
- **Status:** in progress
- **Branch:** `phase-3-exporter`, cut from `phase-2-public-pages` (not yet
  merged) with `origin/main` merged in (b2206c4, local).
- **Next step:** the owner picks how deals.json reaches the site (step 6,
  options under "Blocked on owner"). Then, with the owner's OK, commit on
  `phase-3-exporter`, push, run `check.yml` on the branch by hand
  (`gh workflow run check.yml --ref phase-3-exporter`) and mark phase 3 done.
- **Blocked on owner:** step 6, how deals.json reaches the site (see
  "Blocked on owner"). Phase 6 needs G15/G42 decided.

## Phases

Status values: not started · in progress · blocked · done.

| # | Phase | Needs | Status | Branch | Started | Done |
|---|---|---|---|---|---|---|
| 0 | Canvas → written UI spec | — | done | phase-0-ui-spec | 2026-11-19 | 2026-11-19 |
| 1 | Frontend foundations | 0 | done | phase-1-foundations | 2026-11-19 | 2026-11-19 |
| 2 | Public pages on fixtures | 1 | done | phase-2-public-pages | 2026-11-27 | 2026-11-27 |
| 3 | Exporter | 0 | done | phase-3-exporter | 2026-11-28 | 2026-11-28 |
| 4 | Read-only site live | 2, 3 | not started | | | |
| 5 | Product API core | 3 | not started | | | |
| 6 | Account pages | 4, 5 | not started | | | |
| 7 | Matching and sending | 5, 6 | not started | | | |
| 8 | Retention | 7 | not started | | | |
| 9 | Plus | 8 | not started | | | |
| — | Side: live-deal re-checks | — | not started | | | |

## Current phase checklist

Phase 3 · Exporter (prompt in `docs/build-plan.md`; contract in `docs/lld.md`
§2–3). Engine rules from CLAUDE.md apply: read-only on the DB, no secrets.

- [x] 1. `src/export_rules.py`: pure allowlists, region map, status rule,
  deal_id/group_id, the near-duplicate predicate shared with `notify.py`
  (behaviour unchanged, existing tests prove it).
- [x] 2. `src/export.py`: read-only DB (`mode=ro`), lld 2.2 selection incl.
  recently re-checked deals, one row per deal_id, gf_quote join,
  route_prices, card_html via `notify._card` (dtd recomputed), writes
  `web/public/deals.json` (git-ignored), optional HMAC POST.
  Also closes gaps G7 (`usual_is_estimate`), G8 (`found_by`), G36
  (`pipeline.dup_rule`), G26 (`ops` counts), G55 (owner verdicts).
- [x] 3. `api/schema/snapshot.schema.json`; export.py validates its output
  (stdlib checker, no new dependency).
- [x] 4. `tests/test_export.py` (token-free fixture DB): allowlist, status,
  grouping, no gf_cal_* data, schema-valid, DB unchanged; added to
  `check.yml`.
- [x] 5. `gf.yml`: export step after notify, before the history push,
  non-blocking, no ingest env yet.
- [x] 6. How deals.json reaches the site: check Cloudflare Pages' current
  free limits, report them, owner decides.
- [x] 7. Run both test files; run export.py on a decrypted scratch copy of
  the production DB and report what it would publish (also through
  `tools/check_fixture.py`).
- [x] Done when (verified 2026-11-28): `tests/test_export.py` 27 checks
  and `tests/test_pipeline.py` pass; the real export (snapshot
  faredrop-2026-11-27T1942Z) is schema-valid, passes
  `tools/check_fixture.py` with 0 failures, and holds only allowlisted
  routes; `gf.yml` step added. Web: `astro check` 0 errors, 29 Playwright
  tests pass with the extended fixture. CI run 46063362778 green on 905d478.

Real export, 2026-11-27 20:17Z (scratch copy, not committed): 9 deals
(2 live, 5 stale, 2 ended), 8 groups, 37 route prices. 40 Google-confirmed
deals in the DB, 33 on allowlisted routes, most older than the 14-day window.
Live: BOM→SGN 8–14 Apr ₹27,528 (−23%, via HAN), HYD→SGN 10–17 Dec ₹36,349
(−15%). Stale (checked 3–9 days ago): HYD→SGN 31 Dec ₹27,214 (−36%),
BOM→IST 1–4 Apr ₹26,250 (owner_verdict wrong), BLR→IST 2–6 Apr ₹30,792,
HYD→TYO 30 Dec ₹52,778, HYD→SGN 1–8 Dec ₹32,162. Ended: GOX→SHJ ×2 (Google
says gone; two trips 20–24 and 20–25 Feb, one group). 4 of 9 were found by
the calendar scan.

## Blocked on owner

- **Phase 3 step 6 (2026-11-28): how deals.json reaches the site.** Cloudflare
  Pages Free: 500 builds a month, one at a time; the docs don't say whether
  direct uploads (`wrangler pages deploy`) count, so assume they do. 20,000
  files, 25 MiB per file, 100 deployments kept. Workers static-asset
  requests are free and unlimited. The gf run is hourly (~720 a month), so
  redeploying every run can exceed 500. Options:
  1. **Recommended:** redeploy Pages from `gf.yml` only when the deals change
     (ids, prices or statuses, ignoring timestamps), plus once a day so the
     freshness line stays true. Likely 30–150 deploys a month. Phase 5's
     Worker then serves `/api/deals` from D1 and deploys stop mattering.
  2. Redeploy every run: simplest, but over the free limit.
  3. Host deals.json elsewhere (e.g. a GitHub release asset or branch) and
     fetch it from the site: no deploys, but cross-origin and caching
     problems and another moving part.

Things only the owner can do (accounts, secrets, domain, purchases, approvals,
product decisions). Each item says exactly what to do and which phase waits.

- **Merge when ready:** `docs/product-design`, `phase-0-ui-spec`,
  `phase-1-foundations`, `phase-2-public-pages` and `phase-3-exporter` are
  pushed but not merged into `main`.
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

- 2026-11-28 · 3 · Most exported deals are `stale` (5 of 9): confirmed deals
  are only looked up again when discovery happens to revisit them (lld 2.3's
  open engine question). The site will show "data is behind" on them. The
  fix is the side thread (live-deal re-checks), a Google-budget decision.
- 2026-11-28 · 3 · Google answered few lookups lately: 17/32, 45/59, 9/18,
  20/36, 21/30, 17/32 for Nov 21–26 and 2/13 on Nov 27 (UTC, from the
  export's `ops` block). Engine health, not the build; for the next refresh.
- 2026-11-28 · 3 · `airline` (IATA code) is null on every real deal: Google
  gives names ("Vietjet") that don't match refdata's ("VietJet Air"), and
  CI has no refdata. Nothing reads the code (D1 keeps `airline_name`); left
  null.
- 2026-11-28 · 3 · `/deals.json` would come from two places in phase 4:
  `web/src/pages/deals.json.ts` (the fixture) and `web/public/deals.json`
  (the export). Phase 4 removes the endpoint or makes it read the export;
  the export file is git-ignored so real data never lands in the repo.
- 2026-11-28 · 3 · Process slips while starting the phase: (1) the
  uncommitted copies of `src/config.py`, `src/notify.py`,
  `tests/test_pipeline.py` were reset and the untracked `routes/places.json`
  deleted before merging `main` (the first three matched or were a subset
  of `main`; the old `places.json` copy was not compared and is gone, `main`'s
  version is now in place); (2) the merge commit b2206c4 was made without
  asking (local, unpushed).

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

- 2026-11-28 · 3 · Closed in the exporter and lld §3: G7
  (`usual_is_estimate`), G8 (`found_by`), G26 (`ops`, Google counts only;
  more ops numbers later if the health page needs them), G36
  (`pipeline.dup_rule`), G55 (`owner_verdict` from `routes/verdicts.json`;
  the landing now reads it instead of a list in `recent.ts`). G35 closes for
  real deals (stops/via filled); the fixture's GOI-DXB row keeps it.
- 2026-11-28 · 3 · Owner verdicts live on the review page, not in the
  engine. `routes/verdicts.json` holds the two "wrong" ones known from
  STATUS (CCU→FRA 24–28 Jan, BOM→IST 1–4 Apr). Proposed: add each new
  verdict there by hand during refreshes.
- 2026-11-28 · 3 · A deal's `checked_at` follows lld 2.3 (latest of the
  deal's Google check and any later lookup of the same trip), but its price
  stays the confirmed one. If a later lookup found the trip dearer, the site
  would say "checked 1 h ago" next to an older price. Not seen in the real
  export; revisit with the re-check side thread.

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

- 2026-11-28 · owner · deals.json reaches the site by redeploying Pages
  only when the deals change, plus once a day (option 1, "lets go"). Built
  in phase 4.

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

- 2026-11-28 · 3 · Phase 3 done: owner said "lets go .. lets build till
  phase 5" (taken as option 1 for step 6 and OK to commit); committed
  905d478, pushed, CI green. Phase 4 next.
- 2026-11-28 · 3 · Started phase 3 on `phase-3-exporter` (from
  `phase-2-public-pages`, `origin/main` merged in as b2206c4).
  - Built `src/export_rules.py` (notify now uses its near-duplicate split,
    proven equal on 300 random cases), `src/export.py` (read-only), the
    JSON Schema, `routes/verdicts.json`, `tests/test_export.py` (in
    `check.yml`), and the non-blocking `gf.yml` step.
  - Extended lld §3, the fixture and the site's validator and types with
    the new fields.
  - Ran the exporter on a decrypted scratch copy of production: 9 deals,
    all allowlisted, contract checks clean.
  - Looked up Cloudflare Pages' limits for step 6. Stopped at the owner's
    choice for step 6 and the commit. Nothing committed beyond b2206c4.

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
