"""Small TMDB client. The key stays in tmdb-key.txt and is never printed."""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
KEY_FILE = os.path.join(HERE, "tmdb-key.txt")
BASE = os.environ.get("TMDB_BASE", "https://api.themoviedb.org/3")


def key():
    try:
        with open(os.environ.get("TMDB_KEY_FILE", KEY_FILE), encoding="utf-8-sig") as f:
            words = f.read().split()          # the file may hold both kinds of key: prefer the token
            k = next((w for w in words if w.startswith("eyJ")), words[0] if words else "")
    except FileNotFoundError:
        k = ""
    if not k:
        sys.exit("No key yet. Paste it into tmdb-key.txt and save, then run this again.")
    if not (re.fullmatch(r"[0-9a-f]{32}", k) or k.startswith("eyJ")):
        sys.exit("The text in tmdb-key.txt does not look like a TMDB key. "
                 "It should be the long token starting with eyJ, or the 32-character key.")
    return k


def get(path, **params):
    k = key()
    headers = {"Accept": "application/json"}
    if k.startswith("eyJ"):
        headers["Authorization"] = "Bearer " + k
    else:
        params["api_key"] = k
    url = BASE + path + "?" + urllib.parse.urlencode(params)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                sys.exit("TMDB did not accept the key. Copy it again from the TMDB API settings page.")
            if e.code == 404:
                raise LookupError(path)
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(2 * (attempt + 1))
                continue
            sys.exit(f"TMDB answered {e.code} for {path}")   # path only: the address can hold the key
        except (urllib.error.URLError, TimeoutError):
            if attempt == 3:
                sys.exit("Could not reach TMDB. Check the internet connection.")
            time.sleep(2 * (attempt + 1))
