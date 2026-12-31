"""Weekly refresh of the film list. Prints which files to publish; publishes nothing itself.
  .venv/bin/python refresh.py          fetch, pack, check, print the plan as JSON
  .venv/bin/python refresh.py --plan   print the plan again without fetching
  .venv/bin/python refresh.py --done   after a successful publish: remember what is live
  .venv/bin/python refresh.py --web    the whole weekly job for the Vercel version: back up the ratings,
                                       fetch, pack, check, put it online, check that it is still locked"""
import glob, hashlib, json, os, subprocess, sys, urllib.error, urllib.request
import build_web, fetch, pack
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


CLI = ["npx", "--yes", "vercel@69.12.0"]


def vercel(*args, limit=300):
    r = subprocess.run([*CLI, *args], cwd=build_web.WEB, capture_output=True, text=True, timeout=limit)
    return r.returncode, r.stdout + r.stderr


def status(path):
    site = json.load(open(os.path.join(HERE, "cache", "site.json")))["url"]
    try:
        return urllib.request.urlopen(urllib.request.Request(site + path, headers={"Accept": "text/html"}), timeout=30).status
    except urllib.error.HTTPError as e:
        return e.code


def web():
    if vercel("whoami")[0]:
        sys.exit("STOP: this Mac is no longer signed in to Vercel. The app keeps last week's list.")
    code, out = vercel("env", "run", "-e", "production", "--", "node", "backup.mjs")
    print("BACKUP OK" if "BACKUP OK" in out else "BACKUP FAILED")
    if "--no-fetch" not in sys.argv:
        fetch.main()
        pack.main()
    live = json.load(open(LIVE)) if os.path.exists(LIVE) else {}
    c, now = check(live or {"first run": ""}), local()
    if live == now and "--force" not in sys.argv:
        print(f"DONE nothing changed: {c['titles']} titles, {c['apple_tv']} on Apple TV")
        return
    build_web.main()
    code, out = vercel("deploy", "--prod", "--yes")
    if code or "READY" not in out:
        sys.exit("STOP: Vercel did not accept the update. The app keeps last week's list.")
    locked = [status(p) for p in ("/", "/titles.json", "/api/state")]
    if locked != [401, 401, 401]:
        sys.exit(f"WARNING: updated, but the lock did not answer as expected {locked}. Tell the owner.")
    json.dump(now, open(LIVE, "w"), indent=0)
    print(f"DONE updated and locked: {c['titles']} titles, {c['apple_tv']} on Apple TV")


def main():
    if "--web" in sys.argv:
        return web()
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
