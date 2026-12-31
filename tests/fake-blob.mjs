// Pretend Vercel Blob: same rules (versions, no overwrite unless asked), kept in memory. For tests only.
// Like the real one, it hands out a weak version label (W/) for larger files but only accepts the strong one when saving.
import {randomUUID} from 'node:crypto';
export const files = new Map(), stats = {reads: 0, writes: 0, down: false, slow: 0};
export class BlobPreconditionFailedError extends Error {}
const pause = () => new Promise(r => setTimeout(r, Math.random() * stats.slow));
export async function get(name, {ifNoneMatch} = {}) {
  stats.reads++; await pause(); if (stats.down) throw new Error('down');
  const f = files.get(name);
  return !f ? null : f.etag === ifNoneMatch ? {statusCode: 304, stream: null, blob: {etag: f.etag}} : {statusCode: 200, stream: new Response(f.body).body, blob: {etag: (f.body.length > 1000 ? 'W/' : '') + f.etag}};
}
export async function put(name, body, {ifMatch, allowOverwrite}) {
  stats.writes++; await pause(); if (stats.down) throw new Error('down');
  const f = files.get(name);
  if (ifMatch && f?.etag !== ifMatch) throw new BlobPreconditionFailedError('mismatch');
  if (f && !allowOverwrite) throw new Error('This blob already exists');
  const etag = '"' + randomUUID() + '"'; files.set(name, {body, etag}); return {etag};
}
export async function list({prefix = ''} = {}) { return {blobs: [...files.keys()].filter(k => k.startsWith(prefix)).map(pathname => ({pathname}))}; }
