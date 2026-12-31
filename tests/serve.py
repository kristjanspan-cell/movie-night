"""Local test copy of the app with a pretend database (kept in the browser's memory). Port 8793."""
import glob, http.server, json, os
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
FAKE = """<script>{const D=new Map(/*SEED*/),L=[];const seg=p=>p.split('/').length;
const S=(p)=>({id:p.split('/').pop(),exists:D.has(p),data:()=>D.has(p)?structuredClone(D.get(p)):undefined,metadata:{fromCache:false,hasPendingWrites:false}});
const Q=(c,o)=>{let d=[...D.keys()].filter(k=>k.startsWith(c+'/')&&seg(k)===seg(c)+1).sort().map(S);if(o)d.sort((a,b)=>b.data()[o]-a.data()[o]);return{docs:d,size:d.length,empty:!d.length,metadata:{fromCache:false,hasPendingWrites:false}}};
const fire=()=>setTimeout(()=>L.forEach(f=>f()),30);window.__db=D;window.__fail=false;
const w=f=>async(...a)=>{if(window.__fail)throw{code:'unavailable'};f(...a);fire()};
const doc=p=>{if(seg(p)%2)throw new TypeError(p);return{set:w(d=>D.set(p,JSON.parse(JSON.stringify(d)))),update:w(d=>D.set(p,{...D.get(p),...d})),delete:w(()=>D.delete(p)),onSnapshot:n=>{const f=()=>n(S(p));L.push(f);setTimeout(f,50)}}};
const col=(c,o)=>({orderBy:x=>col(c,x),limit:()=>col(c,o),onSnapshot:n=>{const f=()=>n(Q(c,o));L.push(f);setTimeout(f,50)}});
window.claude={use:async n=>n==='db'?{doc,collection:c=>col(c)}:null}}</script>"""
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a): super().__init__(*a, directory=SITE)
    def end_headers(s): s.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(s, *a): pass
    def do_GET(s):
        if s.path.split("?")[0] == "/":
            b = open(os.path.join(SITE, "index.html")).read().replace('<script src="score.js">', FAKE + '<script src="score.js">').encode()
            if "seed" in s.path:                 # start with the ratings in cache/seed
                rows = [[os.path.basename(f)[:-5].replace("-", "/", 1), json.load(open(f))] for f in glob.glob(os.path.join(SITE, "../cache/seed/*.json"))]
                b = b.replace(b"/*SEED*/", json.dumps(rows).replace("<", "\\u003c").encode())
            s.send_response(200); s.send_header("Content-Type", "text/html"); s.end_headers(); s.wfile.write(b)
        elif s.path == "/flow.js":
            b = open(os.path.join(SITE, "../tests/flow.js"), "rb").read()
            s.send_response(200); s.send_header("Content-Type", "text/javascript; charset=utf-8"); s.end_headers(); s.wfile.write(b)
        else: super().do_GET()
print("Open http://localhost:8793", flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", 8793), H).serve_forever()
