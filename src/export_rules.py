"""The product's export rules: pure functions, no I/O (docs/lld.md 2.2-2.4).

Which routes the product shows, how a deal's status is decided, how deals are
identified and grouped, and the near-duplicate test that notify.py's email
rule also uses, so there is one source of truth for "same trip, nearby date".

The allowlists are deliberately NOT config.ALERT_ORIGINS: that set grew with
the 14 Nov cities, which the product doesn't show (user, 2026-11-14).
Widening the product means changing these sets on purpose.
"""
from datetime import date, datetime, timedelta, timezone

import config

EXPORT_ORIGINS = frozenset({"BLR", "MAA", "COK", "HYD", "GOI", "GOX", "BOM",
                            "CCU"})
# The original 25 of routes/gf_routes.json (2026-10-12).
EXPORT_DESTINATIONS = frozenset({
    "DXB", "AUH", "SHJ", "DOH", "MCT", "BAH", "KWI",
    "SIN", "KUL", "BKK", "HKT", "DPS", "SGN",
    "CMB", "MLE", "KTM",
    "HKG", "TYO", "SEL",
    "LON", "PAR", "FRA", "AMS", "IST",
    "SYD"})

# docs/lld.md 4, mirrored in web/src/data/places.ts and api/src/regions.ts.
REGION = {}
for _region, _codes in (
        ("gulf", ("DXB", "AUH", "SHJ", "DOH", "MCT", "BAH", "KWI")),
        ("sea", ("SIN", "KUL", "BKK", "HKT", "DPS", "SGN")),
        ("near", ("CMB", "MLE", "KTM")),
        ("east", ("HKG", "TYO", "SEL")),
        ("europe", ("LON", "PAR", "FRA", "AMS", "IST")),
        ("aus", ("SYD",))):
    for _c in _codes:
        REGION[_c] = _region

# A live deal not looked up again for this long shows as 'stale' ("data is
# behind"); web/src/data/format.ts BEHIND_HOURS is the same number.
STALE_HOURS = 72


def exported(origin, destination):
    return origin in EXPORT_ORIGINS and destination in EXPORT_DESTINATIONS


def parse_ts(text):
    """An engine timestamp ('...Z', '...+00:00' or naive UTC) as aware UTC."""
    if not text:
        return None
    t = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def iso_z(t):
    return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_day(text):
    try:
        return date.fromisoformat(str(text)[:10])
    except (TypeError, ValueError):
        return None


def today_ist(now):
    """The product's "today" is India's: a trip leaving today has gone."""
    return (now.astimezone(timezone.utc) + timedelta(hours=5, minutes=30)).date()


def status(gf_status, depart_date, checked_at, now):
    """docs/lld.md 2.3: 'live', 'stale' or 'ended'."""
    dep = parse_day(depart_date)
    if gf_status == "gone" or dep is None or dep <= today_ist(now):
        return "ended"
    checked = parse_ts(checked_at)
    if checked is None or now - checked > timedelta(hours=STALE_HOURS):
        return "stale"
    return "live"


def deal_id(origin, destination, depart_date, return_date):
    return f"{origin}-{destination}-{depart_date}-{return_date}"


def near(dep_a, dep_b):
    """Same route departing within NOTIFY_DUP_DEPART_DAYS: the shared test
    behind notify's email rule and the product's groups."""
    return (dep_a is not None and dep_b is not None
            and abs((dep_a - dep_b).days) <= config.NOTIFY_DUP_DEPART_DAYS)


def split_near_duplicates(deals, sent):
    """notify.near_duplicates without the query: `sent` maps (origin,
    destination) to [(depart day, price), ...] already emailed. A deal is
    skipped when one of those is near it and it isn't NOTIFY_DUP_CHEAPER
    cheaper; each kept deal joins `sent` for the rest of the batch.
    Returns (keep, skip); `sent` is updated in place."""
    keep, skip = [], []
    for d in deals:
        dep = parse_day(d["depart_date"])
        dup = dep is not None and any(
            near(dep, when)
            and d["price"] > price * (1 - config.NOTIFY_DUP_CHEAPER)
            for when, price in sent.get((d["origin"], d["destination"]), []))
        (skip if dup else keep).append(d)
        if not dup:
            sent.setdefault((d["origin"], d["destination"]), []).append(
                (dep, d["price"]))
    return keep, skip


def group_ids(deals):
    """deal_id -> group_id (docs/lld.md 2.4). Per route, the cheapest deal
    not yet grouped anchors a group; every ungrouped deal departing near the
    anchor joins it. The group_id is the anchor's deal_id, so every group_id
    names a deal in the same list. `deals` need deal_id, origin, destination,
    depart_date and price."""
    out = {}
    by_route = {}
    for d in deals:
        by_route.setdefault((d["origin"], d["destination"]), []).append(d)
    for route_deals in by_route.values():
        order = sorted(route_deals, key=lambda d: (d["price"], d["depart_date"],
                                                   d["deal_id"]))
        for anchor in order:
            if anchor["deal_id"] in out:
                continue
            a_dep = parse_day(anchor["depart_date"])
            out[anchor["deal_id"]] = anchor["deal_id"]
            for d in order:
                if d["deal_id"] not in out and near(parse_day(d["depart_date"]),
                                                    a_dep):
                    out[d["deal_id"]] = anchor["deal_id"]
    return out


def via_list(via):
    """gf_quote/deal 'via' text ('' non-stop, 'HYD' or 'DOH,IST') as a list;
    None when unknown."""
    if via is None:
        return None
    return [v for v in str(via).split(",") if v]
