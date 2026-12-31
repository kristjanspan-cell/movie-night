// Who is asking? Two ways in:
//   the owners' own code, kept in Vercel's settings as APP_CODE
//   a couple's code: four words made here when they join by invite. APP_SECRET, also in Vercel's settings, ties them together.
// After the right code, the phone gets a signed cookie. Each couple's ratings are a separate private file.
import {createHmac, randomInt, scryptSync, timingSafeEqual} from 'node:crypto';
import {WORDS} from './words.js';

const DAYS = 365, COOKIE = '__Host-mn', OWNER = 'owner';
let made = {};
const env = name => (process.env[name] || '').trim();
export const ownerReady = () => env('APP_CODE').length >= 12;
export const couplesReady = () => env('APP_SECRET').length >= 32;

function key(who) {
  if (who !== OWNER) return env('APP_SECRET');
  if (made.code !== env('APP_CODE')) made = {code: env('APP_CODE'), key: scryptSync(env('APP_CODE'), 'movie-night cookie', 32)};
  return made.key;
}
const sign = (who, text) => createHmac('sha256', key(who)).update(text).digest('base64url');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const plain = s => String(s || '').trim().toLowerCase().replace(/[\s,.-]+/g, ' ');   // capitals, dashes and commas don't matter

/* a couple's code: three random words and a fourth that proves the code was made here, so guesses never reach the storage */
const last = three => WORDS[createHmac('sha256', key()).update('check ' + three).digest()[0]];
const idOf = code => createHmac('sha256', key()).update('couple ' + code).digest('hex').slice(0, 24);
export function newCouple() {
  const three = Array.from({length: 3}, () => WORDS[randomInt(WORDS.length)]).join(' '), code = three + ' ' + last(three);
  return {code, who: idOf(code)};
}
/** 'owner', a couple's id (the caller still has to check that it exists), or null */
export function whoseCode(typed) {
  const code = plain(typed);
  if (ownerReady() && same(sign(OWNER, 'code ' + code), sign(OWNER, 'code ' + plain(env('APP_CODE'))))) return OWNER;
  const w = code.split(' ');
  return couplesReady() && w.length === 4 && w.every(x => WORDS.includes(x)) && same(w[3], last(w.slice(0, 3).join(' '))) ? idOf(code) : null;
}

export const invite = () => couplesReady() ? sign('', 'invite 1').slice(0, 20) : null;      // change the 1 to cancel old invite links
export const rightInvite = typed => couplesReady() && same(String(typed || ''), invite());

const seal = value => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax`;
export function cookie(who) {
  const until = Math.floor(Date.now() / 1000) + DAYS * 86400;
  return seal(who === OWNER ? `${until}.${sign(OWNER, 'until ' + until)}` : `c.${who}.${until}.${sign(who, `${who} until ${until}`)}`) + `; Max-Age=${DAYS * 86400}`;
}
export const noCookie = () => seal('') + '; Max-Age=0';
export function whoIs(request) {
  for (const c of (request.headers.get('cookie') || '').split(/;\s*/)) {
    if (!c.startsWith(COOKIE + '=')) continue;
    const m = /^(?:c\.([0-9a-f]{24})\.)?(\d{10})\.([\w-]{43})$/.exec(c.slice(COOKIE.length + 1));
    if (!m || +m[2] <= Date.now() / 1000) continue;
    if (m[1] ? couplesReady() && same(m[3], sign(m[1], `${m[1]} until ${m[2]}`)) : ownerReady() && same(m[3], sign(OWNER, 'until ' + m[2]))) return m[1] || OWNER;
  }
  return null;
}
/** Forms sent from another website are refused. */
export function ownSite(request) {
  const site = request.headers.get('sec-fetch-site');                 // the browser's own word for it, where it sends one
  if (site) return site === 'same-origin' || site === 'none';
  const from = request.headers.get('origin');
  if (!from) return true;
  try { return new URL(from).host === request.headers.get('host'); } catch { return false; }
}
export const fileOf = who => who === OWNER ? 'movie-night.json' : `couples/${who}.json`;
