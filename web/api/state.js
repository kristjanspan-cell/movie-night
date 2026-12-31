import * as blob from '@vercel/blob';
import {fileOf, invite, noCookie, ownSite, whoIs} from '../lib/auth.js';
import {Refused, makeState} from '../lib/state.js';

const send = (body, status = 200, headers = {}) => Response.json(body, {status, headers: {'Cache-Control': 'private, no-store', ...headers}});
async function answer(request, work) {
  const who = whoIs(request);                                          // checked here too, not only in middleware.js
  if (!who) return send({error: 'Locked'}, 401);
  const tag = who.slice(0, 8), state = makeState(blob, fileOf(who), who !== 'owner');      // the file comes from the cookie, never from the request
  try {
    const r = await work(state, tag);
    return send(r.same ? {same: true, who: tag} : {etag: r.etag, docs: r.docs, who: tag, ...(who === 'owner' ? {invite: invite()} : {code: r.code})});
  } catch (e) {
    if (e instanceof Refused) return send({error: e.message}, e.status, e.status === 401 ? {'Set-Cookie': noCookie()} : {});
    console.error(e?.name, e?.message);
    return send({error: 'Storage'}, 503);
  }
}
export const GET = request => answer(request, state => state.read(new URL(request.url).searchParams.get('known')));
export const POST = request => answer(request, async (state, tag) => {
  if (!ownSite(request)) throw new Refused(403, 'Wrong site');
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new Refused(415, 'Bad request');
  const text = await request.text();
  if (text.length > 1e6) throw new Refused(413, 'Too large');
  let body; try { body = JSON.parse(text); } catch { throw new Refused(400, 'Bad request'); }
  if (body?.who !== tag) throw new Refused(409, 'Other couple');        // changes left on a phone by another couple never land here
  return state.save(body.ops);
});
