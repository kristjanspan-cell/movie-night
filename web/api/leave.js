import {noCookie, ownSite} from '../lib/auth.js';
const home = headers => new Response(null, {status: 303, headers: {Location: '/', 'Cache-Control': 'no-store', ...headers}});
export const POST = request => home(ownSite(request) ? {'Set-Cookie': noCookie()} : {});
export const GET = () => home({});
