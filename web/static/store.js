// Stands in for Claude's storage, so app.js is the same file in both versions.
// Every tap is kept on this phone first, then sent in small groups. Nothing is lost if the connection drops.
{
  const WAIT = 7000, LONGEST = 30000, LOOK = 60000, REST = 4 * 60000;      // free storage is shared by all couples: ask sparingly
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let who = load('mn-who', null), code = '', invite = '';       // which couple this phone belongs to
  let base = {}, etag = null, known = false;                    // what the server has
  let waiting = load('mn-waiting', []), sending = [];           // what it does not have yet
  let view = {}, listeners = [], timer = 0, since = 0, busy = false, fails = 0, touched = Date.now();
  if (load('mn-sending', null)) { waiting = load('mn-sending', []).concat(waiting); keep('mn-sending', null); keep('mn-waiting', waiting); }

  const apply = (docs, ops) => {                                // same rules as lib/state.js
    const out = {...docs};
    for (const o of ops) o.how === 'delete' ? delete out[o.path] : o.how === 'set' ? out[o.path] = o.data : out[o.path] && (out[o.path] = {...out[o.path], ...o.data});
    return out;
  };
  const snap = path => ({id: path.split('/').pop(), exists: path in view, data: () => view[path] && structuredClone(view[path]), metadata: {fromCache: false, hasPendingWrites: false}});
  function show(force) {
    const next = apply(base, sending.concat(waiting));
    if (!force && JSON.stringify(next) === JSON.stringify(view)) return;
    view = next;
    if (known) for (const f of listeners) f();
  }

  const note = document.createElement('div');
  note.id = 'offline'; note.hidden = true; note.setAttribute('role', 'status');
  document.addEventListener('DOMContentLoaded', () => document.body.append(note));
  const tell = text => { note.textContent = text; note.hidden = !text; };
  const locked = () => location.reload();                       // the code page comes up; waiting taps stay on this phone

  async function send(leaving) {
    clearTimeout(timer); timer = 0;
    if (busy || !known || !waiting.length) return;            // first find out whose phone this is
    busy = true;
    sending = waiting.splice(0, 400); since = waiting.length ? Date.now() : 0;
    keep('mn-sending', sending); keep('mn-waiting', waiting);
    try {
      const body = JSON.stringify({who, ops: sending});
      const r = await fetch('/api/state', {method: 'POST', headers: {'Content-Type': 'application/json'}, body, keepalive: !!leaving && body.length < 60000});
      if (r.status === 401) { back(); return locked(); }
      if (r.status === 409) { sending = []; for (const k of ['mn-waiting', 'mn-sending', 'mn-place']) keep(k, null); return locked(); }
      if (r.status === 429) { back(); tell('The free saving limit is reached for now. Your ratings wait on this phone.'); timer = setTimeout(send, 30 * 60000); return; }
      if (r.status === 400 || r.status === 413 || r.status === 415) { sending = []; keep('mn-sending', null); tell('The last change could not be saved.'); setTimeout(() => tell(''), 6000); show(); return; }
      if (!r.ok) throw 0;
      const got = await r.json();
      sending = []; keep('mn-sending', null);
      base = got.docs; etag = got.etag; known = true; fails = 0; tell(''); show();
      if (waiting.length) plan();
    } catch {
      back(); fails++;
      if (fails > 1) tell('No connection. Your changes wait on this phone.');
      timer = setTimeout(send, Math.min(60000, 4000 * 2 ** fails));
    } finally { busy = false; if (waiting.length && !timer) plan(); }
  }
  // Another couple signed in on this phone: forget everything the last one left here.
  function meet(got) {
    if (who && who !== got.who || !who && got.who !== 'owner') { for (const k of ['mn-waiting', 'mn-sending', 'mn-place', 'mn-skip']) keep(k, null); waiting = []; sending = []; }
    if (who !== got.who) { who = got.who; keep('mn-who', who); }
    if (got.code) code = got.code;
    if (got.invite) invite = got.invite;
  }
  const back = () => { waiting = sending.concat(waiting); sending = []; keep('mn-sending', null); keep('mn-waiting', waiting); };
  function plan() {
    if (fails && timer) return;
    if (!since) since = Date.now();
    clearTimeout(timer);
    timer = setTimeout(send, Math.max(0, Math.min(WAIT, since + LONGEST - Date.now())));
  }
  function change(path, how, data) {
    waiting.push({path, how, ...(data ? {data: structuredClone(data)} : {})});
    keep('mn-waiting', waiting);
    view = apply(base, sending.concat(waiting));
    plan();
  }
  async function look() {
    if (busy) return;
    try {
      const r = await fetch('/api/state' + (etag ? '?known=' + encodeURIComponent(etag) : ''), {cache: 'no-store'});
      if (r.status === 401) return locked();
      if (!r.ok) throw 0;
      const got = await r.json();
      if (busy) return;                                         // a save finished meanwhile and is newer
      const first = !known;
      if (first) meet(got);
      if (!got.same) { base = got.docs; etag = got.etag; }
      known = true; if (!waiting.length) tell('');
      show(first);
    } catch { if (!known) setTimeout(look, 5000); }
  }

  const doc = path => ({
    set: async d => change(path, 'set', d), update: async d => change(path, 'update', d), delete: async () => change(path, 'delete'),
    onSnapshot: f => { const run = () => f(snap(path)); listeners.push(run); if (known) run(); }
  });
  const collection = (name, by) => ({
    orderBy: k => collection(name, k), limit: () => collection(name, by),
    onSnapshot: f => {
      const run = () => {
        const docs = Object.keys(view).filter(p => p.startsWith(name + '/')).sort().map(snap);
        if (by) docs.sort((a, b) => b.data()[by] - a.data()[by]);
        f({docs, size: docs.length, empty: !docs.length, metadata: {fromCache: false, hasPendingWrites: false}});
      };
      listeners.push(run); if (known) run();
    }
  });

  /* small extras the page shows only here */
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const link = () => location.origin + '/join?invite=' + encodeURIComponent(invite);
  const extras = place => {
    const mine = code ? `<div class="said"><span class="soft">Your couple’s code</span><strong style="font-size:26px;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all">${esc(code)}</strong></div>` : '';
    if (place === 'setup') return mine && mine + '<p class="small soft">Save it now. Your partner opens the same address and enters this code, and you need it on a new phone. You can find it again under Us.</p>';
    return `<h2 style="margin-top:8px">Phones and sharing</h2>${mine}<p class="small soft">${code ? 'Enter it at ' + esc(location.host) + ' to add your other phone.' : 'To add another phone, open ' + esc(location.host) + ' and enter your shared code.'}</p>
      ${invite ? '<button data-mn="invite">Invite another couple</button><p class="small soft">They get their own code and their own ratings. Send the link only to people you want in.</p>' : ''}
      <form method="post" action="/api/leave" id="leave"><button class="link small">Sign out on this phone</button></form>`;
  };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-mn=invite]');
    if (!b) return;
    const all = {title: 'Movie night', text: 'Find films and series that suit you both. Open this link to start your own:', url: link()};
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share(all); await navigator.clipboard.writeText(link()); b.textContent = 'Link copied'; }
    catch (x) { if (x?.name !== 'AbortError') b.insertAdjacentHTML('afterend', `<p class="small" style="overflow-wrap:anywhere;user-select:all">${esc(link())}</p>`); }
  });
  document.addEventListener('submit', async e => {               // save what is still waiting before signing out
    if (e.target.id !== 'leave') return;
    e.preventDefault();
    for (let n = 0; n < 20 && (waiting.length || busy); n++) { if (!busy) await send(); await new Promise(r => setTimeout(r, 250)); if (fails) break; }
    if (waiting.length || sending.length) return tell('Some changes are not saved yet. Connect to the internet before you sign out.');
    state = null; for (const k of ['mn-waiting', 'mn-sending', 'mn-place', 'mn-skip', 'mn-who']) keep(k, null);
    HTMLFormElement.prototype.submit.call(e.target);
  });

  let state = null;                                             // phones drop pages in the background: carry on where you were
  const park = () => { if (state) keep('mn-place', {at: Date.now(), ui: state()}); };
  window.claude = {
    use: async n => n === 'db' ? {doc, collection} : null, extras,
    hot: {snapshot: f => { state = f; }, ready: f => { const p = load('mn-place', null); f(p && Date.now() - p.at < 3 * 3600000 ? p.ui : undefined); }}
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { park(); send(true); } else { touched = Date.now(); waiting.length ? send() : look(); } });
  addEventListener('pagehide', () => { park(); send(true); });
  addEventListener('online', () => { fails = 0; waiting.length ? send() : look(); });
  addEventListener('pointerdown', () => { touched = Date.now(); }, true);
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - touched < REST && !waiting.length) look(); }, LOOK);
  look().then(() => { if (waiting.length) plan(); });
}
