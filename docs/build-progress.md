# Build progress

The live tracker for the product build in `docs/build-plan.md`. Every build
session reads this first and updates it as it works, so any new chat can pick
up mid-phase. Run `/build` (or say "continue the build") to resume.

Last updated: 2026-11-30 (Cloudflare setup deferred by the owner)

## Now

- **Current phase:** 4 and 5 built and tested (CI green); deploying them
  is **deferred by the owner (2026-11-30)** until later.
- **Status:** waiting on owner (deferred, not forgotten). Nothing is live;
  nothing is merged into `main`.
- **Branches:** `phase-4-site-live` → `phase-5-api-core` (stacked).
- **Next step when the owner picks this up:** the "Deferred: Cloudflare and
  email setup" list under "Blocked on owner", in order. Then merge into
  `main` with the owner's OK and watch two runs.
- **Meanwhile:** phase 6 needs 4 and 5 done, so the build is paused. Work
  that doesn't need Cloudflare: the live-deal re-check side thread, gaps
  G15/G42 for phase 6, and the Google answer-rate check (STATUS).

## Phases

Status values: not started · in progress · blocked · done.

| # | Phase | Needs | Status | Branch | Started | Done |
|---|---|---|---|---|---|---|
| 0 | Canvas → written UI spec | — | done | phase-0-ui-spec | 2026-11-19 | 2026-11-19 |
| 1 | Frontend foundations | 0 | done | phase-1-foundations | 2026-11-19 | 2026-11-19 |
| 2 | Public pages on fixtures | 1 | done | phase-2-public-pages | 2026-11-27 | 2026-11-27 |
| 3 | Exporter | 0 | done | phase-3-exporter | 2026-11-28 | 2026-11-28 |
| 4 | Read-only site live | 2, 3 | blocked (deferred by owner) | phase-4-site-live | 2026-11-28 | |
| 5 | Product API core | 3 | blocked (deferred by owner) | phase-5-api-core | 2026-11-28 | |
| 6 | Account pages | 4, 5 | not started | | | |
| 7 | Matching and sending | 5, 6 | not started | | | |
| 8 | Retention | 7 | not started | | | |
| 9 | Plus | 8 | not started | | | |
| — | Side: live-deal re-checks | — | not started | | | |

## Current phase checklist

### Phase 4 · Read-only site live (built 2026-11-28; deploy blocked on owner)

- [x] 1. Real data adapter: `web/src/data/source.ts` builds every page from
  `FAREDROP_SNAPSHOT` (the export) and serves it as `/deals.json`; the
  fixture stays the default for tests. `PUBLIC_FD_CLOCK=real` switches the
  clock. The exporter now writes `data/deals.json` (not `web/public/`, which
  would clash with the `/deals.json` page).
- [x] 2. Data-is-behind banner reads the snapshot's `pipeline.last_gf_at`
  against the real clock; static pages recompute "Checked X ago" in the
  browser from `data-checked-at` (builds happen at most daily when nothing
  changes).
- [x] 3. Shared pages and preview PNGs for real deal_ids at build time:
  `/og/:id.png` with satori 0.63.2 + resvg 2.6.2 (free, in Node; G56
  closed). Destination and stop-city names: static map (G3 closed).
- [x] 4. Deploy: `.github/workflows/site.yml` runs after each gf run, takes
  the newest `deals` artifact (gf.yml uploads it), redeploys with wrangler
  4.159.0 only when deals changed or the live copy is 20 h old
  (`web/scripts/should-deploy.mjs`), and checks the build first
  (`web/scripts/check-deploy-build.mjs`). Without the Cloudflare secrets it
  builds and stops. check.yml builds from an external snapshot too.
- [ ] 5. Watch two pipeline runs end to end, and a missed run showing the
  stale banner. Needs the owner's Cloudflare setup and the branches merged
  into `main` (scheduled workflows run only from `main`).
- [ ] Done when: public site shows live, allowlisted deals and updates after
  each run; tests pass; STATUS.md says product phase 1 shipped.

