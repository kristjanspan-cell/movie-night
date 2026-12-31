// Simulated couples with a hidden taste. Do our picks beat "best rated overall" for BOTH of them?
// This checks the arithmetic, not real people. Run: node tests/scoring.js
const S = require('../site/score.js'), top = require('../site/titles.json'), known = require('../site/known.json');
S.learnRarity(top.concat(known));
// Everything random comes from a name, so two formulas are compared on exactly the same people.
const rnd = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; h = Math.imul(h, 3266489917); return ((h ^ h >>> 16) >>> 0) / 2 ** 32; };
const norm = s => Math.sqrt(-2 * Math.log(rnd(s + 'x') || 1e-9)) * Math.cos(6.283 * rnd(s + 'y'));
const pop = known.concat(top).sort((a, b) => b.w - a.w).slice(0, 500);
function person(me) {
  const like = {}, w = p => like[p] ?? (like[p] = norm(me + p) * (p[0] === 'g' ? .55 : p[0] === 'k' ? .3 : p[0] === 'd' ? .3 : .1));
  const true_ = t => Math.max(1, Math.min(5, 3.3 + .3 * (t.v - 7.2) + S.parts(t).reduce((s, p) => s + w(p), 0) / Math.sqrt(3)));
  return {true_, rate: t => Math.max(1, Math.min(5, Math.round(true_(t) + norm(me + 'r' + t.id) * .5)))};
}
const avg = l => l.reduce((a, b) => a + b, 0) / l.length, res = {};
const best = top.slice().sort((a, b) => b.v - a.v);
for (let c = 0; c < 60; c++) {
  const A = person('a' + c), B = person('b' + c), // they mostly watched what they expected to like
    seen = pop.map(t => [A.true_(t) + B.true_(t) + 2 * norm('w' + c + t.id), t]).sort((x, y) => y[0] - x[0]).slice(0, 120).map(x => x[1]).sort((x, y) => rnd(c + x.id) - rnd(c + y.id)).slice(0, 60);
  const low = t => Math.min(A.true_(t), B.true_(t)), ids = new Set(seen.map(t => t.id));
  const show = (k, l) => (res[k] = res[k] || []).push([avg(l.map(low)), avg(l.map(t => low(t) >= 3.5 ? 1 : 0))]);
  show('best-rated list', best.filter(t => !ids.has(t.id)).slice(0, 10));
  for (const n of [5, 15, 30, 60]) {
    const s = seen.slice(0, n), a = S.profile(s.map(t => ({t, r: A.rate(t)}))), b = S.profile(s.map(t => ({t, r: B.rate(t)})));
    const sc = top.filter(t => !ids.has(t.id)).map(t => { const x = S.predict(a, t), y = S.predict(b, t); return [Math.min(x, y) + .15 * Math.max(x, y), t]; }).sort((x, y) => y[0] - x[0]);
    show('after ' + n + ' ratings', sc.slice(0, 10).map(x => x[1]));
  }
}
console.log('top 10 picks'.padEnd(20), 'lower real score', ' both would like it');
for (const [k, l] of Object.entries(res)) console.log(k.padEnd(20), avg(l.map(x => x[0])).toFixed(2).padStart(10), (100 * avg(l.map(x => x[1]))).toFixed(0).padStart(16) + '%');
const s = pop.slice(0, 200).map(t => ({t, r: 4})), t0 = performance.now(), p = S.profile(s);
top.forEach(t => S.predict(p, t)); console.log('200 ratings, one person, whole list:', Math.round(performance.now() - t0), 'ms');
// real-title sanity check
const by = n => pop.concat(top, known).find(t => t.t === n), fan = S.profile(['Arrival', 'Interstellar', 'Blade Runner 2049', 'Ex Machina'].map(n => ({t: by(n), r: 5})).concat(['The Notebook', 'Grown Ups', 'Mamma Mia!'].map(by).filter(Boolean).map(t => ({t, r: 2}))));
console.log('Likes thoughtful sci-fi:', top.filter(t => !fan.seen.some(x => x.t.id === t.id)).map(t => [S.predict(fan, t), t.t]).sort((a, b) => b[0] - a[0]).slice(0, 10).map(x => x[1] + ' ' + x[0].toFixed(1)).join(', '));
const gain = (k, i) => avg(res[k].map(x => x[i])) - avg(res['best-rated list'].map(x => x[i]));
if (gain('after 30 ratings', 0) < .1 || gain('after 60 ratings', 0) <= gain('after 15 ratings', 0)) { console.error('FAIL: ratings do not improve the picks enough'); process.exit(1); }
console.log('PASS');
