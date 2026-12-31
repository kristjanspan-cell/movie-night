"""Turn the fetched details into what the page loads: site/titles.json, site/known.json and poster sheets.
Run with .venv/bin/python (needs Pillow)."""
import collections, concurrent.futures as cf, glob, hashlib, io, json, os, re, urllib.request
from PIL import Image
from fetch import CACHE, DETAILS, MIN_SCORE, SERVICES, WIDER
from tmdb import HERE

SITE = os.path.join(HERE, "site")
LIMIT = {"movie": 1000, "tv": 450}               # titles with a poster, best first
SKIP_TV = {"Talk", "News", "Soap", "Kids"}
GENRES = {"Sci-Fi & Fantasy": ["Science Fiction", "Fantasy"], "Action & Adventure": ["Action", "Adventure"],
          "War & Politics": ["War"]}             # series use other names than films
W, H, SIDE = 300, 450, 5                         # 25 posters to a sheet; app.js and style.css use the 5 too
POSTERS = os.path.join(CACHE, "posters")
SLOTS = os.path.join(CACHE, "slots.json")


def short(text, limit=230):
    """Whole sentences up to the limit; otherwise cut at a word."""
    text = " ".join((text or "").split())
    if len(text) <= limit:
        return text
    out = ""
    for s in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"“])", text):
        if len(out) + len(s) + 1 > limit:
            break
        out = (out + " " + s).strip()
    return out if len(out) >= 60 else text[:limit].rsplit(" ", 1)[0].rstrip(",;:-– ") + "…"


def trailer(d):
    v = [x for x in d["videos"]["results"] if x["site"] == "YouTube" and x["type"] in ("Trailer", "Teaser")]
    v.sort(key=lambda x: (x["type"] != "Trailer", not x.get("official"), x.get("iso_639_1") != "en"))
    return v[0]["key"] if v and re.fullmatch(r"[\w-]{6,20}", v[0]["key"]) else ""


def record(kind, i):
    try:
        d = json.load(open(os.path.join(DETAILS, f"{kind}-{i}.json")))
    except FileNotFoundError:
        return None
    movie = kind == "movie"
    title = d.get("title") or d.get("name")
    date = d.get("release_date") or d.get("first_air_date") or ""
    if not title or not date or d.get("adult"):
        return None
    kw = d["keywords"].get("keywords") or d["keywords"].get("results") or []
    by = [c["name"] for c in d["credits"]["crew"]] if movie else [c["name"] for c in d.get("created_by", [])]
    run = d.get("runtime") or 0 if movie else d.get("number_of_seasons") or 0
    return {"id": ("m" if movie else "s") + str(i), "t": title, "y": int(date[:4]), "n": run,
            "g": [x for g in d["genres"] for x in GENRES.get(g["name"], [g["name"]])], "k": [k["name"] for k in kw], "d": by[:2],
            "c": [c["name"] for c in d["credits"]["cast"][:4]], "l": d["original_language"],
            "v": round(d["vote_average"], 1), "w": d["vote_count"],
            "poster": d.get("poster_path"), "p": short(d.get("overview")), "yt": trailer(d),
            "s": [SERVICES[p["provider_id"]] for p in d["watch/providers"].get("flatrate", [])
                  if p["provider_id"] in SERVICES]}


def rank(r):                                     # average pulled towards 6.7 when few people voted
    m = 1500 if r["id"][0] == "m" else 400
    return (r["w"] * r["v"] + m * 6.7) / (r["w"] + m)


def poster(r):
    f = os.path.join(POSTERS, r["poster"].strip("/").rsplit(".", 1)[0] + ".jpg")
    if not os.path.exists(f):
        with urllib.request.urlopen("https://image.tmdb.org/t/p/w342" + r["poster"], timeout=30) as u:
            data = u.read()
        Image.open(io.BytesIO(data)).verify()
        open(f, "wb").write(data)
    return f


