import { createAccess } from './access.mjs';
import { visibleWorks } from '../src/assessment.js';
import { replayData } from '../src/replay.js';
import { assessTurn } from './assessor.mjs';
import { localGuide, toolAllowed } from '../src/localGuide.js';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artUrl, newId } from '../src/shared.js';
import { approveObservation, parent, assetRef, createStore, allowInteraction, autosave, cheer, findWork, invite, mode, Problem, receipt, save, settings, text } from './store.mjs';
import { components, onlineComponents, responseText } from './ai.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(resolve(root, '.env'))) process.loadEnvFile(resolve(root, '.env'));
const dataDirectory = resolve(process.env.DOODLE_DATA_DIR || resolve(root, '.doodle-data'));
const store = createStore(dataDirectory);
const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const access = createAccess(dataDirectory, dev && ['127.0.0.1', 'localhost'].includes(host));
const cloud = Boolean(process.env.OPENAI_API_KEY);
const pending = new Map();
const assessing = new Set();

function scheduleAssessment(workId, event) {
  if (!cloud || !store.state.settings.assessOnline || !event.start || !event.preview || assessing.has(event.id)) return;
  assessing.add(event.id);
  assessTurn(store, workId, event.id).catch(() => {
    store.change(state => {
      findWork(state, workId).events.find(item => item.id === event.id).assessment.failed = true;
    });
  }).finally(() => assessing.delete(event.id));
}
const imageType = 'image/png';
const audio = /^(audio\/(webm|ogg|mp4|wav|mpeg|x-m4a|aac)|video\/webm)$/;

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req, max = 12 * 1024 * 1024) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > max) { req.resume(); throw new Problem(413, 'File too large. Shorten the recording or use fewer strokes.'); }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function payload(req, max) {
  const bytes = await body(req, max);
  try {
    const data = JSON.parse(bytes.toString());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch { throw new Problem(400, 'Invalid request.'); }
}

function delivery(res, path, type, range, cache = 'no-cache') {
  if (!existsSync(path) || !statSync(path).isFile()) throw new Problem(404, 'File not found.');
  const size = statSync(path).size;
  const headers = { 'Content-Type': type, 'Content-Length': size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': cache, 'Accept-Ranges': 'bytes' };
  if (range) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    if (!match || start > end || start < 0 || (!match[1] && !match[2])) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
    return createReadStream(path, { start, end }).pipe(res);
  }
  res.writeHead(200, headers);
  return createReadStream(path).pipe(res);
}

async function guide(role, workId, data) {
  const state = store.state;
  toolAllowed(state, role, data);
  const work = findWork(state, workId);
  const layerNames = Array.isArray(data.stickers) ? data.stickers.slice(0, 8).map(item => text(item, 36)).filter(Boolean) : [];
  const strokes = Number.isFinite(data.strokes) ? Math.max(0, Math.min(data.strokes, 1000)) : 0;
  const idea = text(data.idea, 220);
  if (data.task === 'refine' && !idea) throw new Problem(400, 'Tell me what you want to draw first.');
  if (cloud && state.settings.external && data.local !== true) {
    const input = JSON.stringify({ age: state.settings.age, guidance: state.settings.guidance, theme: work.art, layerCount: layerNames.length, strokes, idea, task: data.task });
    const language = data.language === 'zh' ? 'Simplified Chinese' : 'English';
    const answer = await responseText(`You are Doodle Buddy, an AI drawing helper for children ages 4 to 8. Reply in simple, brief ${language}. Only help when asked. Never score, judge, impersonate a parent or ask for personal information. For refine, ask one question about a color, shape or position. Otherwise suggest one simple drawing step or story question based on the canvas. For more guidance, you may add a second step.`, input);
    return { answer, source: 'Online AI' };
  }
  return localGuide(state, workId, data);
}

function generate(role, workId, data) {
  if (typeof data.key !== 'string' || !/^[\w-]{1,80}$/.test(data.key)) throw new Problem(400, 'Missing sticker request ID.');
  const id = `${role}:generate:${workId}:${data.key}`;
  if (Object.hasOwn(store.state.receipts, id)) return store.state.receipts[id];
  const state = store.state;
  const work = findWork(state, workId);
  const idea = text(data.idea, 220);
  const detail = text(data.detail, 160);
  mode(state, role, 'ai');
  if (!idea) throw new Problem(400, 'Tell me what you want to draw first.');
  if (role === 'child' && work.used >= state.settings.limit) throw new Problem(403, 'No more sticker requests for this drawing. You can still edit existing stickers.');
  const lock = `${role}:${workId}`;
  if (pending.has(lock)) {
    if (pending.get(lock).id === id) return pending.get(lock).promise;
    throw new Problem(409, 'Stickers are still being made. Please wait.');
  }
  const online = cloud && state.settings.external && data.local !== true;
  const promise = (async () => {
    const assets = online ? await onlineComponents(idea, detail, state.settings.age) : components(`${idea} ${detail}`);
    return receipt(store, role, `generate:${workId}`, data.key, (next) => {
      const current = findWork(next, workId);
      mode(next, role, 'ai');
      if (role === 'child' && current.used >= next.settings.limit) throw new Problem(403, 'No sticker requests left.');
      if (online && !next.settings.external) throw new Problem(409, 'Online AI was turned off. The result was not saved.');
      const stickers = assets.map(({ key, name, bytes }) => {
        if (!bytes) return { name, src: artUrl(key) };
        const asset = newId();
        writeFileSync(store.media(asset), bytes, { mode: 0o600 });
        next.assets[asset] = { kind: 'sticker', type: imageType, owner: role };
        return { name, src: `/media/${asset}` };
      });
      if (role === 'child') current.used++;
      return { stickers, used: current.used, source: online ? 'AI-generated stickers' : 'Local stickers' };
    });
  })().finally(() => pending.delete(lock));
  pending.set(lock, { id, promise });
  return promise;
}

function childSettings({ free, ai, limit, guidance, external }) {
  return { free, ai, limit, guidance, external };
}

async function api(req, path) {
  const role = req.headers['x-doodle-role'];
  access.requireSession(req, role);
  if (req.method === 'GET' && path === '/api/family') {
    const { works, settings: preferences, notices } = store.state;
    return { works: visibleWorks(works, role), assessing: role === 'child' ? [] : [...assessing], settings: role === 'child' ? childSettings(preferences) : preferences, notices: notices.filter(item => item.to === role), cloud };
  }
  const replay = path.match(/^\/api\/works\/([\w-]+)\/replay$/);
  if (req.method === 'GET' && replay) return replayData(findWork(store.state, replay[1]));
  if (req.method !== 'POST') throw new Problem(404, 'Endpoint not found.');
  if (path === '/api/media') {
    const kind = req.headers['x-doodle-kind'];
    const type = String(req.headers['content-type']).split(';')[0];
    if (!(kind === 'audio' && audio.test(type)) && !(kind === 'preview' && type === imageType)) throw new Problem(415, 'Unsupported audio or image format.');
    const bytes = await body(req, 8 * 1024 * 1024);
    if (!bytes.length || (kind === 'preview' && bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a')) throw new Problem(400, 'Could not read the file.');
    const id = newId();
    writeFileSync(store.media(id), bytes, { mode: 0o600 });
    store.change(state => { state.assets[id] = { type, kind, owner: role }; });
    return { url: `/media/${id}` };
  }
  const data = await payload(req);
  if (path === '/api/settings') return settings(store, role, { ...data, assessOnline: cloud && data.assessOnline });
  if (path === '/api/invite') return invite(store, role, data);
  if (path === '/api/read') return store.change(state => {
    state.notices.filter(item => item.to === role && item.workId === data.workId).forEach(item => { item.read = true; });
    return { ok: true };
  });
  const match = path.match(/^\/api\/works\/([\w-]+)\/(draft|cheer|save|guide|generate|transcribe|approve|assess)$/);
  if (!match) throw new Problem(404, 'Endpoint not found.');
  const [, id, action] = match;
  allowInteraction(findWork(store.state, id), role);
  if (action === 'draft') return autosave(store, role, id, data);
  if (action === 'cheer') return cheer(store, role, id, data);
  if (action === 'approve') return approveObservation(store, role, id, data);
  if (action === 'assess') {
    parent(role);
    const event = findWork(store.state, id).events.find(item => item.id === data.eventId);
    if (!cloud || !store.state.settings.assessOnline || !event?.start || !event.preview || event.assessment?.source !== 'local') throw new Problem(403, 'Online review is unavailable for this turn.');
    scheduleAssessment(id, event);
    return { ok: true };
  }
  if (action === 'save') {
    const revision = findWork(store.state, id).revision;
    const saved = save(store, role, id, data);
    if (saved.revision > revision) scheduleAssessment(id, findWork(store.state, id).events.at(-1));
    return saved;
  }
  if (action === 'generate') return generate(role, id, data);
  if (action === 'guide') return guide(role, id, data);
  findWork(store.state, id);
  mode(store.state, role, 'ai');
  const url = assetRef(store.state, data.voice, 'audio', role);
  if (!url || !cloud || !store.state.settings.external) throw new Problem(403, 'Online transcription is off. Type your idea instead.');
  const asset = url.split('/').pop();
  try {
    const { readFile } = await import('node:fs/promises');
    const type = store.state.assets[asset].type;
    const form = new FormData();
    form.set('model', process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe');
    form.set('language', data.language === 'zh' ? 'zh' : 'en');
    form.set('file', new Blob([await readFile(store.media(asset))], { type }), `idea.${type.split('/')[1].replace('x-m4a', 'm4a')}`);
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(50000) });
    if (!response.ok) throw new Error();
    const transcript = text((await response.json()).text, 220);
    if (!transcript) throw new Error();
    return { text: transcript };
  } catch { throw new Problem(502, 'Transcription failed. Play the recording and type your idea.'); }
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': imageType };
const distribution = resolve(root, 'dist');
let vite;
// Only send invalidations. Each browser fetches its own role-filtered view.
const listeners = new Map();
function watch(req, res, client) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.write(': connected\n\n');
  listeners.set(res, client);
  const heartbeat = setInterval(() => res.write(': alive\n\n'), 20000);
  res.on('close', () => { clearInterval(heartbeat); listeners.delete(res); });
}

const server = createServer(async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if ((path.startsWith('/api/') || path.startsWith('/media/')) && req.headers.origin) {
      let origin;
      try { origin = new URL(req.headers.origin); }
      catch { throw new Problem(403, 'Please use the same family page.'); }
      if (origin.host !== req.headers.host || !['http:', 'https:'].includes(origin.protocol)) throw new Problem(403, 'Please use the same family page.');
    }
    if (/^\/api\/(session|login|logout|pair|unpair)$/.test(path)) {
      const data = req.method === 'POST' ? await payload(req, 2048) : null;
      return json(res, await access.handle(req, res, path, data));
    }
    if (path === '/api/changes' && req.method === 'GET') {
      const params = new URL(req.url, 'http://localhost').searchParams;
      access.stream(req, res, params.get('studio'));
      return watch(req, res, params.get('client'));
    }
    if (path.startsWith('/api/')) {
      const result = await api(req, path);
      if (req.method === 'POST' && !/\/(media|guide|transcribe)$/.test(path)) {
        for (const [stream, client] of listeners) {
          if (client !== req.headers['x-doodle-client']) stream.write('data: changed\n\n');
        }
      }
      return json(res, result);
    }
    if (path.startsWith('/media/')) {
      access.media(req);
      const id = path.match(/^\/media\/([\w-]+)$/)?.[1];
      const info = id && Object.hasOwn(store.state.assets, id) && store.state.assets[id];
      if (!info || req.method !== 'GET') throw new Problem(404, 'Media file not found.');
      return delivery(res, store.media(id), info.type, req.headers.range, 'private, no-store');
    }
    if (path === '/parent' || path === '/child') {
      res.writeHead(308, { Location: path + '/' });
      return res.end();
    }
    if (dev) return vite.middlewares(req, res, () => json(res, { error: 'Page not found.' }, 404));
    const pathOnDisk = resolve(distribution, '.' + (path.endsWith('/') ? path + 'index.html' : path));
    if (!pathOnDisk.startsWith(distribution + sep)) throw new Problem(404, 'Page not found.');
    return delivery(res, pathOnDisk, types[extname(pathOnDisk)] || 'application/octet-stream');
  } catch (error) {
    if (!(error instanceof Problem)) console.error(error);
    if (!res.headersSent && !res.destroyed) json(res, { error: error instanceof Problem ? error.message : 'Something went wrong. Try again.' }, error instanceof Problem ? error.status : 500);
  }
});
if (dev) {
  const { createServer: createVite } = await import('vite');
  vite = await createVite({ root, server: { middlewareMode: true, hmr: { server }, fs: { deny: ['.env', '.env.*', '**/.doodle-data/**', '**/server/**', '**/family.json', '**/.git/**', `${dataDirectory}/**`] } }, appType: 'mpa' });
}
server.listen(port, host, () => console.log(`Doodle Buddy: http://${host}:${server.address().port}`));