Verified locally 2026-11-28: built from the real export (9 deals) and from
the fixture; `check-deploy-build.mjs` ok on both; screenshots of the feed and
a deal page on real data look right; `astro check` 0 errors; 29 Playwright
tests pass; engine tests pass.

### Phase 5 · Product API core (started 2026-11-28)

- [x] 1. `api/`: wrangler 4.159.0, TypeScript, vitest 4.1.12 +
  @cloudflare/vitest-pool-workers 0.23.0 (local D1). No secrets in
  `wrangler.toml` (placeholder `database_id` for the owner).
- [x] 2. `api/migrations/0001_init.sql` = lld §4 (updated: nullable `stops`,
  the phase 3 fields, `rate` table).
- [x] 3. `POST /internal/ingest`: HMAC over the raw gzip bytes (±300 s),
  run_id idempotency (insert first in the batch), one batch, diff,
  ingest_runs row. Exporter now sends `Content-Type: application/gzip`.
  Fixed cross-language signature vector from Python.
- [x] 4. `GET /api/deals` (same rules as `web/src/data/query.ts`),
  `/api/deals/:id`, `/api/meta`, response shapes from `web/src/data/types.ts`
  written into lld §5 (G52).
- [x] 5. Auth start/verify/logout; email via an injectable sender (Resend by
  default; the provider is still an owner decision).
- [x] 6. `/api/me`, `PUT /api/me/prefs`, `/api/me/export`,
  `POST /api/me/delete`, `/u/:token` (GET confirms only; POST unsubscribes,
  one-click).
- [x] 7. Tests for all of it, incl. fixture + real export ingest, contract
  vs schema, cascades; `api` job in `check.yml`.
