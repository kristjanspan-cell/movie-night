"""Collect films and series streaming in Slovenia, plus well-known ones for rating. Safe to stop and rerun."""
import concurrent.futures as cf, datetime, json, os, threading, time
from tmdb import HERE, get

REGION = "SI"
SERVICES = {8: "Netflix", 1899: "HBO Max", 337: "Disney+", 1773: "SkyShowtime", 119: "Prime Video", 350: "Apple TV"}
MIN_VOTES = {"movie": 400, "tv": 150}
MIN_SCORE = 6.4
WIDER = {"Apple TV": ({"movie": 25, "tv": 15}, 5.8)}   # small catalogue, and the one in use: take nearly all of it
KNOWN_PAGES = {"movie": 100, "tv": 30}          # 20 titles a page, most voted first
CACHE = os.path.join(HERE, "cache")
DETAILS = os.path.join(CACHE, "details")
KEEP_DAYS = 6                                    # details older than this are fetched again
_lock, _next = threading.Lock(), [0.0]


def slow_get(path, **q):                         # at most 30 requests a second
    with _lock:
        now = time.monotonic()
        wait = max(0, _next[0] - now)
        _next[0] = max(now, _next[0]) + 1 / 30
    time.sleep(wait)
    return get(path, **q)


def pages(pool, kind, last, **q):
    q = dict(q, include_adult="false", sort_by="vote_count.desc")
    first = slow_get(f"/discover/{kind}", page=1, **q)
    n = min(last, first["total_pages"])
    rest = pool.map(lambda p: slow_get(f"/discover/{kind}", page=p, **q), range(2, n + 1))
    return [r["id"] for d in [first, *rest] for r in d["results"]]


def detail(kind, i):
    f = os.path.join(DETAILS, f"{kind}-{i}.json")
    if os.path.exists(f) and time.time() - os.path.getmtime(f) < KEEP_DAYS * 86400:
        return
    try:
        d = slow_get(f"/{kind}/{i}", language="en-US",
                     append_to_response="credits,keywords,videos,watch/providers,external_ids")
    except LookupError:
        return
    d["watch/providers"] = d["watch/providers"]["results"].get(REGION, {})
    d["credits"] = {"cast": d["credits"]["cast"][:6],
                    "crew": [c for c in d["credits"]["crew"] if c["job"] == "Director"]}
    with open(f + ".part", "w") as out:
        json.dump(d, out)
    os.replace(f + ".part", f)


def main():
    os.makedirs(DETAILS, exist_ok=True)
    found = {}
    with cf.ThreadPoolExecutor(12) as pool:
        for kind in ("movie", "tv"):
            on = {}
            for sid, name in SERVICES.items():
                votes, score = WIDER.get(name, (MIN_VOTES, MIN_SCORE))
                ids = pages(pool, kind, 60, watch_region=REGION, with_watch_providers=sid,
                            with_watch_monetization_types="flatrate",
                            **{"vote_count.gte": votes[kind], "vote_average.gte": score})
                on[name] = ids
                print(kind, name, len(ids), flush=True)
            known = pages(pool, kind, KNOWN_PAGES[kind])
            found[kind] = {"services": on, "known": known}
            want = list(dict.fromkeys([i for v in on.values() for i in v] + known))
            print(kind, "on services", len({i for v in on.values() for i in v}), "all", len(want), flush=True)
            found[kind]["all"] = want
        jobs = [pool.submit(detail, k, i) for k in found for i in found[k]["all"]]
        for n, j in enumerate(cf.as_completed(jobs), 1):
            j.result()
            if n % 500 == 0:
                print(n, "of", len(jobs), flush=True)
    found["at"] = datetime.date.today().isoformat()
    json.dump(found, open(os.path.join(CACHE, "found.json"), "w"))
    print("done")


if __name__ == "__main__":
    main()
