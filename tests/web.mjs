// Lock and saving. node tests/web.mjs
import assert from 'node:assert/strict';
const {start, fake} = await import('./vercel-local.mjs'), s = await start(0), U = `http://127.0.0.1:${s.address().port}`;
const ok = t => console.log('ok  ' + t), go = (p, o = {}) => fetch(U + p, {redirect: 'manual', ...o});
const login = code => go('/api/login', {method: 'POST', body: new URLSearchParams({code})});
for (const p of ['/', '/index.html', '/app.js', '/titles.json', '/known.json', '/p/000-6e1655c8.webp', '/api/state', '/api/state/', '//api/state', '/API/state', '/%61pi/state', '/lib/auth.js']) {
  const r = await go(p, {headers: {accept: 'text/html'}}), t = await r.text(); assert.equal(r.status, 401, p); assert.ok(!/ratings|titles\.json|app\.js/.test(t), p); }
ok('nothing opens without the code');
assert.equal((await go('/api/state', {method: 'POST', body: '{"ops":[]}'})).status, 401); ok('nothing saves without the code');
for (const c of ['', 'wrong', 'test only cod', 'test only code x', 'x'.repeat(5000)]) { const r = await login(c); assert.notEqual(r.status, 303); assert.equal(r.headers.get('set-cookie'), null); } ok('wrong codes refused');
const good = await login(' Test-Only  CODE '); assert.equal(good.status, 303); const set = good.headers.get('set-cookie'), cookie = set.split(';')[0];
assert.match(set, /HttpOnly; Secure; SameSite=Lax/); ok('right code opens, capitals and dashes do not matter');
const [v, sig] = cookie.split('=')[1].split('.');
for (const c of [`${+v + 1}.${sig}`, `1000000000.${sig}`, `${v}.${sig.slice(0, -1)}A`, `${v}.`, v, 'x']) if (c !== `${v}.${sig}`) assert.equal((await go('/app.js', {headers: {cookie: '__Host-mn=' + c}})).status, 401, c); ok('forged and changed cookies refused');
const H = {cookie, 'content-type': 'application/json'}, post = (ops, h = {}) => go('/api/state', {method: 'POST', headers: {...H, ...h}, body: JSON.stringify({who: 'owner', ops})}), read = async () => (await go('/api/state', {headers: H})).json();
assert.equal((await go('/app.js', {headers: H})).status, 200); assert.deepEqual((await read()).docs, {}); ok('empty start');
assert.equal((await post([{path: 'ratings/m1', how: 'set', data: {a: 4, b: 0}}])).status, 200);
assert.equal((await post([{path: 'ratings/m1', how: 'set', data: {a: 1}}], {origin: 'https://evil.example'})).status, 403); ok('other websites cannot save');
for (const o of [[], [{path: '../x', how: 'set', data: {}}], [{path: 'users/a', how: 'set', data: {}}], [{path: 'ratings/__proto__', how: 'set', data: {}}], [{path: 'settings/main', how: 'delete'}], [{path: 'ratings/m2', how: 'set', data: []}], [{path: 'ratings/m2', how: 'set', data: {x: 'y'.repeat(40000)}}], [{path: 'ratings/m2', how: 'drop'}], [null]]) assert.equal((await post(o)).status, 400); 
assert.equal((await go('/api/state', {method: 'POST', headers: H, body: 'nope'})).status, 400); ok('bad data refused');
await post(Array.from({length: 40}, (_, i) => ({path: 'ratings/x' + i, how: 'set', data: {t: 'Title ' + i, a: 3, b: 4}})));   // a realistic size
fake.stats.slow = 25; const w = fake.stats.writes;
const rs = await Promise.all([post([{path: 'ratings/m1', how: 'update', data: {b: 5}}]), post([{path: 'ratings/m1', how: 'update', data: {a: 3}}]), post([{path: 'ratings/s9', how: 'set', data: {a: 2, b: 2}}])]);
assert.deepEqual(rs.map(r => r.status), [200, 200, 200]); let d = (await read()).docs; assert.deepEqual(d['ratings/m1'], {a: 3, b: 5}); assert.ok(d['ratings/s9']); ok(`three saves at once all kept (${fake.stats.writes - w} writes)`); fake.stats.slow = 0;
await post([{path: 'ratings/s9', how: 'delete'}]); await post([{path: 'ratings/s9', how: 'update', data: {a: 5}}]); assert.equal((await read()).docs['ratings/s9'], undefined); ok('a removed title stays removed');
const e = (await read()).etag; assert.deepEqual(await (await go('/api/state?known=' + encodeURIComponent(e), {headers: H})).json(), {same: true, who: 'owner'}); ok('no change, no download');
fake.stats.down = true; assert.equal((await post([{path: 'ratings/m3', how: 'set', data: {a: 1}}])).status, 503); assert.equal((await go('/api/state', {headers: H})).status, 503); fake.stats.down = false; assert.deepEqual((await read()).docs['ratings/m1'], {a: 3, b: 5}); ok('storage failure: refused, nothing wiped');
await post(Array.from({length: 80}, (_, i) => ({path: 'swipes/x' + i, how: 'set', data: {at: i, list: []}}))); assert.equal(Object.keys((await read()).docs).filter(k => k.startsWith('swipes/')).length, 60); ok('old swipes tidied');
let n = 0; while ((await post([{path: 'hidden/m5', how: 'set', data: {t: 'x'}}])).status === 200 && n < 400) n++; assert.ok(n > 60 && n <= 120); ok(`daily cap stops a runaway after ${n} more saves`);
process.env.APP_CODE = 'another long code'; assert.equal((await go('/app.js', {headers: H})).status, 401); ok('changing the code signs phones out');
process.env.APP_CODE = 'short'; assert.match(await (await go('/', {headers: {accept: 'text/html'}})).text(), /Not set up/); assert.equal((await login('short')).status, 401); ok('short code: stays shut');
process.env.APP_CODE = 'test only code'; let last; for (let i = 0; i < 12; i++) last = await login('no'); assert.equal(last.status, 429); ok('guessing is slowed down');
s.close(); console.log('PASS');
