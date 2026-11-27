-- faredrop D1 schema: docs/lld.md section 4, verbatim (build phase 5,
-- 2026-11-28). Change lld section 4 first, then add a new migration.
-- Users and auth --------------------------------------------------------------
CREATE TABLE users (
  id            TEXT PRIMARY KEY,          -- random 128-bit, base32
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at    TEXT NOT NULL,
  verified_at   TEXT,
  plan          TEXT NOT NULL DEFAULT 'free',   -- 'free' | 'trial' | 'plus'
  plan_until    TEXT,                     -- trial/plus end; NULL for free
  consent_at    TEXT NOT NULL,            -- DPDP: when they agreed to the terms
  deleted_at    TEXT                      -- set briefly while purging
);
CREATE TABLE auth_codes (
  email         TEXT NOT NULL COLLATE NOCASE,
  code_hash     TEXT NOT NULL,            -- SHA-256(pepper || email || code)
  expires_at    TEXT NOT NULL,            -- +10 min
  attempts      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_auth_email ON auth_codes (email, created_at);
CREATE TABLE sessions (
  token_hash    TEXT PRIMARY KEY,         -- SHA-256 of the cookie value
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL             -- +30 days, sliding
);

-- Preferences -----------------------------------------------------------------
CREATE TABLE prefs (
  user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  origins        TEXT NOT NULL,           -- JSON array of airport codes, e.g. ["BOM","GOI","GOX"]
  regions        TEXT NOT NULL,           -- JSON array: gulf, sea, near, east, europe, aus
  nights_min     INTEGER NOT NULL DEFAULT 2,
  nights_max     INTEGER NOT NULL DEFAULT 21,
  min_saving     INTEGER NOT NULL DEFAULT 4000,   -- = MIN_ABS_SAVING
  instant_email  INTEGER NOT NULL DEFAULT 0,      -- Plus only
  weekly_digest  INTEGER NOT NULL DEFAULT 1,
  quiet_start    TEXT DEFAULT '23:00',            -- IST
  quiet_end      TEXT DEFAULT '07:00',
  paused_until   TEXT,                            -- unsubscribe "pause for a month"
  updated_at     TEXT NOT NULL
);

-- Deals mirrored from the engine (derived fields only) -------------------------
CREATE TABLE deals (
  deal_id      TEXT PRIMARY KEY,
  group_id     TEXT NOT NULL,
  origin       TEXT NOT NULL, destination TEXT NOT NULL, region TEXT NOT NULL,
  depart_date  TEXT NOT NULL, return_date TEXT NOT NULL, nights INTEGER NOT NULL,
  price        INTEGER NOT NULL, usual INTEGER, range_low INTEGER, range_high INTEGER,
  saving       INTEGER NOT NULL, saving_pct REAL NOT NULL,
  airline_name TEXT, stops INTEGER, via TEXT,   -- via: JSON array; stops NULL = not recorded
  usual_is_estimate INTEGER NOT NULL DEFAULT 0, found_by TEXT, owner_verdict TEXT,
  status       TEXT NOT NULL,             -- live | stale | ended
  detected_at  TEXT NOT NULL, checked_at TEXT NOT NULL,
  first_price  INTEGER NOT NULL,          -- price when first ingested
  card_html    TEXT,
  updated_run  TEXT NOT NULL
);
CREATE INDEX idx_deals_live ON deals (status, origin, region);
CREATE INDEX idx_deals_group ON deals (group_id);
CREATE TABLE route_prices (
  origin TEXT, destination TEXT, month TEXT, price INTEGER, fetched_at TEXT,
  PRIMARY KEY (origin, destination, month)
);
CREATE TABLE ingest_runs (
  run_id TEXT PRIMARY KEY, received_at TEXT NOT NULL,
  deals INTEGER, new_deals INTEGER, changed INTEGER, ended INTEGER, pipeline TEXT
);

-- What users do -----------------------------------------------------------------
CREATE TABLE saved (
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE, deal_id TEXT NOT NULL,
  saved_at TEXT NOT NULL, price_at_save INTEGER NOT NULL,
  PRIMARY KEY (user_id, deal_id)
);
CREATE TABLE hidden (           -- "Not interested"; also a preference signal
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE, deal_id TEXT NOT NULL,
  hidden_at TEXT NOT NULL, PRIMARY KEY (user_id, deal_id)
);
CREATE TABLE watches (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin TEXT NOT NULL, destination TEXT NOT NULL,
  target INTEGER NOT NULL, created_at TEXT NOT NULL,
  last_notified_price INTEGER, last_notified_at TEXT
);
CREATE INDEX idx_watch_route ON watches (origin, destination);
CREATE TABLE feedback (
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE, deal_id TEXT NOT NULL,
  verdict TEXT NOT NULL,         -- good | not_for_me | price_different
  at TEXT NOT NULL, PRIMARY KEY (user_id, deal_id)
);

-- Sending -------------------------------------------------------------------------
CREATE TABLE alerts_sent (
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE, deal_id TEXT NOT NULL,
  kind TEXT NOT NULL,            -- instant | digest | saved_change | watch
  sent_at TEXT NOT NULL, price INTEGER NOT NULL, provider_id TEXT,
  PRIMARY KEY (user_id, deal_id, kind)
);
CREATE INDEX idx_sent_user_time ON alerts_sent (user_id, sent_at);
CREATE TABLE send_queue (        -- held for quiet hours / the daily email cap
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL,
  payload TEXT NOT NULL, not_before TEXT NOT NULL, priority INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE email_counter (day TEXT PRIMARY KEY, sent INTEGER NOT NULL);

-- Payments (phase 4) ---------------------------------------------------------------
CREATE TABLE subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL, provider_sub_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,          -- active | cancelled_at_period_end | past_due | ended
  period_end TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE payments (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  amount_paise INTEGER NOT NULL, status TEXT NOT NULL, invoice_no TEXT, at TEXT NOT NULL
);

-- Rate limits (auth) -----------------------------------------------------------------
CREATE TABLE rate (
  key TEXT PRIMARY KEY,           -- e.g. 'start:email:<sha256>' or 'start:ip:<ip>'
  window_start TEXT NOT NULL, count INTEGER NOT NULL
);
