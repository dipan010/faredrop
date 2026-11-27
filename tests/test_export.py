"""Token-free checks for the product exporter (src/export.py, export_rules.py).
Builds a throwaway engine DB, never touches data/faredrop.db.

Run: python3 tests/test_export.py
"""
import sys  # noqa: E402 - the pipeline's modules live in src/
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import hashlib
import json
import random
import tempfile
from datetime import date, datetime, timedelta, timezone

import config
import db
import export
import export_rules as rules
import notify

ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 11, 28, 10, 0, tzinfo=timezone.utc)
FAILED = []


def check(name, cond):
    print(("  ok    " if cond else "  FAIL  ") + name)
    if not cond:
        FAILED.append(name)


def ts(hours_ago):
    return (NOW - timedelta(hours=hours_ago)).isoformat(timespec="seconds")


def add_deal(conn, o, d, dep, ret, price, usual, *, status="still",
             detected=2, checked=2, via="", airline="IndiGo", rng=(None, None),
             reason="discovery", source="google_flights", q_usual="same"):
    q_usual = usual if q_usual == "same" else q_usual
    nights = (date.fromisoformat(ret) - date.fromisoformat(dep)).days
    raw = conn.execute(
        "INSERT INTO gf_raw (origin, destination, depart_date, return_date,"
        " filtered, purpose, fetched_at, ok) VALUES (?,?,?,?,0,'judge',?,1)",
        (o, d, dep, ret, ts(detected))).lastrowid
    qid = conn.execute(
        "INSERT INTO gf_quote (raw_id, origin, destination, depart_date,"
        " return_date, nights, fetched_at, reason, price, usual, range_low,"
        " range_high, airline, via) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (raw, o, d, dep, ret, nights, ts(detected), reason, price, q_usual,
         rng[0], rng[1], airline, via)).lastrowid
    conn.execute(
        "INSERT INTO deal (observation_id, origin, destination, depart_date,"
        " return_date, trip_class, price, baseline_p50, discount_pct,"
        " abs_saving, dtd, kind, flags, detected_at, gf_price, gf_status,"
        " gf_airline, gf_via, gf_checked_at, source)"
        " VALUES (?,?,?,?,?,0,?,?,?,?,30,'drop','[]',?,?,?,?,?,?,?)",
        (-qid, o, d, dep, ret, price, usual, (1 - price / usual) * 100,
         usual - price, ts(detected), price, status, airline, via,
         ts(checked) if checked is not None else None, source))


def build_db(path):
    conn = db.connect(path)
    # Live, with a range; and its near-date sibling (same group, dearer).
    add_deal(conn, "BOM", "SGN", "2027-04-05", "2027-04-11", 25218, 35948,
             rng=(30500, 44000), via="", airline="Vietjet")
    add_deal(conn, "BOM", "SGN", "2027-04-09", "2027-04-15", 26100, 35948,
             via="", airline="Vietjet")
    # Same route, a month later: its own group.
    add_deal(conn, "BOM", "SGN", "2027-05-10", "2027-05-16", 24000, 35000)
    # Stale: confirmed 5 days ago, not checked since.
    add_deal(conn, "GOX", "BKK", "2026-12-03", "2026-12-22", 35232, 53679,
             detected=120, checked=120, via="HYD")
    # Ended twice over: Google says gone; and one already departed.
    add_deal(conn, "GOI", "DXB", "2027-01-10", "2027-01-15", 20000, 30000,
             status="gone")
    add_deal(conn, "BLR", "DXB", "2026-11-28", "2026-12-02", 20000, 30000)
    # Found 30 days ago but re-checked yesterday: stays (lld 2.2, BOM->SGN).
    add_deal(conn, "CCU", "FRA", "2027-01-24", "2027-01-28", 58831, 79366,
             detected=24 * 30, checked=20, via="AUH", q_usual=None)
    # Found and last checked 20 days ago: drops out.
    add_deal(conn, "MAA", "SIN", "2027-02-01", "2027-02-06", 15000, 22000,
             detected=24 * 20, checked=24 * 20)
    # The same trip found twice: the newer, cheaper row wins.
    add_deal(conn, "HYD", "DOH", "2027-03-01", "2027-03-06", 30000, 40000,
             detected=48, checked=48)
    add_deal(conn, "HYD", "DOH", "2027-03-01", "2027-03-06", 27000, 40000,
             detected=3, checked=3, via="DXB")
    # Not exported: 14 Nov origins and destinations, Travelpayouts-only,
    # unconfirmed.
    add_deal(conn, "DEL", "SGN", "2027-03-01", "2027-03-06", 20000, 30000)
    add_deal(conn, "AMD", "AMS", "2026-12-23", "2026-12-30", 65943, 79570)
    add_deal(conn, "BOM", "BJS", "2027-03-01", "2027-03-06", 40000, 60000)
    add_deal(conn, "BOM", "PAR", "2027-03-01", "2027-03-06", 40000, 60000,
             source="travelpayouts")
    add_deal(conn, "BOM", "LON", "2027-03-01", "2027-03-06", 40000, 60000,
             status="skipped")
    # Calendar experiment data: must never appear anywhere in the export.
    cal = conn.execute("INSERT INTO gf_cal_raw (origin, destination, nights,"
                       " anchor_date, fetched_at, ok) VALUES ('BOM','KUL',7,"
                       "'2027-01-01',?,1)", (ts(1),)).lastrowid
    conn.execute("INSERT INTO gf_cal_price (raw_id, origin, destination,"
                 " depart_date, return_date, price, fetched_at) VALUES"
                 " (?,'BOM','KUL','2027-01-03','2027-01-10',9999,?)",
                 (cal, ts(1)))
    conn.commit()
    conn.close()


