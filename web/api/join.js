import * as blob from '@vercel/blob';
import {cookie, fileOf, newCouple, ownSite, rightInvite, whoIs} from '../lib/auth.js';
import {sorry} from '../lib/page.js';

const MOST = 15;                                  // free storage is shared by everyone
export async function POST(request) {
  if (!ownSite(request)) return sorry('That didn’t work', 'Open the invite link again.', 403);
  if (whoIs(request)) return new Response(null, {status: 303, headers: {Location: '/'}});
  if (!rightInvite(new URLSearchParams((await request.text()).slice(0, 2000)).get('invite'))) return sorry('This invite doesn’t work', 'Ask for a new one.', 403);
  try {
    if ((await blob.list({prefix: 'couples/', limit: 100})).blobs.length >= MOST) return sorry('It’s full', 'There is no room for more couples right now. Tell the person who invited you.', 403);
    const {code, who} = newCouple();
    // never overwrites: if this code were ever taken, it fails and they press Start again
    await blob.put(fileOf(who), JSON.stringify({docs: {}, code, made: new Date().toISOString().slice(0, 10)}), {access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: false, cacheControlMaxAge: 60});
    return new Response(null, {status: 303, headers: {Location: '/', 'Set-Cookie': cookie(who), 'Cache-Control': 'no-store'}});
  } catch (e) {
    console.error(e?.name, e?.message);
    return sorry('That didn’t work', 'Open the invite link and try again in a moment.', 503);
  }
}
export const GET = () => new Response(null, {status: 303, headers: {Location: '/'}});
