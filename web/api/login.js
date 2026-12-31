import * as blob from '@vercel/blob';
import {cookie, fileOf, ownSite, whoseCode} from '../lib/auth.js';
import {door} from '../lib/page.js';
import {makeState} from '../lib/state.js';

let tries = [];                                   // slows guessing down; the long codes are the real protection
export async function POST(request) {
  const now = Date.now();
  if (!ownSite(request)) return door('', 403);
  tries = tries.filter(t => now - t < 60000);
  if (tries.length >= 10) return door('Too many tries. Wait a minute.', 429);
  if (+request.headers.get('content-length') > 2000) return door('That is not the code.', 413);
  const who = whoseCode(new URLSearchParams((await request.text()).slice(0, 2000)).get('code'));
  let there = who === 'owner';
  if (who && !there) try { there = !!(await makeState(blob, fileOf(who)).read()).etag; } catch { return door('Something went wrong. Try again in a moment.', 503); }
  if (!there) {
    tries.push(now);
    await new Promise(r => setTimeout(r, 500));
    return door('That is not the code. Try again.');
  }
  return new Response(null, {status: 303, headers: {Location: '/', 'Set-Cookie': cookie(who), 'Cache-Control': 'no-store'}});
}
export const GET = () => new Response(null, {status: 303, headers: {Location: '/'}});
