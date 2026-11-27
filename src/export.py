"""Export the product snapshot (docs/lld.md sections 2 and 3).

    python3 src/export.py [--db PATH] [--out PATH] [--now ISO] [--quiet]

Reads the engine database READ-ONLY (sqlite mode=ro: no schema, no
migrations, no WAL pragma), so it can't affect collection, --reparse or
dbstore.py's size guards. Writes data/deals.json (git-ignored: real data
never goes into the public repo; gf.yml hands it to site.yml, which builds
the site from it) and, only when FAREDROP_INGEST_URL and
FAREDROP_INGEST_KEY are both set, POSTs the same snapshot, gzip-compressed and
HMAC-signed, to the product's /internal/ingest. Neither value is ever printed.

What goes out: Google-confirmed deals (gf_status still/gone) on allowlisted
routes (export_rules), found or re-checked in the last 14 days, one row per
trip; Google's usual price and range; the latest Google price per allowlisted
route and month. Never: Travelpayouts-only deals, gf_cal_* (the calendar
experiment), gf_raw bodies, probe or simulate output.

Owner verdicts from the review page live in routes/verdicts.json (deal_id ->
"good" | "wrong"), checked in by hand; the site leaves "wrong" deals out of
"Fares we caught recently" (ui-spec G43, G55).
"""
import argparse
import gzip
import hashlib
import hmac
import json
import os
import sqlite3
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import config
import export_rules as rules

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "deals.json"
SCHEMA_FILE = ROOT / "api" / "schema" / "snapshot.schema.json"
VERDICTS_FILE = ROOT / "routes" / "verdicts.json"
WINDOW_DAYS = 14
SCHEMA_VERSION = 1


