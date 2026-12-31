// Copies every couple's ratings to ../cache/backup on this Mac, so a mistake online can be undone. Keeps the last 12. Changes nothing online. Run: npm run backup
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url'; import * as blob from '@vercel/blob'; import {makeState} from './lib/state.js';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../cache/backup');
const {docs} = await makeState(blob, 'movie-night.json').read(), n = Object.keys(docs).filter(k => k.startsWith('ratings/')).length;
const couples = {};
for (const b of (await blob.list({prefix: 'couples/', limit: 100})).blobs) couples[b.pathname] = JSON.parse(await new Response((await blob.get(b.pathname, {access: 'private', useCache: false})).stream).text());
if (!n) { console.error('BACKUP FAILED: no ratings found'); process.exit(1); }
fs.mkdirSync(dir, {recursive: true, mode: 0o700});
fs.writeFileSync(path.join(dir, `ratings-${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify({docs, couples}), {mode: 0o600});
for (const f of fs.readdirSync(dir).filter(f => /^ratings-.*\.json$/.test(f)).sort().slice(0, -12)) fs.unlinkSync(path.join(dir, f));
console.log('BACKUP OK', n, 'ratings,', Object.keys(couples).length, 'other couples');
