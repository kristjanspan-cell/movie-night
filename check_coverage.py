"""How well does TMDB know what is streaming in Slovenia? Reads only, changes nothing."""
from tmdb import get

REGION = "SI"
# well-known titles of different ages and kinds, to see how many have any Slovenian listing
SAMPLE = [("movie", "Arrival", 2016), ("movie", "Knives Out", 2019), ("movie", "Parasite", 2019),
          ("movie", "The Grand Budapest Hotel", 2014), ("movie", "Dune: Part Two", 2024),
          ("movie", "Oppenheimer", 2023), ("movie", "Se7en", 1995), ("movie", "Amélie", 2001),
          ("movie", "The Intouchables", 2011), ("movie", "Past Lives", 2023),
          ("tv", "The Bear", 2022), ("tv", "Chernobyl", 2019), ("tv", "Severance", 2022),
          ("tv", "Dark", 2017), ("tv", "Slow Horses", 2022), ("tv", "The Last of Us", 2023)]


def main():
    print("Services TMDB lists for Slovenia, with titles included in a subscription\n")
    for kind, label in (("movie", "Films"), ("tv", "Series")):
        rows = []
        for p in get(f"/watch/providers/{kind}", watch_region=REGION)["results"]:
            n = get(f"/discover/{kind}", watch_region=REGION, with_watch_providers=p["provider_id"],
                    with_watch_monetization_types="flatrate")["total_results"]
            rows.append((n, p["provider_name"], p["provider_id"]))
        print(label)
        for n, name, pid in sorted(rows, reverse=True):
            print(f"  {n:6}  {name}  (id {pid})")
        if not rows:
            print("  none")
        print()

    print("Sample titles\n")
    listed = found = slovene = trailer = 0
    for kind, title, year in SAMPLE:
        q = {"query": title, ("year" if kind == "movie" else "first_air_date_year"): year}
        hits = get(f"/search/{kind}", **q)["results"]
        if not hits:
            print(f"  {title}: not found")
            continue
        found += 1
        d = get(f"/{kind}/{hits[0]['id']}", language="sl-SI", include_video_language="en,sl",
                append_to_response="watch/providers,videos")
        si = d["watch/providers"]["results"].get(REGION, {})
        sub = [p["provider_name"] for p in si.get("flatrate", [])]
        pay = sorted({p["provider_name"] for k in ("rent", "buy") for p in si.get(k, [])})
        listed += bool(sub or pay)
        slovene += bool(d.get("overview"))
        trailer += any(v["site"] == "YouTube" and v["type"] == "Trailer" for v in d["videos"]["results"])
        where = ", ".join(sub) or ("rent or buy: " + ", ".join(pay) if pay else "nothing listed")
        print(f"  {title} ({year}): {where}")
    print(f"\nListed in Slovenia: {listed} of {found}.  Slovene description: {slovene} of {found}.  "
          f"YouTube trailer: {trailer} of {found}.")
    print("Streaming data: JustWatch, through TMDB.")


if __name__ == "__main__":
    main()