- [x] 8. Owner steps listed under "Blocked on owner"; then enable the POST.
- [ ] Done when: tests pass locally (yes: 34 Worker tests, `tsc` clean,
  engine and web suites pass) and in CI (run 46066015111: check, web and
  api jobs green); deployed Worker
  accepts real snapshots (proven locally: `wrangler dev` accepted the
  Python exporter's signed real snapshot, 9 deals, and refused a wrong key
  with 401; needs the owner's Cloudflare/D1 setup); sign-in works for the
  owner's address (needs the email provider and domain).

## Blocked on owner

- **Deferred: Cloudflare and email setup (owner, 2026-11-30: "do this
  later").** Everything below is free except a domain for email. Cloudflare
  API tokens, Pages, Workers and D1 cost nothing on the free plan; don't
  take "Workers Paid" ($5/month), and if any step asks for a card, stop and
  find another way (owner can't pay now). Order:
  1. Phase 4 steps ("Phase 4: put the site on Cloudflare Pages" below):
     account, Pages project, API token, GitHub secrets and variables.
  2. Phase 5 steps ("Phase 5: the API on Cloudflare" below): D1 database id,
     Worker secrets, deploy, engine ingest secrets.
  3. Email waits for a domain (Resend needs a verified one; a domain costs a
     few hundred rupees a year). Until then sign-in and alert emails can't
     go out; the engine's current deal emails are unaffected.
  4. Merge the build branches into `main` (owner says "merge"), then watch
     two gf → site runs and one real ingest.

- **Phase 5: the API on Cloudflare (2026-11-28).** All on free plans.
  1. D1: `cd api && npx wrangler login` then `npx wrangler d1 create
     faredrop`; put the printed `database_id` in `api/wrangler.toml` (an id,
     not a secret), then `npx wrangler d1 migrations apply faredrop --remote`.
     D1 free: 5 GB, 5 M rows read and 100 k written a day.
  2. Secrets, each with `npx wrangler secret put NAME` (type the value, never
     paste it into chat or the repo): `FAREDROP_INGEST_KEY`,
     `FAREDROP_LINK_KEY`, `FAREDROP_CODE_PEPPER` (each a long random string,
     e.g. from `openssl rand -hex 32`), and `EMAIL_API_KEY`.
  3. Email (provider still your call; the code uses Resend). Resend free:
     100 emails/day, 3,000/month, 3 domains, 10 requests/s; it needs a
     verified domain ("You must add and verify at least one domain"), so
     this needs the domain decision. Add SPF/DKIM (and a DMARC record) as
     Resend shows, then set `EMAIL_FROM` in `api/wrangler.toml`.
  4. `npx wrangler deploy` (Workers free: 100 k requests/day). Set
     `SITE_ORIGIN` in `wrangler.toml` to the site's address.
  5. GitHub secrets for the engine: `FAREDROP_INGEST_URL`
     (`https://<worker>/internal/ingest`) and `FAREDROP_INGEST_KEY` (same
     value as the Worker's). Then I add them to gf.yml's export step.

- **Phase 4: put the site on Cloudflare Pages (2026-11-28).** All free.
  1. Create a Cloudflare account (free plan) if you don't have one.
  2. Workers & Pages → Create → Pages → "Use direct upload" (not Git).
     Name the project `faredrop` (if taken, any name; use it below). Upload
     any small folder once to create it, or skip if the dashboard lets you.
     The address is `https://<name>.pages.dev`.
  3. My Profile → API Tokens → Create Token → Custom token: permission
     Account · Cloudflare Pages · Edit, for your account only. Copy it.
  4. Your account ID: the dashboard's right-hand side on Workers & Pages, or
     the URL after `dash.cloudflare.com/`.
  5. GitHub → repo Settings → Secrets and variables → Actions:
     - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
     - Variables (tab "Variables"): `PAGES_PROJECT` = the project name,
       `SITE_URL` = `https://<name>.pages.dev`.
  6. Say "merge": the build branches (product design, phases 0–4) go into
     `main`, because GitHub runs scheduled workflows (gf, site) only from
     `main`. Then I watch two runs end to end.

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
  `phase-1-foundations`, `phase-2-public-pages`, `phase-3-exporter`,
  `phase-4-site-live` and `phase-5-api-core` are pushed but not merged into
  `main`. Each branch builds on the previous one, so merging
  `phase-5-api-core` brings all of them. Merging puts the export step and
  the refactored `notify.py` on the hourly production run.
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

- 2026-11-28 · 5 · npm 11.5.1 crashes ("reading edgesOut") resolving
  vitest 4's optional peers; `api/.npmrc` sets `legacy-peer-deps=true`.
- 2026-11-28 · 5 · `@cloudflare/vitest-pool-workers` was renamed to
  `@cloudflare/vitest-plugin` (1.10.0 published 2026-11-27, too new to pin).
  0.23.0 works; migrate in a later phase.
- 2026-11-28 · 4–5 · Commits for phases 3, 4 and 5 were made and pushed on
  the strength of "lets build till phase 5", without asking before each.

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

- 2026-11-30 · owner · Cloudflare connectivity (phases 4–5 deploy) is done
  later, not now. No paid services: free Cloudflare plans only; email waits
  for a domain.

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

- 2026-11-30 · 4–5 · Owner deferred the Cloudflare setup; recorded the full
  to-do under "Blocked on owner" and the decision. Build paused at phase 6's
  needs.

- 2026-11-28 · 5 · Built phase 5 on `phase-5-api-core`: `api/` Worker
  (ingest with HMAC over raw gzip bytes, deals/meta, code sign-in with rate
  limits, me/prefs/export/delete, signed unsubscribe links, daily clean-up),
  D1 migration from lld §4 (updated), 34 vitest tests incl. a Python-made
  signature vector and a compare against the site's `filterDeals`; lld §5
  response bodies (G52). Ran the real export into `wrangler dev` end to end.
  Stopped at owner setup.

- 2026-11-28 · 4 · Built phase 4 on `phase-4-site-live`: real-data
  adapter, client-side freshness, build-time preview PNGs, full city names,
  site.yml deploy with change detection, deploy-build checks in CI. Tested
  locally on the real export. Stopped at the owner's Cloudflare setup and
  the merge to `main`; moving on to phase 5 meanwhile (it needs only 3).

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