def sheets(rows):
    """Keep each title in its place between runs, so only sheets with a change get a new name."""
    slots = json.load(open(SLOTS)) if os.path.exists(SLOTS) else {}
    ids = {r["id"] for r in rows}
    slots = {i: n for i, n in slots.items() if i in ids}
    used, free = set(slots.values()), 0
    for r in sorted(rows, key=lambda r: not any(s in WIDER for s in r["s"])):    # the service in use shares sheets
        if r["id"] not in slots:
            while free in used:
                free += 1
            slots[r["id"]] = free
            used.add(free)
    json.dump(slots, open(SLOTS, "w"))
    groups = collections.defaultdict(dict)
    for r in rows:
        n = slots[r["id"]]
        groups[n // SIDE**2][n % SIDE**2] = r
    out = os.path.join(SITE, "p")
    os.makedirs(out, exist_ok=True)

    def make(item):
        n, cells = item
        mark = json.dumps([W, H, sorted((k, r["poster"]) for k, r in cells.items())])
        name = f"{n:03d}-{hashlib.sha1(mark.encode()).hexdigest()[:8]}.webp"
        f = os.path.join(out, name)
        if not os.path.exists(f):
            im = Image.new("RGB", (W * SIDE, H * SIDE), "#1E332D")
            for k, r in cells.items():
                with Image.open(poster(r)) as p:
                    im.paste(p.convert("RGB").resize((W, H), Image.LANCZOS), (k % SIDE * W, k // SIDE * H))
            im.save(f, "WEBP", quality=70, method=4)
        for k, r in cells.items():
            r["f"], r["i"] = name, k
        return name

    with cf.ThreadPoolExecutor(8) as pool:
        list(pool.map(poster, rows))
        names = set(pool.map(make, groups.items()))
    for f in glob.glob(os.path.join(out, "*.webp")):
        if os.path.basename(f) not in names:
            os.remove(f)


def write(name, rows, drop):
    with open(os.path.join(SITE, name), "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps({k: v for k, v in r.items() if k not in drop and v not in ("", [])},
                                              ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")


def main():
    os.makedirs(POSTERS, exist_ok=True)
    os.makedirs(SITE, exist_ok=True)
    found = json.load(open(os.path.join(CACHE, "found.json")))
    top, rest = [], []
    for kind in ("movie", "tv"):
        rows = [r for r in (record(kind, i) for i in found[kind]["all"]) if r]
        can = [r for r in rows if r["s"] and r["poster"] and r["p"] and r["v"] >= min([MIN_SCORE] + [WIDER[s][1] for s in r["s"] if s in WIDER])
               and not (kind == "movie" and 0 < r["n"] < 60)     # shorts are not a film for the evening
               and not (kind == "tv" and SKIP_TV & set(r["g"]))]
        can.sort(key=rank, reverse=True)
        can = can[:LIMIT[kind]] + [r for r in can[LIMIT[kind]:] if any(s in WIDER for s in r["s"])]
        top += can
        keep = {r["id"] for r in can}
        rest += [r for r in rows if r["id"] not in keep]
        print(kind, "suitable", len(can), "kept", len(keep))
    count = collections.Counter(k for r in top + rest for k in r["k"])
    dull = {"aftercreditsstinger", "duringcreditsstinger", "woman director", "based on novel or book",
            "sequel", "remake", "miniseries", "based on comic"}
    for r in top + rest:                         # a theme only helps if several titles share it
        r["k"] = sorted((k for k in r["k"] if count[k] >= 5 and k not in dull), key=lambda k: count[k])[:12]
    sheets(top)
    write("titles.json", top, {"poster"})
    write("known.json", sorted(rest, key=lambda r: -r["w"]), {"poster", "p", "yt", "s"})
    json.dump([{"at": found["at"], "services": [s for s in SERVICES.values()]}], open(os.path.join(SITE, "about.json"), "w"))
    size = sum(os.path.getsize(f) for f in glob.glob(SITE + "/p/*"))
    print("titles", len(top), "known", len(rest), "sheets", len(glob.glob(SITE + "/p/*")), f"{size/1e6:.1f} MB")


if __name__ == "__main__":
    main()