def connect_ro(path):
    """Open the engine DB so that nothing can be written through it."""
    conn = sqlite3.connect(f"file:{Path(path).resolve()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _verdicts():
    try:
        v = json.loads(VERDICTS_FILE.read_text())["verdicts"]
        return {k: x for k, x in v.items() if x in ("good", "wrong")}
    except Exception:                       # noqa: BLE001 - optional file
        return {}


def _airline_codes():
    """name -> IATA code from refdata (decoration; {} when not synced)."""
    try:
        import refdata
        return {n: c for c, n in refdata.airline_index().items() if n}
    except Exception:                       # noqa: BLE001 - cosmetic only
        return {}


def _int(x):
    return None if x is None else int(round(x))


def select_deals(conn, now):
    """docs/lld.md 2.2, one row per trip (the newest find wins: a trip seen
    again materially cheaper is a new deal row, and the newer one carries
    the current price and Google status)."""
    since = now - timedelta(days=WINDOW_DAYS)
    rows = conn.execute("""
        SELECT d.*, q.usual AS q_usual, q.range_low, q.range_high,
               q.airline AS q_airline, q.via AS q_via, q.reason AS q_reason,
               q.fetched_at AS q_fetched_at
        FROM deal d
        LEFT JOIN gf_quote q ON q.id = -d.observation_id
        WHERE d.source = 'google_flights'
          AND d.gf_status IN ('still', 'gone')
        ORDER BY d.detected_at, d.id""").fetchall()
    newest = {}
    for r in rows:
        if not rules.exported(r["origin"], r["destination"]):
            continue
        if not (r["depart_date"] and r["return_date"]):
            continue
        seen = max(filter(None, (rules.parse_ts(r["detected_at"]),
                                 rules.parse_ts(r["gf_checked_at"]))))
        if seen < since:
            continue
        key = rules.deal_id(r["origin"], r["destination"], r["depart_date"],
                            r["return_date"])
        newest[key] = r                     # ordered by detected_at: last wins
    return newest


def latest_quotes(conn, keys):
    """(origin, destination, depart, return) -> latest gf_quote fetched_at."""
    out = {}
    for r in conn.execute(
            "SELECT origin, destination, depart_date, return_date,"
            " MAX(fetched_at) AS at FROM gf_quote"
            " GROUP BY origin, destination, depart_date, return_date"):
        k = rules.deal_id(r["origin"], r["destination"], r["depart_date"],
                          r["return_date"])
        if k in keys:
            out[k] = r["at"]
    return out


def build_deal(key, r, last_quote, now, names):
    airlines, airports, places, codes, verdicts = names
    price = _int(r["price"])
    usual = _int(r["baseline_p50"] if r["baseline_p50"] is not None
                 else r["q_usual"])
    saving = usual - price if usual is not None else 0
    via_text = r["gf_via"] if r["gf_via"] is not None else r["q_via"]
    via = rules.via_list(via_text)
    airline_name = r["gf_airline"] or r["q_airline"]
    checked = max(filter(None, (rules.parse_ts(r["gf_checked_at"]),
                                rules.parse_ts(last_quote),
                                rules.parse_ts(r["detected_at"]))))
    low, high = _int(r["range_low"]), _int(r["range_high"])
    if low is None or high is None:
        low = high = None
    dep = rules.parse_day(r["depart_date"])
    ret = rules.parse_day(r["return_date"])
    out = {
        "deal_id": key,
        "group_id": key,                    # set by group_ids() afterwards
        "origin": r["origin"], "destination": r["destination"],
        "depart_date": r["depart_date"], "return_date": r["return_date"],
        "nights": (ret - dep).days,
        "price": price, "usual": usual,
        "usual_is_estimate": r["q_usual"] is None,
        "range_low": low, "range_high": high,
        "saving": saving,
        "saving_pct": round(saving / usual * 100, 1) if usual else 0.0,
        "airline": codes.get(airline_name), "airline_name": airline_name,
        "stops": None if via is None else len(via), "via": via,
        "status": rules.status(r["gf_status"], r["depart_date"],
                               rules.iso_z(checked), now),
        "found_by": r["q_reason"],
        "owner_verdict": verdicts.get(key),
        "detected_at": rules.iso_z(rules.parse_ts(r["detected_at"])),
        "checked_at": rules.iso_z(checked),
        "card_html": None,
    }
    out["card_html"] = card_html(r, out, now, airlines, airports, places)
    return out


def card_html(r, deal, now, airlines, airports, places):
    """notify._card for this deal, with departure distance as of now (the
    row's dtd is from when the deal was found)."""
    import notify
    d = dict(r)
    d["range_low"], d["range_high"] = deal["range_low"], deal["range_high"]
    dep = rules.parse_day(r["depart_date"])
    d["dtd"] = (dep - rules.today_ist(now)).days if dep else None
    return notify._card(d, airlines, airports, places).strip()


def route_prices(conn, now):
    """docs/lld.md 2.5: Google's cheapest per allowlisted route and month."""
    since = rules.iso_z(now - timedelta(days=WINDOW_DAYS))
    lo, hi = config.GF_NIGHTS
    out = []
    for r in conn.execute("""
            SELECT origin, destination, substr(depart_date, 1, 7) AS month,
                   MIN(price) AS price, MAX(fetched_at) AS fetched_at
            FROM gf_quote
            WHERE replace(fetched_at, 'Z', '+00:00') >= replace(?, 'Z', '+00:00')
              AND price IS NOT NULL AND nights BETWEEN ? AND ?
            GROUP BY origin, destination, month
            ORDER BY origin, destination, month""", (since, lo, hi)):
        if rules.exported(r["origin"], r["destination"]):
            out.append({"origin": r["origin"], "destination": r["destination"],
                        "month": r["month"], "price": _int(r["price"]),
                        "fetched_at": rules.iso_z(rules.parse_ts(r["fetched_at"]))})
    return out


def pipeline(conn, now):
    def one(sql, *a):
        return conn.execute(sql, a).fetchone()[0]
    last_collect = one("SELECT MAX(fetched_at) FROM fare_observation")
    last_gf = one("SELECT MAX(fetched_at) FROM gf_raw WHERE ok = 1")
    today = now.date().isoformat()          # the budget's day is UTC
    return {
        "last_collect_at": last_collect and rules.iso_z(rules.parse_ts(last_collect)),
        "last_gf_at": last_gf and rules.iso_z(rules.parse_ts(last_gf)),
        "gf_answered_today": one("SELECT count(*) FROM gf_raw WHERE ok = 1"
                                 " AND substr(fetched_at, 1, 10) = ?", today),
        "gf_budget": config.GF_DAILY_LOOKUPS,
        "dup_rule": {"days": config.NOTIFY_DUP_DAYS,
                     "depart_days": config.NOTIFY_DUP_DEPART_DAYS,
                     "cheaper": config.NOTIFY_DUP_CHEAPER},
    }


def ops(conn, now):
    """Counts for the ops health page (ui-spec G26). No user data."""
    days = []
    for i in range(6, -1, -1):
        day = (now - timedelta(days=i)).date().isoformat()
        asked, answered = conn.execute(
            "SELECT count(*), COALESCE(SUM(ok), 0) FROM gf_raw"
            " WHERE substr(fetched_at, 1, 10) = ?", (day,)).fetchone()
        days.append({"day": day, "asked": asked, "answered": answered})
    return {"gf_days": days}


def export(conn, now):
    from notify import _names, _places
    airlines, airports = _names()
    names = (airlines, airports, _places(), _airline_codes(), _verdicts())
    rows = select_deals(conn, now)
    quotes = latest_quotes(conn, set(rows))
    deals = [build_deal(k, r, quotes.get(k), now, names)
             for k, r in rows.items()]
    groups = rules.group_ids(deals)
    for d in deals:
        d["group_id"] = groups[d["deal_id"]]
    deals.sort(key=lambda d: (-d["saving_pct"], d["deal_id"]))
    stamp = rules.iso_z(now)
    return {
        "schema": SCHEMA_VERSION,
        "run_id": "gf-" + (os.environ.get("GITHUB_RUN_ID") or stamp),
        "generated_at": stamp,
        "pipeline": pipeline(conn, now),
        "ops": ops(conn, now),
        "deals": deals,
        "route_prices": route_prices(conn, now),
    }


# --- validation: the small subset of JSON Schema the contract uses ---------

_TYPES = {"object": dict, "array": list, "string": str, "boolean": bool,
          "null": type(None)}


def _type_ok(value, t):
    if t == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if t == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    return isinstance(value, _TYPES[t])


def validate(value, schema, path="$", defs=None):
    """Errors (list of str) for `value` against `schema`. Supports type,
    enum, pattern, minimum, required, properties, additionalProperties,
    items and $ref to #/$defs; enough for api/schema/snapshot.schema.json
    without a dependency."""
    import re
    defs = defs if defs is not None else schema.get("$defs", {})
    if "$ref" in schema:
        schema = defs[schema["$ref"].split("/")[-1]]
    errs = []
    types = schema.get("type")
    if types is not None:
        types = types if isinstance(types, list) else [types]
        if not any(_type_ok(value, t) for t in types):
            return [f"{path}: {type(value).__name__} is not {'/'.join(types)}"]
    if "enum" in schema and value not in schema["enum"]:
        errs.append(f"{path}: {value!r} not in {schema['enum']}")
    if isinstance(value, str) and "pattern" in schema \
            and not re.search(schema["pattern"], value):
        errs.append(f"{path}: {value!r} doesn't match {schema['pattern']}")
    if _type_ok(value, "number") and "minimum" in schema \
            and value < schema["minimum"]:
        errs.append(f"{path}: {value} < {schema['minimum']}")
    if isinstance(value, dict):
        for k in schema.get("required", []):
            if k not in value:
                errs.append(f"{path}: missing {k}")
        props = schema.get("properties", {})
        for k, v in value.items():
            if k in props:
                errs += validate(v, props[k], f"{path}.{k}", defs)
            elif schema.get("additionalProperties") is False:
                errs.append(f"{path}: unexpected key {k}")
    if isinstance(value, list) and "items" in schema:
        for i, v in enumerate(value):
            errs += validate(v, schema["items"], f"{path}[{i}]", defs)
    return errs


def check(snap):
    errs = validate(snap, json.loads(SCHEMA_FILE.read_text()))
    ids = {d["deal_id"] for d in snap.get("deals", [])}
    for d in snap.get("deals", []):
        if not rules.exported(d["origin"], d["destination"]):
            errs.append(f"{d['deal_id']}: route outside the export allowlist")
        if d["group_id"] not in ids:
            errs.append(f"{d['deal_id']}: group_id names no exported deal")
    return errs


# --- transport --------------------------------------------------------------

def sign(key, timestamp, body):
    """docs/lld.md 3: hex HMAC-SHA256 of '<timestamp>.' + body, where body is
    the exact bytes sent (gzip-compressed JSON)."""
    return hmac.new(key.encode(), str(timestamp).encode() + b"." + body,
                    hashlib.sha256).hexdigest()


def post(snap, url, key, opener=urllib.request.urlopen):
    body = gzip.compress(json.dumps(snap, separators=(",", ":")).encode())
    ts = int(time.time())
    req = urllib.request.Request(url, data=body, method="POST", headers={
        # application/gzip, not Content-Encoding: gzip, so no proxy or
        # runtime decompresses the body before the Worker checks the HMAC
        # over the exact bytes sent.
        "Content-Type": "application/gzip",
        "X-Faredrop-Timestamp": str(ts),
        "X-Faredrop-Signature": sign(key, ts, body)})
    with opener(req, timeout=30) as resp:
        return resp.status


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--db", default=str(config.DB_PATH))
    p.add_argument("--out", default=str(OUT))
    p.add_argument("--now", help="ISO time to export as of (tests, replays)")
    p.add_argument("--quiet", action="store_true")
    a = p.parse_args(argv)
    now = rules.parse_ts(a.now) if a.now else datetime.now(timezone.utc)
    if not Path(a.db).exists():
        print(f"export: no database at {a.db}", file=sys.stderr)
        return 1
    conn = connect_ro(a.db)
    try:
        snap = export(conn, now)
    finally:
        conn.close()
    errs = check(snap)
    if errs:
        for e in errs[:20]:
            print("export: invalid:", e, file=sys.stderr)
        return 1
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(snap, ensure_ascii=False, indent=1) + "\n")
    tmp.replace(out)
    by = {}
    for d in snap["deals"]:
        by[d["status"]] = by.get(d["status"], 0) + 1
    if not a.quiet:
        print(f"export: {len(snap['deals'])} deals {by}, "
              f"{len({d['group_id'] for d in snap['deals']})} groups, "
              f"{len(snap['route_prices'])} route prices -> {out}")
    url, key = (os.environ.get("FAREDROP_INGEST_URL"),
                os.environ.get("FAREDROP_INGEST_KEY"))
    if url and key:
        try:
            print(f"export: ingest answered {post(snap, url, key)}")
        except Exception as e:              # noqa: BLE001 - never echo the URL
            code = getattr(e, "code", None)
            print(f"export: ingest failed ({type(e).__name__}"
                  f"{f' {code}' if code else ''})", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
