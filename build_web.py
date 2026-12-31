"""Put together web/public: the same screens as site/, plus what the Vercel version needs."""
import os, shutil
from tmdb import HERE
SITE, WEB = os.path.join(HERE, "site"), os.path.join(HERE, "web")
OUT = os.path.join(WEB, "public")

def main():
    if os.path.exists(OUT):
        shutil.rmtree(OUT)                       # only ever holds copies made here
    shutil.copytree(SITE, OUT, ignore=shutil.ignore_patterns(".DS_Store"))
    shutil.copytree(os.path.join(WEB, "static"), OUT, dirs_exist_ok=True, ignore=shutil.ignore_patterns(".DS_Store"))
    page = os.path.join(OUT, "index.html")
    html = open(page, encoding="utf-8").read()
    for old, new in (('<script src="score.js">', '<script src="store.js"></script>\n<script src="score.js">'),
                     ('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icon-180.png">\n<link rel="icon" href="icon-180.png">\n<meta name="theme-color" content="#12211D">')):
        assert html.count(old) == 1, old
        html = html.replace(old, new)
    open(page, "w", encoding="utf-8").write(html)
    print("web/public ready:", sum(len(f) for _, _, f in os.walk(OUT)), "files")

if __name__ == "__main__":
    main()
