# Movie night

Helps two people pick a film or series to watch together. It learns what each of you likes, and suggests titles on your streaming services that suit you **both**, not just titles that are good on average.

Runs as a private web app behind a shared code. Both phones share one list; for swiping and secret ratings you pass one phone between you. Other couples can join by invite and get their own code and their own list.

## What it does

- **Tonight:** one suggestion at a time, as a safe bet, something a bit different or a wild card. You see the poster, a short description, a YouTube trailer link and a guess at how many stars each of you would give it.
- **Swipe:** you both swipe through the same eight titles without seeing each other's answers. Then it shows everything you both liked, or the closest titles if there is no match.
- **Watched:** after a film you each rate it in secret, then see both answers. You can also rate titles you already know.
- **Us:** what you each like by genre, what never to suggest, and how often the app's picks worked for both of you.

It doesn't play anything.

## How it chooses

Plain arithmetic in [`site/score.js`](site/score.js), no AI. Every genre, theme, director and actor gets a small plus or minus from your ratings, held back until several titles agree. Titles are ranked mainly by the **lower** of your two predicted scores, so neither of you is outvoted.

In a test with 60 simulated couples, both people would like 62% of the top picks after 60 ratings, against 40% for a plain "best rated" list. Those are simulated people, so expect real results to differ.

## Set it up

You need Python 3, a free [TMDB](https://www.themoviedb.org/) account and its API token.

1. Save the token in a file named `tmdb-key.txt` in this folder. Git ignores it.
2. Set your country and services at the top of `fetch.py` (`REGION`, `SERVICES`). It is set to Slovenia. `python3 check_coverage.py` lists the services TMDB knows for the country set in that file. A few lines in `site/app.js` also mention Slovenia and Voyo.
3. Fetch the titles and build the poster sheets (about five minutes the first time):

```bash
python3 fetch.py
python3 -m venv .venv
.venv/bin/pip install pillow
.venv/bin/python pack.py
```

4. Try it:

```bash
python3 tests/serve.py
```

Then open http://localhost:8793. This copy keeps ratings only until you reload the page.

## Put it online with Vercel

The free plan is enough for a few couples. You need Node 24 or newer and a Vercel account. From the `web` folder:

```bash
npm install
npx vercel login
npx vercel link
npx vercel blob create-store movie-night-ratings --access private --yes --environment production
npx vercel env add APP_CODE production --sensitive
openssl rand -base64 48 | npx vercel env add APP_SECRET production --sensitive
python3 ../build_web.py
npx vercel deploy --prod
```

- `APP_CODE` is your own shared code, at least 12 characters. Changing it signs your phones out.
- `APP_SECRET` makes invites and the other couples' codes work. Leave it out if you don't want invites. Don't change it later: every couple would lose access.
- After changing either one, deploy again.
- The invite link is in the app, under Us, for the owners only.

For later updates, put the address in `cache/site.json` as `{"url": "https://your-address.vercel.app"}` and run `.venv/bin/python refresh.py --web`. It backs up the ratings to your computer, fetches new titles, checks them, deploys, and checks that the site is still locked.

### How it is protected

- `web/middleware.js` runs before every file, so without a valid cookie nothing is served except the code page and icons.
- Each couple's ratings are one file in a private Blob store. Which file is read comes from the signed cookie, never from the request.
- A couple's code is four words. The last one is computed from the other three, so nearly all guesses are refused without touching the storage.
- Every save names the version it was based on, so two phones saving at once both keep their changes.
- The owner of the Vercel project can read everyone's ratings. Tell the couples you invite.

It can also run as a private Claude artifact with the `db` capability: publish the contents of `site/` as its files.

## Files

| File | What it is |
|---|---|
| `site/` | The page: `app.js` (screens), `score.js` (scoring), `style.css`, `index.html` |
| `fetch.py` | Gets titles, streaming services and details from TMDB |
| `pack.py` | Turns them into the page's data files and poster sheets |
| `build_web.py` | Puts `site/` and `web/static/` together for Vercel |
| `web/` | The Vercel part: the lock, codes, saving and syncing |
| `refresh.py` | The regular update: fetch, pack, check and deploy |
| `check_coverage.py` | Shows how well TMDB covers streaming in a country |
| `tests/` | `web.mjs` (lock and saving), `couples.mjs` (invites, couples kept apart), `scoring.js`, two local test copies and a click-through test. They need the fetched titles |

## Credits

Film data and images come from TMDB. Streaming availability comes from JustWatch, through TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Neither the data nor the posters are included here. If you use the API, follow [TMDB's terms](https://www.themoviedb.org/api-terms-of-use), which cover commercial use and use with AI.

## Licence

[MIT](LICENSE) for the code. It does not cover film data or posters fetched from TMDB.
