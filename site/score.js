// Predicts how many stars (1-5) each of you would give a title. Plain arithmetic, no AI:
// start from a neutral score, adjust for the public score, then add what your ratings say about
// its genres, themes, director, actors, language and era.
const Score = (() => {
  const WEIGHT = {k: 1, g: 1.1, d: 1.6, c: .6, l: .8, e: .4};
  // What you would give a random title. People mostly rate things they chose, so your own average is higher than
  // this, and a 4 must count as good news about its genres and themes. It moves slowly (STEADY).
  const START = 3, STEADY = 25;
  let idf = null;

  const parts = t => t.f_ || (t.f_ = [
    ...(t.k || []).map(x => 'k:' + x), ...(t.g || []).map(x => 'g:' + x),
    ...(t.d || []).map(x => 'd:' + x), ...(t.c || []).map(x => 'c:' + x),
    ...(t.l && t.l !== 'en' ? ['l:' + t.l] : []), 'e:' + Math.floor((t.y || 2000) / 10)]);

  function learnRarity(titles) {        // a rare theme says more than a common one
    const n = new Map();
    for (const t of titles) for (const p of parts(t)) n.set(p, (n.get(p) || 0) + 1);
    idf = p => Math.log(1 + titles.length / (1 + (n.get(p) || 0)));
    for (const t of titles) t.v_ = null;
  }
  function vec(t) {
    if (t.v_) return t.v_;
    const m = new Map(); let sum = 0;
    for (const p of parts(t)) { const x = WEIGHT[p[0]] * idf(p); m.set(p, x); sum += x * x; }
    const len = Math.sqrt(sum) || 1;
    for (const [p, x] of m) m.set(p, x / len);
    return t.v_ = m;
  }
  function similar(a, b) {
    let x = vec(a), y = vec(b), s = 0;
    if (x.size > y.size) [x, y] = [y, x];
    for (const [p, w] of x) { const o = y.get(p); if (o) s += w * o; }
    return s;
  }
  // public score, pulled towards 6.7 when only a few people voted
  const SLOPE = .3;
  function quality(t) {
    const m = t.id?.[0] === 's' ? 150 : 400, v = ((t.w || 0) * (t.v || 6.7) + m * 6.7) / ((t.w || 0) + m);
    return SLOPE * (v - 7);
  }

  // rows: [{t: title, r: stars 1-5}], swipes: [{t, yes}] count for much less than a rating.
  // Every genre, theme, director... gets a plus or minus in stars. DOUBT holds it back until several titles agree.
  const DOUBT = {g: 2, k: 3, d: 3, c: 6, l: 4, e: 10};
  function profile(rows, swipes = []) {
    const mean = (START * STEADY + rows.reduce((s, x) => s + x.r - quality(x.t), 0)) / (STEADY + rows.length);
    const seen = rows.map(x => ({t: x.t, e: x.r - mean - quality(x.t), w: 1}));
    for (const s of swipes) seen.push({t: s.t, e: s.yes ? .7 : -.7, w: .25});
    const by = new Map(), effect = new Map(), left = seen.map(x => x.e);
    seen.forEach((x, i) => { for (const p of parts(x.t)) by.has(p) ? by.get(p).push(i) : by.set(p, [i]); });
    for (let round = 0; round < 12; round++) for (const [p, list] of by) {
      const old = effect.get(p) || 0;
      let sum = 0, n = DOUBT[p[0]];
      for (const i of list) { sum += seen[i].w * (left[i] + old); n += seen[i].w; }
      const step = (sum / n - old) * .6;
      effect.set(p, old + step);
      for (const i of list) left[i] -= step;
    }
    return {mean, seen, effect};
  }
  function predict(pr, t) {
    let r = pr.mean + quality(t);
    for (const p of parts(t)) r += pr.effect.get(p) || 0;
    return Math.max(1, Math.min(5, r));
  }
  // how close a title is to things you have rated at all, 0-1
  const familiar = (pr, t) => pr.seen.reduce((m, x) => x.w === 1 ? Math.max(m, similar(t, x.t)) : m, 0);

  return {learnRarity, similar, profile, predict, familiar, parts};
})();
if (typeof module !== 'undefined') module.exports = Score;
