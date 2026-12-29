import { englishDefaults } from './legacy.js';
import { visibleWorks } from './assessment.js';
import { seed, allowInteraction, autosave, cheer, findWork, invite, mode, receipt, save, settings, text } from './family.js';
import { components } from './components.js';
import { localGuide, toolAllowed } from './localGuide.js';
import { artUrl, newId } from './shared.js';
import { replayData } from './replay.js';

let database;
const urls = new Map();
function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('doodle-buddy:' + import.meta.env.BASE_URL, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('family');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = null; reject(request.error); };
  });
  return database;
}

function mediaUrl(state, ref) {
  if (!ref) return null;
  if (!urls.has(ref)) urls.set(ref, URL.createObjectURL(state.assets[ref.slice(7)].blob));
  return urls.get(ref);
}

function dispatch(store, role, path, data, kind) {
  const { state } = store;
  if (path === '/api/family') {
    const works = visibleWorks(state.works, role).map(work => ({
      ...work, preview: mediaUrl(state, work.preview), voice: mediaUrl(state, work.voice),
      cheers: work.cheers?.map(item => ({ ...item, voice: mediaUrl(state, item.voice) })),
      events: work.events.map(event => ({ ...event, start: mediaUrl(state, event.start), preview: mediaUrl(state, event.preview), voice: mediaUrl(state, event.voice) })),
    }));
    return { works, settings: state.settings, notices: state.notices.filter(item => item.to === role), cloud: false };
  }
  if (path === '/api/media') {
    if (!(data instanceof Blob) || !data.size || data.size > 8 * 1024 * 1024) throw new Error('This file is empty or too large. Try again.');
    const id = newId();
    return store.change(next => {
      next.assets[id] = { kind, owner: role, blob: data };
      return { url: '/media/' + id };
    });
  }
  if (path === '/api/settings') return settings(store, role, { ...data, external: false, assessOnline: false });
  if (path === '/api/invite') return invite(store, role, data);
  if (path === '/api/read') return store.change(next => {
    for (const notice of next.notices) if (notice.to === role && notice.workId === data.workId) notice.read = true;
    return { ok: true };
  });
  const [, id, action] = path.match(/^\/api\/works\/([\w-]+)\/(draft|cheer|save|guide|generate|replay)$/) || [];
  if (action === 'replay') return replayData(findWork(state, id));
  if (id) allowInteraction(findWork(state, id), role);
  if (action === 'draft') return autosave(store, role, id, data);
  if (action === 'cheer') return cheer(store, role, id, data);
  if (action === 'save') return save(store, role, id, data);
  if (action === 'guide') {
    toolAllowed(state, role, data);
    return localGuide(state, id, data);
  }
  if (action === 'generate') return receipt(store, role, 'generate:' + id, data.key, next => {
    const work = findWork(next, id);
    mode(next, role, 'ai');
    const idea = text(data.idea, 220);
    if (!idea) throw new Error('Tell me what you want to draw first.');
    if (role === 'child' && work.used >= next.settings.limit) throw new Error('No more sticker requests for this drawing.');
    const stickers = components(idea + ' ' + text(data.detail, 160)).map(({ key, name }) => ({ name, src: artUrl(key) }));
    if (role === 'child') work.used++;
    return { stickers, used: work.used, source: 'Local stickers' };
  });
  throw new Error('This feature needs an online connection.');
}

export async function localApi(role, path, data, kind) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('family', 'readwrite');
    const records = transaction.objectStore('family');
    const request = records.get('state');
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error || new Error("Could not save your family's drawings."));
    request.onsuccess = () => {
      try {
        const state = request.result ? englishDefaults(request.result) : seed();
        let changed = !request.result;
        const store = { state, change(edit) { changed = true; return edit(state); } };
        result = dispatch(store, role, path, data, kind);
        if (changed) records.put(state, 'state');
      } catch (error) { reject(error); transaction.abort(); }
    };
  });
}
