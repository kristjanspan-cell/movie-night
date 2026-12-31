{
const $ = id => document.getElementById(id), main = $('main'), nav = $('nav'), toast = $('toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const VERDICTS = [[5, 'Loved it'], [4, 'Liked it'], [3, 'It was fine'], [2, 'Not for me'], [1, 'Wish we had skipped it']];
const extras = place => window.claude?.extras?.(place) || '';       // only the Vercel version has these
const REASONS = ['Story', 'Pace', 'Actors', 'Mood', 'Ending', 'Length'];
const NEVER = {
  horror: ['Horror', t => has(t, 'Horror')], animation: ['Animation', t => has(t, 'Animation')],
  documentary: ['Documentaries', t => has(t, 'Documentary')], family: ['Family films', t => has(t, 'Family')],
  music: ['Musicals', t => has(t, 'Music') || (t.k || []).includes('musical')], war: ['War', t => has(t, 'War')],
  western: ['Westerns', t => has(t, 'Western')], reality: ['Reality shows', t => has(t, 'Reality')],
  foreign: ['Not in English', t => t.l !== 'en'], long: ['Over 2 h 30 min', t => film(t) && t.n > 150]};
const has = (t, g) => (t.g || []).includes(g), film = t => t.id[0] === 'm';
const day = (d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'))(new Date());

let titles = [], known = [], about = {}, byId = new Map(), popular = [];
let db = null, live = false, problem = '';
let settings = null, ratings = new Map(), swipes = [], hidden = new Set();
let ui = {tab: 'tonight', kind: 'm', slot: 'safe', skip: [], swiped: [], sw: {at: 'start', kind: 'both'}, rate: null, quick: null, find: '', names: null};

/* ---------- names, titles, small pieces of page ---------- */
const nameA = () => settings?.a || 'You', nameB = () => settings?.b || 'Partner';
const title = id => byId.get(id) || ratings.get(id) || (settings?.pending?.id === id ? settings.pending : null);
const clean = t => Object.fromEntries(['id', 't', 'y', 'n', 'g', 'k', 'd', 'c', 'l', 'v', 'w'].filter(k => t[k] !== undefined).map(k => [k, t[k]]));
const length = t => !t.n ? '' : film(t) ? (t.n >= 60 ? Math.floor(t.n / 60) + ' h ' : '') + (t.n % 60 ? t.n % 60 + ' min' : '') : t.n + (t.n === 1 ? ' season' : ' seasons');
const meta = t => [t.y, length(t).trim(), (t.g || []).slice(0, 2).join(', ')].filter(Boolean).join(' · ');
const on = t => (t.s || []).filter(s => settings.services.includes(s)).join(', ');
const trailer = t => 'https://www.youtube.com/' + (t.yt ? 'watch?v=' + encodeURIComponent(t.yt) : 'results?search_query=' + encodeURIComponent(t.t + ' ' + t.y + ' trailer'));
const poster = (t, style = '') => t.f ? `<div class="poster" role="img" aria-label="Poster for ${esc(t.t)}" style="background-image:url('p/${encodeURIComponent(t.f)}');background-position:${t.i % 5 * 25}% ${Math.floor(t.i / 5) * 25}%;${style}"></div>` : '';
const btn = (label, act, arg = '', extra = '') => `<button data-do="${act}" data-x="${esc(arg)}" ${extra}>${label}</button>`;
const press = (list, now, act) => list.map(([id, label]) => btn(esc(label), act, id, `aria-pressed="${[].concat(now).includes(id)}"`)).join('');
const watchTrailer = t => `<a class="btn" href="${esc(trailer(t))}" target="_blank" rel="noopener">Trailer on YouTube</a>`;
const fit = s => Math.min(34, Math.floor(340 / Math.max(...s.split(/[\s-]+/).map(w => w.length))));   // longest word stays whole
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.6 1.3 6.7-6-3.3-6 3.3 1.3-6.7-5-4.6 6.8-.8z"/></svg>';
const stars = (id, who, n, act) => `<div class="${who}"><span class="small">${esc(who === 'a' ? nameA() : nameB())}</span><div class="stars">${[1, 2, 3, 4, 5].map(i => btn(STAR, act, id + ' ' + who + ' ' + i, `class="${i <= n ? 'on' : ''}" aria-pressed="${i === n}" aria-label="${esc((who === 'a' ? nameA() : nameB()) + ': ' + i + ' of 5')}"`)).join('')}</div></div>`;

let order = null;                                       // yours first, and no jumping about while you tap
const serviceOrder = () => order || (order = about.services.slice().sort((x, y) => settings.services.includes(y) - settings.services.includes(x)));

function say(text, undo) {
  clearTimeout(say.timer);
  toast.innerHTML = `<span>${esc(text)}</span>`;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { toast.hidden = true; undo(); }; toast.append(b); }
  toast.hidden = false;
  say.timer = setTimeout(() => toast.hidden = true, undo ? 7000 : 3500);
}

/* ---------- saving: one write at a time per document ---------- */
const queue = {};
function write(path, how, data, undo) {
  if (!db || !live) { say('Your saved ratings are not loaded yet, so nothing was changed.'); undo?.(); return Promise.resolve(false); }
  const run = async () => {
    for (let n = 0; ; n++) {
      try { await db.doc(path)[how](...(data ? [data] : [])); return true; }
      catch (e) {
        if (e?.code === 'unavailable' && n < 2) { await new Promise(r => setTimeout(r, 600 + Math.random() * 900)); continue; }
        say(e?.code === 'quota_exceeded' ? 'Storage is full. That was not saved.' : 'That was not saved. Check the connection and try again.');
        undo?.(); stale = true; render();                    // show only what is really saved
        return false;
      }
    }
  };
  return queue[path] = (queue[path] || Promise.resolve()).then(run);
}
const saveSettings = patch => { const old = settings; settings = {...settings, ...patch}; stale = true; // send only what changed, so two phones do not undo each other. A film to rate is an object, so that one goes whole.
  return old && !patch.pending ? write('settings/main', 'update', patch, () => settings = old) : write('settings/main', 'set', settings, () => settings = old); };
const saveRating = (t, patch) => {
  const row = {a: 0, b: 0, at: Date.now(), ...ratings.get(t.id), ...clean(title(t.id) || t), ...patch};
  const old = ratings.get(t.id);
  delete row.f_; delete row.v_;
  ratings.set(t.id, row); stale = true;
  return write('ratings/' + t.id, old ? 'update' : 'set', old ? patch : clone(row), () => old ? ratings.set(t.id, old) : ratings.delete(t.id));
};
const clone = r => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'f_' && k !== 'v_'));

