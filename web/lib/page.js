import {ownerReady} from './auth.js';
// The only pages a stranger sees. They have no script and give nothing away.
const page = (inside, status) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Movie night</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon-180.png"><link rel="icon" href="/icon-180.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#12211D;color:#F1F0E4;color-scheme:dark;font:17px/1.4 Barlow,system-ui,sans-serif}
form{width:min(100% - 40px,340px);display:grid;gap:14px;padding:24px 0}h1{margin:0;font-size:36px;line-height:1.05}p{margin:0}.soft{color:#BFCBC4;font-size:15px}[role=alert]{color:#F2C261}label{font-weight:500}
input:not([type=hidden]){box-sizing:border-box;width:100%;height:50px;margin-top:6px;padding:0 14px;border:1px solid #6F8A83;border-radius:6px;background:#0D1916;color:inherit;font:inherit}
button{height:52px;border:0;border-radius:6px;background:#F2C261;color:#1B1605;font:600 17px Barlow,system-ui,sans-serif}a{color:#F2C261}:focus-visible{outline:3px solid #fff;outline-offset:2px}</style></head>
<body>${inside}</body></html>`, {status, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});

export const door = (note = '', status = 401) => page(`<form method="post" action="/api/login"><h1>Movie night</h1>${ownerReady() ? `${note && `<p role="alert">${note}</p>`}
<label>Your shared code<input name="code" type="password" autocomplete="current-password" autocapitalize="none" required autofocus></label><button>Open</button>
<p class="soft">New here? Ask the person who told you about it for an invite link.</p>` : '<p>Not set up yet: APP_CODE is missing or shorter than 12 characters.</p>'}</form>`, status);

export const welcome = invite => page(`<form method="post" action="/api/join"><h1>Movie night for the two of you</h1>
<p>It learns what each of you likes and suggests films and series that suit you both, from the streaming services you have in Slovenia.</p>
<p>You get your own code and your own ratings. Other couples can’t see them.</p><input type="hidden" name="invite" value="${invite}"><button>Start</button>
<p class="soft">Your names, ratings and swipes are saved so both of your phones can show them. The person who runs this app keeps the storage. Has your partner already started? Then <a href="/">open it with your code</a> instead.</p></form>`, 200);

export const already = () => page(`<form method="post" action="/api/leave"><h1>This phone is already in</h1><p>It is signed in to a couple’s Movie night. <a href="/">Open it</a></p>
<p class="soft">To start a new one here, sign out first and then open the invite link again. Have your code ready if you want to come back.</p><button>Sign out</button></form>`, 200);

export const sorry = (title, text, status) => page(`<form action="/"><h1>${title}</h1><p>${text}</p></form>`, status);
