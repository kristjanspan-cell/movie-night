// Runs before every file and every request: without the cookie, only the code page or an invited welcome page is served.
import {rightInvite, whoIs} from './lib/auth.js';
import {already, door, sorry, welcome} from './lib/page.js';

export const config = {runtime: 'nodejs'};
const OPEN = new Set(['/api/login', '/api/join', '/api/leave', '/manifest.webmanifest', '/icon-180.png', '/icon-512.png']);   // no private data in these

export default function middleware(request) {
  const url = new URL(request.url);
  if (OPEN.has(url.pathname)) return;
  if (url.pathname === '/join') {
    const invite = url.searchParams.get('invite');
    if (!rightInvite(invite)) return sorry('This invite doesn’t work', 'Check that you opened the whole link, or ask for a new one.', 403);
    return whoIs(request) ? already() : welcome(invite);
  }
  if (whoIs(request)) return;
  return (request.headers.get('accept') || '').includes('text/html') ? door()
    : new Response('Locked', {status: 401, headers: {'Cache-Control': 'no-store'}});
}