/* ---------- predictions ---------- */
let stale = true, forecast = new Map();
function think() {
  if (!stale) return;
  stale = false;
  const both = who => Score.profile([...ratings.values()].filter(r => r[who]).map(r => ({t: r, r: r[who]})),
    swipes.flatMap(s => (s.list || []).filter(x => x[who] !== null && byId.has(x.id) && !ratings.has(x.id)).map(x => ({t: byId.get(x.id), yes: x[who]}))));
  const A = both('a'), B = both('b');
  forecast = new Map(titles.map(t => {
    const a = Score.predict(A, t), b = Score.predict(B, t);
    return [t.id, {a, b, near: (Score.familiar(A, t) + Score.familiar(B, t)) / 2, joint: Math.min(a, b) + .15 * Math.max(a, b)}];
  }));
}
const guess = id => { think(); return forecast.get(id) || null; };
const count = who => [...ratings.values()].filter(r => r[who]).length;
const enough = () => Math.min(count('a'), count('b')) >= 5;
const luck = id => { let h = 7; for (const c of id + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 13; return (Math.imul(h, 2654435761) >>> 0) / 4294967296; };

function pool(kind) {
  think();
  const never = (settings.never || []).map(k => NEVER[k]?.[1]).filter(Boolean);
  return titles.filter(t => (kind === 'both' || t.id[0] === kind) && on(t) && !ratings.has(t.id) && !hidden.has(t.id)
    && settings.pending?.id !== t.id && !never.some(f => f(t)));
}
function picks(kind, slot) {
  const score = t => forecast.get(t.id).joint + luck(t.id) * .22;      // a little variety from day to day
  const all = pool(kind).sort((x, y) => score(y) - score(x)), safe = all.slice(0, 40);
  if (slot === 'safe') return safe;
  const rest = all.slice(40), near = rest.map(t => forecast.get(t.id).near).sort((x, y) => x - y);
  const at = q => near[Math.floor(q * (near.length - 1))] ?? 0;
  if (slot === 'other') return rest.filter(t => forecast.get(t.id).near <= at(.6)).slice(0, 40);
  const few = rest.map(t => t.w).sort((x, y) => x - y)[Math.floor(rest.length * .6)] || 0;
  return rest.filter(t => t.v >= 7 && t.w <= few && forecast.get(t.id).near <= at(.6) + .001)
    .sort((x, y) => luck(y.id) - luck(x.id)).slice(0, 40);
}
function why(t) {
  const shared = r => {
    const d = (t.d || []).find(x => (r.d || []).includes(x)), k = (t.k || []).filter(x => (r.k || []).includes(x)).slice(0, 2);
    const g = (t.g || []).filter(x => (r.g || []).includes(x)).slice(0, 2);
    return d ? `Also made by ${d}.` : k.length ? `Both have: ${k.join(', ')}.` : g.length ? `Both are ${g.join(' and ').toLowerCase()}.` : '';
  };
  const liked = [...ratings.values()].map(r => ({r, s: Score.similar(t, r)})).filter(x => x.s > .05 && shared(x.r)).sort((x, y) => y.s - x.s);
  const two = liked.find(x => x.r.a >= 4 && x.r.b >= 4);
  if (two) return `You both liked ${two.r.t}. ${shared(two.r)}`;
  const a = liked.find(x => x.r.a >= 4), b = liked.find(x => x.r.b >= 4);
  if (a && b) return `${nameA()} liked ${a.r.t} and ${nameB()} liked ${b.r.t}.`;
  if (a || b) return `${a ? nameA() : nameB()} liked ${(a || b).r.t}. ${shared((a || b).r)}`;
  return enough() ? `Unlike anything you have rated so far. Public score ${t.v} of 10.` : `Public score ${t.v} of 10. Rate more titles to get your own reasons here.`;
}

/* ---------- screens ---------- */
const SCREENS = {
  setup() {
    const n = ui.names || (ui.names = {a: settings?.a || '', b: settings?.b || '', services: settings?.services || []});
    return `<h1>Movie night</h1><p style="font-size:18px">Suggestions that suit you both, from the services you pay for.</p>
      <label>Your name<input id="nameA" maxlength="20" autocomplete="off" value="${esc(n.a)}"></label>
      <label>Your partner’s name<input id="nameB" maxlength="20" autocomplete="off" value="${esc(n.b)}"></label>
      ${extras('setup')}<h2>Which services do you have?</h2><div class="chips">${press(about.services.map(s => [s, s]), n.services, 'setupService')}</div>
      <p class="soft small">Voyo is not here, because its titles are missing from the film database.</p>
      ${btn('Continue', 'setupDone', '', 'class="go"')}`;
  },
  tonight() {
    const list = picks(ui.kind, ui.slot).filter(t => !ui.skip.includes(t.id)), t = list[0], few = !enough();
    const head = `<div class="row"><h1>Tonight</h1><div class="pill">${press([['m', 'Film'], ['s', 'Series']], ui.kind, 'kind')}</div></div>
      <div class="chips slide" id="services">${press(serviceOrder().map(s => [s, s]), settings.services, 'service')}</div>
      <div class="tabs">${press([['safe', 'Safe bet'], ['other', 'A bit different'], ['wild', 'Wild card']], ui.slot, 'slot')}</div>`;
    const start = few ? `<div class="note"><span>These are general favourites. Rate at least 5 titles each and they start to fit you.</span>${btn('Rate titles you know', 'quick', '', 'class="go" style="background:var(--bg);color:var(--ink)"')}</div>` : '';
    if (!t) return head + `<div class="mid"><h2 class="big">Nothing left here</h2><p class="soft">Turn on another service, or try a different kind of pick.</p>${ui.skip.length ? btn('Show the ones we skipped today', 'unskip') : ''}</div>`;
    const f = guess(t.id);
    return head + start + `<div class="show">${poster(t)}<div><h2 style="font-size:${fit(t.t)}px">${esc(t.t)}</h2><p class="small soft">${esc(meta(t))}</p><p class="small" style="font-weight:600">${esc(on(t))}</p>
      <div class="score"><span>${esc(nameA())}</span><strong class="a">${f.a.toFixed(1)}</strong></div><div class="score"><span>${esc(nameB())}</span><strong class="b">${f.b.toFixed(1)}</strong></div></div></div>
      <p style="font-size:17px">${esc(t.p)}</p><p class="small soft">${esc(why(t))} The two numbers are our guess at your stars, out of 5.</p>
      ${btn('We’ll watch this', 'choose', t.id, 'class="go"')}
      <div class="two">${watchTrailer(t)}${btn('Not tonight', 'skip', t.id)}${btn('Already seen it', 'seen', t.id)}${btn('Never suggest', 'hide', t.id)}</div>`;
  },
  swipe() {
    const s = ui.sw, t = title(s.deck?.[s.i]), second = s.at === 'b';
    if ((s.at === 'a' || second) && t) return `<div class="row"><h1 style="font:600 20px/1.3 Barlow,sans-serif" class="${second ? 'b' : 'a'}">${esc(second ? nameB() : nameA())}: would you watch it?</h1><span class="soft" style="flex:none">${s.i + 1} of ${s.deck.length}</span></div>
      <div class="card" id="card"><div class="pic">${poster(t)}<strong class="stamp no">Not this</strong><strong class="stamp yes">I’d watch it</strong></div>
      <div class="txt"><h2>${esc(t.t)}</h2><p class="small soft">${esc(meta(t))} · ${esc(on(t))}</p><p class="small">${esc(t.p)}</p></div></div>
      <div class="two">${btn('← Not this', 'swipe', 'no', 'style="min-height:54px"')}${btn('I’d watch it →', 'swipe', 'yes', 'class="go"')}</div>
      <div class="two">${watchTrailer(t)}${btn('Already seen it', 'swipeSeen', t.id)}</div>`;
    if (s.at === 'pass') return `<div class="mid"><h1 style="font-size:44px">Pass the phone</h1><p style="font-size:18px">${esc(nameA())}, your answers are hidden. Now it’s ${esc(nameB())}’s turn with the same titles.</p>${btn(esc(nameB()) + ': start', 'swipeB', '', 'class="go b"')}</div>`;
    if (s.at === 'done' && s.found) {
      const list = s.found.map(title).filter(Boolean), n = list.length;
      if (!n) return `<div class="mid"><h1 style="font-size:44px">Neither of you liked these</h1><p style="font-size:18px">None of them will come back today.</p>${btn('Try new titles', 'swipeReset', '', 'class="go"')}</div>`;
      const head = s.both ? (n === 1 ? 'You both liked one' : `You both liked ${n}`) : 'No match this time';
      const text = s.both ? (n === 1 ? 'That makes it tonight’s pick.' : 'Best fit for you both comes first. Which one is it?') : n === 1 ? 'This is the closest one: one of you liked it.' : 'These are the closest ones. One of you liked each of them.';
      return `<h1>${head}</h1><p class="soft" style="font-size:17px">${text}</p>
        ${list.map(m => `<div class="hit">${poster(m)}<div><h2>${esc(m.t)}</h2><p class="small soft">${esc(meta(m))} · ${esc(on(m))}</p>${s.both ? '' : `<p class="small ${s.ya[m.id] ? 'a' : 'b'}">${esc(s.ya[m.id] ? nameA() : nameB())} liked it</p>`}
          ${btn('We’ll watch this', 'choose', m.id, 'class="go"')}${watchTrailer(m)}</div></div>`).join('')}
        ${btn('Swipe new titles', 'swipeReset')}`;
    }
    const deck = makeDeck();
    return `<h1>Quick decision</h1><p style="font-size:18px">You both swipe through the same titles without seeing each other’s answers. Then you see everything you both liked.</p>
      <h2>What are you in the mood for?</h2><div class="pill">${press([['both', 'Either'], ['m', 'Film'], ['s', 'Series']], s.kind, 'swipeKind')}</div>
      <div class="fan" aria-hidden="true">${deck.slice(0, 3).reverse().map(t => poster(t)).join('')}</div>
      <p class="soft">${deck.length ? deck.length + ' titles from your services, chosen to suit you both.' : ui.swiped.length ? 'You have swiped everything for today. Turn on more services under Tonight, or start over.' : 'Nothing to swipe. Turn on more services under Tonight.'}</p>
      ${btn(esc(nameA()) + ': start swiping', 'swipeA', '', 'class="go"' + (deck.length ? '' : ' disabled'))}${!deck.length && ui.swiped.length ? btn('Start over with all titles', 'unskip') : ''}`;
  },
  watched() {
    if (ui.rate) return rateScreen();
    if (ui.quick) return quickScreen();
    const p = settings.pending, rows = [...ratings.values()].sort((x, y) => y.at - x.at), done = rows.filter(r => r.a && r.b).length;
    return `<h1>What we watched</h1>${p ? `<div class="note"><span>How was ${esc(p.t)}?</span><div class="two">${btn('Rate it', 'rate', p.id)}${btn('We didn’t watch it', 'drop', '', 'class="quiet"')}</div></div>` : ''}
      <div><label>Add something you’ve seen<input id="find" autocomplete="off" placeholder="Title in English" value="${esc(ui.find)}"></label><div class="found" id="found">${found()}</div></div>
      <div><p class="soft" style="margin-bottom:8px">${done < 30 ? done + ' of 30 rated by both. The more you rate, the better the picks.' : done + ' rated by both.'}</p>${done < 30 ? `<div class="bar"><i style="width:${done / 30 * 100}%"></i></div>` : ''}</div>
      ${btn('Rate titles you know', 'quick', '', done < 30 ? 'class="go plain"' : '')}
      <div>${rows.map(r => `<div class="item"><div class="row"><strong style="font-size:18px;font-weight:600">${esc(r.t)} <span class="soft small" style="font-weight:400">${r.y || ''}</span></strong>${btn('Remove', 'remove', r.id, `class="link small" aria-label="Remove ${esc(r.t)}"`)}</div><div class="two">${stars(r.id, 'a', r.a, 'star')}${stars(r.id, 'b', r.b, 'star')}</div></div>`).join('') || '<p class="soft">Nothing rated yet.</p>'}</div>`;
  },
  us() {
    const all = [...ratings.values()], pick = all.filter(r => r.pick && r.a && r.b).sort((x, y) => y.at - x.at).slice(0, 10), good = pick.filter(r => r.a >= 4 && r.b >= 4).length;
    const genres = {};
    for (const r of all) for (const g of r.g || []) { const x = genres[g] || (genres[g] = {a: [], b: []}); if (r.a) x.a.push(r.a); if (r.b) x.b.push(r.b); }
    const avg = l => l.reduce((s, x) => s + x, 0) / l.length;
    const rows = Object.entries(genres).filter(([, x]) => x.a.length > 2 && x.b.length > 2).map(([g, x]) => ({g, a: avg(x.a), b: avg(x.b), n: Math.max(x.a.length, x.b.length)})).sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b)).slice(0, 12);
    const gap = d => d < .5 ? 'You agree' : d < 1.2 ? 'Close' : 'You differ';
    return `<h1>What we like</h1><p style="font-size:18px">${pick.length ? `You both liked <strong class="a">${good} of the last ${pick.length}</strong> picks from this app.` : 'After you watch and rate a pick from this app, you’ll see here how often it gets it right.'}</p>
      ${rows.length ? `<div class="key small"><span class="a">${esc(nameA())}</span><span class="b">${esc(nameB())}</span></div>` + rows.map(r => `<div><div class="row small" style="margin-bottom:6px"><span style="font-weight:500;font-size:16px">${esc(r.g)}</span><span class="soft">${r.a.toFixed(1)} and ${r.b.toFixed(1)} · ${gap(Math.abs(r.a - r.b))}</span></div><div class="bar a"><i style="width:${r.a * 20}%"></i></div><div class="bar b"><i style="width:${r.b * 20}%"></i></div></div>`).join('') + '<p class="small soft">Your average stars for each genre you have both rated at least three times.</p>'
        : `<p class="soft">Your genres show up here once you have both rated three titles in one.</p>${btn('Rate titles you know', 'quick', '', 'class="go plain"')}`}
      <h2 style="margin-top:8px">Never suggest</h2><div class="chips">${press(Object.entries(NEVER).map(([k, [label]]) => [k, label]), settings.never || [], 'never')}</div>
      ${hidden.size ? `<div class="row"><span class="soft">${hidden.size} hidden ${hidden.size === 1 ? 'title' : 'titles'}</span>${btn('Bring them back', 'unhide')}</div>` : ''}
      <div class="row"><h2>Names and services</h2>${btn('Change', 'setup')}</div>
      ${extras('us')}
      <p class="small soft">${titles.length} titles streaming in Slovenia, updated ${esc(new Date(about.at + 'T12:00').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'}))}. Film data from TMDB, streaming data from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>`;
  }
};
function rateScreen() {
  const r = ui.rate, t = title(r.id), i = Math.min(r.step, 1), name = i ? nameB() : nameA();
  const head = `<div style="display:flex;gap:16px;align-items:center">${poster(t, 'width:72px')}<div><p class="soft">You watched</p><h1 style="font-size:34px">${esc(t.t)}</h1></div></div>`;
  if (r.step < 2) return head + `<h2 class="${i ? 'b' : 'a'}" style="font-size:22px">${esc(name)}: how was it?</h2>
    <div class="verdict" style="--who:var(--${i ? 'b' : 'a'})">${VERDICTS.map(([n, label]) => btn(`<span>${label}</span><span>${n} / 5</span>`, 'verdict', n, `aria-pressed="${r.v[i] === n}"`)).join('')}</div>
    <p>What made the difference? <span class="soft">Optional</span></p><div class="chips">${press(REASONS.map(x => [x, x]), r.r[i], 'reason')}</div>
    ${btn(i ? 'Show both answers' : 'Hide mine and pass the phone', 'rateNext', '', 'class="go plain"' + (r.v[i] ? '' : ' disabled'))}${btn('Cancel', 'rateCancel', '', 'class="link"')}`;
  const [x, y] = r.v, word = n => VERDICTS.find(v => v[0] === n)[1];
  return head + `<div class="said"><span class="soft">${esc(nameA())}</span><strong class="a">${word(x)}</strong></div><div class="said"><span class="soft">${esc(nameB())}</span><strong class="b">${word(y)}</strong></div>
    <p style="font-size:18px">${x > 3 && y > 3 ? 'You both liked it. Titles like this move up.' : x < 4 && y < 4 ? 'Neither of you loved it. Titles like this move down.' : 'You did not agree on this one. Titles like this will be suggested less often.'}</p>${btn('Save to our list', 'rateSave', '', 'class="go"')}`;
}
const quickNext = () => popular.find(t => !ratings.has(t.id) && !ui.quick.gone.includes(t.id) && !(settings.unseen || []).includes(t.id));
function quickScreen() {
  const t = title(ui.quick.id) || quickNext();
  if (!t) return `<div class="mid"><h2 class="big">That’s all of them</h2>${btn('Back to the list', 'quickEnd', '', 'class="go"')}</div>`;
  ui.quick.id = t.id;
  const r = ratings.get(t.id) || {a: 0, b: 0}, done = [...ratings.values()].filter(r => r.a && r.b).length;
  return `<div class="row"><h1>Have you seen it?</h1><span class="soft" style="flex:none">${done} rated</span></div>
    <div class="mid" style="justify-content:flex-start">${poster(t, 'width:min(50%,200px);margin:auto')}<div><h2 class="big" style="font-size:34px">${esc(t.t)}</h2><p class="soft">${esc(meta(t))}${(t.d || []).length ? ' · ' + esc(t.d[0]) : ''}</p></div>
    <div class="two">${stars(t.id, 'a', r.a, 'star')}${stars(t.id, 'b', r.b, 'star')}</div><p class="small soft">If only one of you has seen it, rate it just for that person.</p></div>
    ${r.a || r.b ? btn('Next title', 'quickNext', '', 'class="go"') : btn('Neither of us has seen it', 'quickSkip', t.id, 'class="go plain"')}${btn('Done for now', 'quickEnd')}`;
}
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function found() {
  const q = plain(ui.find);
  if (q.length < 2) return '';
  const hit = popular.filter(t => (t.q_ || (t.q_ = ' ' + plain(t.t))).includes(' ' + q)).sort((x, y) => (y.q_.trim() === q) - (x.q_.trim() === q) || y.w - x.w).slice(0, 6);
  return hit.map(t => btn(`${esc(t.t)} <span>${t.y} · ${film(t) ? 'film' : 'series'}${ratings.has(t.id) ? ' · on your list' : ''}</span>`, 'add', t.id)).join('') || '<p class="soft" style="padding:12px 14px">Not found. Check the spelling or try the English title.</p>';
}
function makeDeck() {
  const n = {}, out = [], gone = ui.skip.concat(ui.swiped);     // each round today brings titles you have not swiped yet
  for (const t of picks(ui.sw.kind, 'safe').concat(picks(ui.sw.kind, 'other'))) {   // not eight of the same genre
    const g = (t.g || [''])[0];
    if (out.length < 8 && (n[g] = (n[g] || 0) + 1) < 4 && !gone.includes(t.id)) out.push(t);
  }
  return out;
}

