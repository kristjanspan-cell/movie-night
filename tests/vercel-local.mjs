// Runs web/ as Vercel would, with the pretend storage. node tests/vercel-local.mjs, then http://localhost:8794 (code: test only code)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {registerHooks} from 'node:module'; import {fileURLToPath, pathToFileURL} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '../web'), pub = path.join(web, 'public');
registerHooks({resolve: (s, c, next) => s === '@vercel/blob' ? {url: pathToFileURL(path.join(here, 'fake-blob.mjs')).href, shortCircuit: true} : next(s, c)});
process.env.APP_CODE ??= 'test only code'; process.env.APP_SECRET ??= 'test only secret, never used online 123';
const mw = (await import('../web/middleware.js')).default, api = Object.fromEntries(await Promise.all(['state', 'login', 'join', 'leave'].map(async n => ['/api/' + n, await import(`../web/api/${n}.js`)])));
export const fake = await import('./fake-blob.mjs');
const types = {html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', webmanifest: 'application/manifest+json'};
const extra = JSON.parse(fs.readFileSync(path.join(web, 'vercel.json'))).headers[0].headers;
export const start = port => new Promise(done => { const s = http.createServer(async (q, a) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const url = `http://${q.headers.host}${q.url}`, req = () => new Request(url, {method: q.method, headers: q.headers, ...(chunks.length ? {body: Buffer.concat(chunks)} : {})});
  let r = await mw(req());
  if (!r) { const p = new URL(url).pathname, f = path.join(pub, decodeURIComponent(p === '/' ? '/index.html' : p));
    if (api[p]) r = api[p][q.method] ? await api[p][q.method](req()) : new Response('', {status: 405});
    else if (p.startsWith('/__')) { if (p === '/__down') fake.stats.down = !fake.stats.down; r = Response.json({...fake.stats, file: fake.files.get('movie-night.json')?.body?.length}); }
    else r = f.startsWith(pub) && fs.existsSync(f) && fs.statSync(f).isFile() ? new Response(fs.readFileSync(f), {headers: {'Content-Type': types[f.split('.').pop()] || 'text/plain'}}) : new Response('Not found', {status: 404}); }
  a.writeHead(r.status, {...Object.fromEntries(r.headers), ...Object.fromEntries(extra.map(h => [h.key, h.value]))}); a.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, '127.0.0.1', () => done(s)); });
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--seed')) { const d = path.join(here, '../cache/seed'), docs = {}; for (const f of fs.readdirSync(d)) docs[f.slice(0, -5).replace('-', '/')] = JSON.parse(fs.readFileSync(path.join(d, f))); await fake.put('movie-night.json', JSON.stringify({docs}), {}); }
  await start(8794); console.log('Open http://localhost:8794');
}
