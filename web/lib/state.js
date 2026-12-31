// All ratings, settings and swipes of one couple are one private file. Every save says which version it was based on, so two phones
// saving at the same moment cannot overwrite each other: the second one is applied again on top of the first.
const KINDS = new Set(['settings', 'ratings', 'hidden', 'swipes']);
const PER_DAY = 120, PER_MONTH = 500;             // for each couple. Vercel's free storage stops for everyone after 2,000 saves a month

export class Refused extends Error { constructor(status, text) { super(text); this.status = status; } }

export function check(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 500) throw new Refused(400, 'Bad request');
  for (const o of ops) {
    const m = o && typeof o.path === 'string' && /^([a-z]+)\/([A-Za-z0-9]{1,40})$/.exec(o.path);
    if (!m || !KINDS.has(m[1]) || !['set', 'update', 'delete'].includes(o.how)) throw new Refused(400, 'Bad request');
    if (m[1] === 'settings' && (m[2] !== 'main' || o.how === 'delete')) throw new Refused(400, 'Bad request');
    if (o.how !== 'delete' && (!o.data || typeof o.data !== 'object' || Array.isArray(o.data) || JSON.stringify(o.data).length > 30000)) throw new Refused(400, 'Bad request');
  }
}
export function apply(docs, ops) {
  const out = {...docs};
  for (const o of ops) {
    if (o.how === 'delete') delete out[o.path];
    else if (o.how === 'set') out[o.path] = o.data;
    else if (out[o.path]) out[o.path] = {...out[o.path], ...o.data};      // a title removed on the other phone stays removed
  }
  const old = Object.keys(out).filter(p => p.startsWith('swipes/')).sort((a, b) => out[b].at - out[a].at).slice(60);
  for (const p of old) delete out[p];
  return out;
}
function countSave(use, now) {
  const day = now.toISOString().slice(0, 10), month = day.slice(0, 7);
  const n = {day, d: use?.day === day ? use.d + 1 : 1, month, m: use?.month === month ? use.m + 1 : 1};
  if (n.d > PER_DAY || n.m > PER_MONTH) throw new Refused(429, 'Limit');
  return n;
}

/** existing: this file must already be there (a couple's file is only made by an invite) */
export const makeState = (blob, FILE, existing = false) => {
  async function read(known) {
    const r = await blob.get(FILE, {access: 'private', useCache: false, ...(known ? {ifNoneMatch: known} : {})});
    if (!r) { if (existing) throw new Refused(401, 'Gone'); return {etag: null, docs: {}, use: null}; }
    if (r.statusCode === 304) return {same: true};
    const body = JSON.parse(await new Response(r.stream).text());
    return {etag: r.blob.etag.replace(/^W\//, ''), docs: body.docs, use: body.use, rest: {code: body.code, made: body.made}, code: body.code};   // larger files get a W/ in front, which saving refuses
  }
  async function save(ops) {
    check(ops);
    for (let n = 0; n < 6; n++) {
      const now = await read(), docs = apply(now.docs, ops), text = JSON.stringify({...now.rest, docs, use: countSave(now.use, new Date())});
      if (text.length > 3e6) throw new Refused(413, 'Full');
      try {
        // a new file is only created if there is none: a failed read can never wipe the ratings
        const p = await blob.put(FILE, text, {access: 'private', contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 60,
          ...(now.etag ? {allowOverwrite: true, ifMatch: now.etag} : {allowOverwrite: false})});
        return {etag: p.etag, docs, code: now.code};
      } catch (e) {
        if (!(e instanceof blob.BlobPreconditionFailedError) && !/already exists/i.test(e?.message || '')) throw e;
        await new Promise(r => setTimeout(r, 60 + Math.random() * 200 * (n + 1)));
      }
    }
    throw new Refused(503, 'Busy');
  }
  return {read, save};
};