let shown = '';
function render(top) {
  if (!titles.length) return;
  if (!live) { main.innerHTML = `<h1>Movie night</h1><p class="soft">${esc(problem || 'Loading your ratings…')}</p>`; nav.hidden = true; return; }
  const setup = !settings?.services || !settings.a || ui.names, tab = setup ? 'setup' : ui.tab;
  const el = document.activeElement, keep = el?.id && main.contains(el) && el.tagName === 'INPUT' ? [el.id, el.selectionStart, el.selectionEnd] : null;
  const side = $('services')?.scrollLeft, y = main.scrollTop;
  main.innerHTML = SCREENS[tab]();
  if ($('services') && side) $('services').scrollLeft = side;
  main.scrollTop = top || shown !== tab ? 0 : y;
  shown = tab;
  if (keep && $(keep[0])) { $(keep[0]).focus(); $(keep[0]).setSelectionRange(keep[1], keep[2]); }
  nav.hidden = !!setup;
  nav.innerHTML = [['tonight', 'Tonight'], ['swipe', 'Swipe'], ['watched', 'Watched'], ['us', 'Us']].map(([id, l]) => btn(l, 'tab', id, ui.tab === id ? 'aria-current="page"' : '')).join('');
  remember();
}
function remember() { try { localStorage.setItem('mn-skip', JSON.stringify({day, skip: ui.skip, swiped: ui.swiped})); } catch {} }

