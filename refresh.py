"""Weekly refresh of the film list. Prints which files to publish; publishes nothing itself.
  .venv/bin/python refresh.py          fetch, pack, check, print the plan as JSON
  .venv/bin/python refresh.py --plan   print the plan again without fetching
  .venv/bin/python refresh.py --done   after a successful publish: remember what is live"""
import glob, hashlib, json, os, sys
import fetch, pack
from tmdb import HERE

LIVE = os.path.join(HERE, "cache", "live.json")   # served path -> sha256 of what was last published
DATA = ["titles.json", "known.json", "about.json"]


def local():
    names = DATA + ["p/" + os.path.basename(f) for f in glob.glob(os.path.join(pack.SITE, "p", "*.webp"))]
    return {n: hashlib.sha256(open(os.path.join(pack.SITE, n), "rb").read()).hexdigest() for n in names}


def check(live):
    """Stop rather than replace a good list with a broken one."""
    rows = json.load(open(os.path.join(pack.SITE, "titles.json")))
    known = json.load(open(os.path.join(pack.SITE, "known.json")))
    apple = sum("Apple TV" in r["s"] for r in rows)
    missing = [r["t"] for r in rows if not os.path.exists(os.path.join(pack.SITE, "p", r["f"]))]
    if len(rows) < 1100 or len(known) < 2000 or apple < 150 or missing or not live:
        sys.exit(f"STOP, do not publish: {len(rows)} titles, {len(known)} known, {apple} on Apple TV, "
                 f"{len(missing)} without a poster, {len(live)} files known to be live.")
    return {"titles": len(rows), "apple_tv": apple, "ids": sorted(r["id"] for r in rows)}


def main():
    live = json.load(open(LIVE)) if os.path.exists(LIVE) else {}
    if "--done" in sys.argv:
        json.dump(local(), open(LIVE, "w"), indent=0)
        print("remembered")
        return
    if "--plan" not in sys.argv:
        fetch.main()
        pack.main()
    c, now = check(live), local()
    print("PLAN " + json.dumps({"titles": c["titles"], "apple_tv": c["apple_tv"],
        "files": [{"as": n, "path": os.path.join(pack.SITE, n)} for n in sorted(now) if live.get(n) != now[n]],
        "remove": sorted(n for n in live if n not in now)}))


if __name__ == "__main__":
    main()