def old_near_duplicates(deals, sent):
    """notify.near_duplicates' loop as it was before export_rules (3bcb1e0)."""
    keep, skip = [], []
    for d in deals:
        dep = notify._day(d["depart_date"])
        dup = dep is not None and any(
            when is not None
            and abs((dep - when).days) <= config.NOTIFY_DUP_DEPART_DAYS
            and d["price"] > price * (1 - config.NOTIFY_DUP_CHEAPER)
            for when, price in sent.get((d["origin"], d["destination"]), []))
        (skip if dup else keep).append(d)
        if not dup:
            sent.setdefault((d["origin"], d["destination"]), []).append(
                (dep, d["price"]))
    return keep, skip


def main():
    print("rules")
    check("14 Nov origins and destinations are not exported",
          not rules.exported("DEL", "SGN") and not rules.exported("AMD", "AMS")
          and not rules.exported("BOM", "BJS") and rules.exported("GOX", "BKK"))
    check("allowlist is 8 origins x 25 destinations, all with a region",
          len(rules.EXPORT_ORIGINS) == 8 and len(rules.EXPORT_DESTINATIONS) == 25
          and set(rules.REGION) == set(rules.EXPORT_DESTINATIONS))
    check("allowlist matches docs/lld.md 2.2", all(
        f'"{c}"' in (ROOT / "docs" / "lld.md").read_text()
        for c in rules.EXPORT_ORIGINS | rules.EXPORT_DESTINATIONS))
    s = rules.status
    check("status: live when still, future and checked within 72 h",
          s("still", "2027-01-01", ts(71), NOW) == "live")
    check("status: stale after 72 h", s("still", "2027-01-01", ts(73), NOW) == "stale")
    check("status: ended when gone", s("gone", "2027-01-01", ts(1), NOW) == "ended")
    check("status: ended on the departure day (India's date)",
          s("still", "2026-11-28", ts(1), NOW) == "ended")
    late = datetime(2026, 11, 28, 20, 0, tzinfo=timezone.utc)   # 01:30 IST 29th
    check("status: India's date rolls over before UTC's",
          s("still", "2026-11-29", late.isoformat(), late) == "ended")

    rnd = random.Random(7)
    same = True
    for _ in range(300):
        deals = [{"origin": "BOM", "destination": rnd.choice(["SGN", "DXB"]),
                  "depart_date": (date(2027, 1, 1) + timedelta(
                      days=rnd.randint(0, 40))).isoformat(),
                  "price": rnd.randint(18000, 30000)} for _ in range(6)]
        sent = {("BOM", "SGN"): [(date(2027, 1, rnd.randint(1, 28)), 25000)]}
        a = old_near_duplicates(deals, {k: list(v) for k, v in sent.items()})
        b = rules.split_near_duplicates(deals, {k: list(v) for k, v in sent.items()})
        same = same and a == b
    check("near-duplicate split equals notify's old behaviour (300 cases)", same)

    print("export")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "engine.db"
        build_db(path)
        before = hashlib.sha256(path.read_bytes()).hexdigest()
        out = Path(tmp) / "deals.json"
        rc = export.main(["--db", str(path), "--out", str(out),
                          "--now", NOW.isoformat(), "--quiet"])
        check("export exits 0", rc == 0)
        check("the engine DB is byte-for-byte unchanged",
              hashlib.sha256(path.read_bytes()).hexdigest() == before)
        wal = Path(str(path) + "-wal")
        check("no write-ahead log was created",
              not wal.exists() or wal.stat().st_size == 0)
        conn = export.connect_ro(path)
        try:
            conn.execute("INSERT INTO deal (observation_id, origin, destination,"
                         " trip_class, price, baseline_p50, discount_pct, kind,"
                         " detected_at) VALUES (1,'A','B',0,1,1,0,'drop','x')")
            check("the exporter's connection can't write", False)
        except Exception:                   # noqa: BLE001
            check("the exporter's connection can't write", True)
        conn.close()

        snap = json.loads(out.read_text())
        ids = {d["deal_id"]: d for d in snap["deals"]}
        check("schema-valid (export.check)", export.check(snap) == [])
        check("only allowlisted routes",
              all(rules.exported(d["origin"], d["destination"]) for d in snap["deals"])
              and all(rules.exported(r["origin"], r["destination"])
                      for r in snap["route_prices"]))
        check("not exported: 14 Nov cities, Travelpayouts, unconfirmed",
              not any(k.startswith(("DEL-", "AMD-")) or "-BJS-" in k
                      or k.startswith(("BOM-PAR", "BOM-LON")) for k in ids))
        check("no calendar data anywhere",
              "KUL" not in out.read_text() and "9,999" not in out.read_text()
              and "9999" not in out.read_text())
        check("found weeks ago but re-checked recently stays",
              "CCU-FRA-2027-01-24-2027-01-28" in ids)
        check("found and checked 20 days ago drops out",
              "MAA-SIN-2027-02-01-2027-02-06" not in ids)
        hd = [d for d in snap["deals"] if d["origin"] == "HYD"]
        check("one row per trip; the newer, cheaper find wins",
              len(hd) == 1 and hd[0]["price"] == 27000 and hd[0]["via"] == ["DXB"])
        st = {k: d["status"] for k, d in ids.items()}
        check("statuses: live / stale / ended (gone) / ended (departed)",
              st["BOM-SGN-2027-04-05-2027-04-11"] == "live"
              and st["GOX-BKK-2026-12-03-2026-12-22"] == "stale"
              and st["GOI-DXB-2027-01-10-2027-01-15"] == "ended"
              and st["BLR-DXB-2026-11-28-2026-12-02"] == "ended")
        a, b, c = (ids["BOM-SGN-2027-04-05-2027-04-11"],
                   ids["BOM-SGN-2027-04-09-2027-04-15"],
                   ids["BOM-SGN-2027-05-10-2027-05-16"])
        check("near dates group under the cheapest; a month later is its own",
              a["group_id"] == b["group_id"] == a["deal_id"]
              and c["group_id"] == c["deal_id"])
        check("every group_id names an exported deal",
              all(d["group_id"] in ids for d in snap["deals"]))
        check("saving, saving_pct, nights, stops and via",
              a["saving"] == 10730 and a["saving_pct"] == 29.8 and a["nights"] == 6
              and a["stops"] == 0 and a["via"] == []
              and ids["GOX-BKK-2026-12-03-2026-12-22"]["via"] == ["HYD"]
              and ids["GOX-BKK-2026-12-03-2026-12-22"]["stops"] == 1)
        check("range carried from Google; null when Google gave none",
              (a["range_low"], a["range_high"]) == (30500, 44000)
              and b["range_low"] is None and b["range_high"] is None)
        check("usual_is_estimate only when Google gave no usual",
              ids["CCU-FRA-2027-01-24-2027-01-28"]["usual_is_estimate"] is True
              and a["usual_is_estimate"] is False)
        check("owner verdicts from routes/verdicts.json",
              ids["CCU-FRA-2027-01-24-2027-01-28"]["owner_verdict"] == "wrong"
              and a["owner_verdict"] is None)
        check("found_by from the finding lookup", a["found_by"] == "discovery")
        check("card_html is the email card, departure counted from today",
              "BOM" in a["card_html"] and "SGN" in a["card_html"]
              and "departs in 30 days" not in a["card_html"])
        check("timestamps are UTC with Z",
              snap["generated_at"] == "2026-11-28T10:00:00Z"
              and all(d["checked_at"].endswith("Z") for d in snap["deals"]))
        check("pipeline carries the near-duplicate rule (G36)",
              snap["pipeline"]["dup_rule"] == {
                  "days": config.NOTIFY_DUP_DAYS,
                  "depart_days": config.NOTIFY_DUP_DEPART_DAYS,
                  "cheaper": config.NOTIFY_DUP_CHEAPER})
        check("route prices: Google data only, allowlisted, by month",
              {(r["origin"], r["destination"], r["month"]) for r in snap["route_prices"]}
              >= {("BOM", "SGN", "2027-04"), ("BOM", "SGN", "2027-05")})
        check("fixture passes the same schema",
              export.check(json.loads((ROOT / "docs" / "fixtures" /
                                       "snapshot.sample.json").read_text())) == [])
        bad = dict(snap, deals=[dict(snap["deals"][0], status="maybe")])
        check("schema check catches a bad status", export.check(bad) != [])

        print("transport")
        import hmac, hashlib as hl
        check("signature is hex HMAC-SHA256 of '<ts>.' + body",
              export.sign("k", 1700000000, b"body")
              == hmac.new(b"k", b"1700000000.body", hl.sha256).hexdigest())
        seen = {}

        class Resp:
            status = 202
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def opener(req, timeout):
            seen["req"] = req
            return Resp()
        code = export.post(snap, "https://example.invalid/internal/ingest",
                           "test-key", opener=opener)
        req = seen["req"]
        ts_h = req.get_header("X-faredrop-timestamp")
        check("POST is gzip, signed over the bytes sent",
              code == 202 and req.get_header("Content-type") == "application/gzip"
              and req.get_header("Content-encoding") is None
              and req.get_header("X-faredrop-signature")
              == export.sign("test-key", ts_h, req.data))

    print()
    if FAILED:
        print(f"{len(FAILED)} failed")
        sys.exit(1)
    print("all checks passed")


if __name__ == "__main__":
    main()