/* ---------- what the buttons do ---------- */
const flip = (list, x) => list.includes(x) ? list.filter(y => y !== x) : [...list, x];
const readNames = () => { if (ui.names && $('nameA')) { ui.names.a = $('nameA').value; ui.names.b = $('nameB').value; } };
function answer(yes) {
  const s = ui.sw, id = s.deck[s.i], who = s.at;
  s[who === 'a' ? 'ya' : 'yb'][id] = yes;
  s.i++;
  advance();
}
function advance() {
  const s = ui.sw;
  if (s.i < s.deck.length) return;
  if (!s.deck.length) { ui.sw = {at: 'start', kind: s.kind}; return; }
  if (s.at === 'a') { s.at = 'pass'; s.i = 0; return; }
  finish();
}
function finish() {
  const s = ui.sw, best = l => l.sort((x, y) => guess(y).joint - guess(x).joint);
  const both = best(s.deck.filter(id => s.ya[id] && s.yb[id])), one = best(s.deck.filter(id => s.ya[id] || s.yb[id]));
  ui.swiped = [...new Set([...ui.swiped, ...s.deck])];
  s.at = 'done'; s.both = both.length > 0; s.found = s.both ? both : one.slice(0, 3);     // no match: the three closest
  const list = s.deck.filter(x => x in s.ya || x in s.yb).map(x => ({id: x, a: s.ya[x] ?? null, b: s.yb[x] ?? null}));
  const doc = {at: Date.now(), list};
  swipes = [...swipes, doc]; stale = true;
  ui.skip = [...new Set([...ui.skip, ...list.filter(x => x.a === false || x.b === false).map(x => x.id)])];   // not again today
  write('swipes/' + doc.at.toString(36) + Math.random().toString(36).slice(2, 6), 'set', doc);
}
const DO = {
  tab(x) { ui.tab = x; ui.rate = null; ui.quick = null; render(true); },
  kind(x) { ui.kind = x; }, slot(x) { ui.slot = x; },
  service(x) { saveSettings({services: flip(settings.services, x)}); },
  skip(x) { ui.skip = [...ui.skip, x]; render(true); }, unskip() { ui.skip = []; ui.swiped = []; },
  hide(x) { hidden.add(x); write('hidden/' + x, 'set', {t: title(x).t, at: Date.now()}, () => hidden.delete(x)); render(true); say(title(x).t + ' will not come up again.', () => { hidden.delete(x); write('hidden/' + x, 'delete'); render(); }); },
  unhide() { for (const x of [...hidden]) { hidden.delete(x); write('hidden/' + x, 'delete'); } },
  choose(x) {
    const t = title(x), f = guess(x), old = settings.pending;
    saveSettings({pending: {...clean(t), pa: +f.a.toFixed(2), pb: +f.b.toFixed(2)}});
    ui.sw = {at: 'start', kind: ui.sw.kind}; ui.tab = 'watched'; ui.rate = ui.quick = null; render(true);
    say(old && old.id !== x ? `Saved instead of ${old.t}. Rate it here afterwards.` : 'Saved. Rate it here afterwards.');
  },
  drop() { const p = settings.pending; saveSettings({pending: null}); say(p.t + ' can be suggested again.', () => { saveSettings({pending: p}); render(); }); },
  seen(x) { ui.tab = 'watched'; ui.rate = {id: x, step: 0, v: [0, 0], r: [[], []]}; render(true); },
  rate(x) { ui.rate = {id: x, step: 0, v: [0, 0], r: [[], []], pick: true}; render(true); },
  verdict(x) { ui.rate.v[Math.min(ui.rate.step, 1)] = +x; },
  reason(x) { const i = Math.min(ui.rate.step, 1); ui.rate.r[i] = flip(ui.rate.r[i], x); },
  rateNext() { ui.rate.step++; render(true); }, rateCancel() { ui.rate = null; render(true); },
  rateSave() {
    const r = ui.rate, t = title(r.id), p = settings.pending?.id === r.id ? settings.pending : null;
    saveRating(t, {a: r.v[0], b: r.v[1], ra: r.r[0], rb: r.r[1], at: Date.now(), ...(p ? {pick: true, pa: p.pa, pb: p.pb} : {})});
    if (p) saveSettings({pending: null});
    ui.rate = null; render(true); say('Saved.');
  },
  star(x) { const [id, who, n] = x.split(' '), now = ratings.get(id)?.[who]; saveRating(title(id), {[who]: now === +n ? 0 : +n}); },
  add(x) { ui.find = ''; if (!ratings.has(x)) saveRating(title(x), {}); else saveRating(title(x), {at: Date.now()}); document.activeElement?.blur(); say(title(x).t + ' is at the top of your list. Tap the stars to rate it.'); },
  remove(x) { const r = ratings.get(x); ratings.delete(x); stale = true; write('ratings/' + x, 'delete', null, () => ratings.set(x, r)); say(r.t + ' removed.', () => { ratings.set(x, r); stale = true; write('ratings/' + x, 'set', clone(r)); render(); }); },
  quick() { ui.tab = 'watched'; ui.rate = null; ui.quick = {gone: [], id: null}; render(true); },
  quickNext() { ui.quick.gone.push(ui.quick.id); ui.quick.id = null; render(true); },
  quickSkip(x) { ui.quick.id = null; saveSettings({unseen: [...(settings.unseen || []), x].slice(-1500)}); render(true); },
  quickEnd() { ui.quick = null; render(true); },
  never(x) { saveSettings({never: flip(settings.never || [], x)}); },
  setup() { ui.names = null; ui.names = {a: settings.a, b: settings.b, services: settings.services}; render(true); },
  setupService(x) { readNames(); ui.names.services = flip(ui.names.services, x); },
  setupDone() {
    readNames();
    const n = ui.names;
    if (!n.services.length) return say('Choose at least one service.');
    const fresh = !settings?.services;
    saveSettings({a: n.a.trim() || 'You', b: n.b.trim() || 'Partner', services: n.services});
    ui.names = null;
    if (fresh && !ratings.size) { ui.tab = 'watched'; ui.quick = {gone: [], id: null}; }
    render(true);
  },
  swipeKind(x) { ui.sw.kind = x; },
  swipeA() { ui.sw = {at: 'a', kind: ui.sw.kind, deck: makeDeck().map(t => t.id), i: 0, ya: {}, yb: {}}; render(true); },
  swipeB() { ui.sw.at = 'b'; ui.sw.i = 0; render(true); },
  swipe(x) { answer(x === 'yes'); render(true); },
  swipeSeen(x) {
    const s = ui.sw; s.deck = s.deck.filter(d => d !== x); delete s.ya[x]; delete s.yb[x];
    saveRating(title(x), {}); advance(); render(true); say(title(x).t + ' is now under Watched, ready to rate.');
  },
  swipeReset() { ui.sw = {at: 'start', kind: ui.sw.kind}; render(true); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  DO[b.dataset.do](b.dataset.x); render();
});
document.addEventListener('input', e => {
  if (e.target.id === 'find') { ui.find = e.target.value; $('found').innerHTML = found(); }
  if (e.target.id === 'nameA' || e.target.id === 'nameB') readNames();
});

/* ---------- swiping ---------- */
let drag = null;
main.addEventListener('pointerdown', e => {
  const card = e.target.closest('#card');
  if (card && e.isPrimary && !e.button) { drag = {card, x: e.clientX, dx: 0}; try { card.setPointerCapture(e.pointerId); } catch {} }
});
main.addEventListener('pointermove', e => {
  if (!drag) return;
  drag.dx = e.clientX - drag.x;
  drag.card.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 28}deg)`;
  drag.card.querySelector('.yes').style.opacity = Math.min(1, Math.max(0, drag.dx / 90));
  drag.card.querySelector('.no').style.opacity = Math.min(1, Math.max(0, -drag.dx / 90));
});
const drop = e => {
  if (!drag) return;
  const {card, dx} = drag; drag = null;
  if (e.type === 'pointerup' && Math.abs(dx) > 80 && card.isConnected) { answer(dx > 0); render(true); }
  else { card.style.transform = ''; for (const s of card.querySelectorAll('.stamp')) s.style.opacity = 0; if (later) { later = false; render(); } }
};
main.addEventListener('pointerup', drop); main.addEventListener('pointercancel', drop);
document.addEventListener('keydown', e => {
  if (!$('card') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault(); answer(e.key === 'ArrowRight'); render(true);
});

/* ---------- start ---------- */
let later = false;
const refresh = () => { if (drag) later = true; else render(); };
async function load(name) {
  const r = await fetch(name);
  if (!r.ok) throw new Error(name);
  return r.json();
}
async function start(saved) {
  if (saved?.tab) ui = {...ui, ...saved};
  try { const s = JSON.parse(localStorage.getItem('mn-skip')); if (s?.day === day && !ui.skip.length) { ui.skip = s.skip; ui.swiped = s.swiped || []; } } catch {}
  try { [titles, known, [about]] = await Promise.all(['titles.json', 'known.json', 'about.json'].map(load)); }
  catch { $('wait').textContent = 'The film list did not load. Check the connection and open the page again.'; return; }
  const all = titles.concat(known);
  byId = new Map(all.map(t => [t.id, t]));
  popular = all.slice().sort((x, y) => (film(y) ? 1 : 3.5) * y.w - (film(x) ? 1 : 3.5) * x.w);   // series get fewer votes
  Score.learnRarity(all);
  render();

  const slow = setTimeout(() => { if (!live) { problem = 'Your saved ratings cannot be reached yet. Still trying.'; render(); } }, 10000);
  db = await window.claude?.use?.('db') ?? null;
  if (!db) { clearTimeout(slow); problem = 'Your ratings can’t be opened here. Open this page on claude.ai while signed in.'; render(); return; }
  const got = {}, first = (k, s) => { if (!s.metadata.fromCache) got[k] = true; if (['settings', 'ratings', 'hidden', 'swipes'].every(x => got[x]) && !live) { live = true; clearTimeout(slow); } };
  const lost = () => { clearTimeout(slow); live = false; problem = 'The connection to your ratings was lost. Open the page again.'; render(); };
  const busy = s => s.metadata.hasPendingWrites;       // our own change is already on screen
  db.doc('settings/main').onSnapshot(s => { if (!busy(s)) { settings = s.exists ? {...s.data()} : null; stale = true; } first('settings', s); refresh(); }, lost);
  db.collection('ratings').onSnapshot(s => { if (!busy(s)) { ratings = new Map(s.docs.map(d => [d.id, {...d.data(), id: d.id}])); stale = true; } first('ratings', s); refresh(); }, lost);
  db.collection('hidden').onSnapshot(s => { if (!busy(s)) hidden = new Set(s.docs.map(d => d.id)); first('hidden', s); refresh(); }, lost);
  db.collection('swipes').orderBy('at', 'desc').limit(60).onSnapshot(s => { if (!busy(s)) { swipes = s.docs.map(d => d.data()); stale = true; } first('swipes', s); refresh(); }, lost);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ui);
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
