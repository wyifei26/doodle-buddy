import { cleanTrace, localAssessment } from './assessment.js';
import { artUrl, blankLayers, brushes, H, newId, protectedInk, reactions, roles, spotCues, themes, W } from './shared.js';
import { recordTurn } from './replay.js';

export class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const now = () => new Date().toISOString();
const validId = (value) => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);
export function text(value, limit = 300) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}
export function seed() {
  const stamp = now();
  return {
    settings: { free: true, ai: true, guidance: 'gentle', limit: 3, external: false, assessOnline: false, age: 6, interest: 'fairy tales and sea animals', minutes: 15 },
    notices: [], assets: {}, receipts: {},
    works: [{ id: 'first-doodle', title: 'My First Drawing', art: 'home', creator: 'mom', invitation: 'Draw a new friend for the cabin in the woods!', voice: null, used: 0, revision: 1, updated: stamp,
      layers: [{ id: 'seed-home', type: 'sticker', name: 'Forest Cabin', src: artUrl('home'), x: 400, y: 320, w: 480, rotation: 0, visible: true }, ...blankLayers('seed-ink')],
      events: [{ id: 'seed-story', actor: 'child', kind: 'save', note: 'I drew a cabin in the woods. Next time I’ll give it a little garden!', voice: null, at: stamp, preview: null }], preview: null }],
  };
}

export function findWork(state, id) {
  const work = state.works.find((item) => item.id === id);
  if (!work) throw new Problem(404, 'Drawing not found.');
  return work;
}

export function parent(role) { if (role === 'child') throw new Problem(403, 'Ask a parent to do this.'); }
export function mode(state, role, kind) {
  if (role === 'child' && !state.settings[kind]) throw new Problem(403, kind === 'ai' ? 'A parent turned off AI stickers.' : 'A parent turned off free drawing.');
}
export function receipt(store, role, action, key, edit) {
  if (!validId(key)) throw new Problem(400, 'Missing request ID. Please try again.');
  const id = `${role}:${action}:${key}`;
  if (Object.hasOwn(store.state.receipts, id)) return store.state.receipts[id];
  return store.change((state) => (state.receipts[id] = edit(state)));
}
export function assetRef(state, value, kind, role) {
  if (!value) return null;
  const id = typeof value === 'string' && value.match(/^\/media\/([\w-]+)$/)?.[1];
  const asset = id && state.assets[id];
  if (!asset || asset.kind !== kind || (role && asset.owner !== role)) throw new Problem(400, 'This file is unavailable. Please add it again.');
  return value;
}
function notify(state, work, actor, type, recipients) {
  for (const to of recipients) state.notices.unshift({ id: newId(), workId: work.id, title: work.title, actor, to, type, at: now(), read: false });
}

export function invite(store, role, body) {
  parent(role);
  return receipt(store, role, 'invite', body.key, (state) => {
    const group = ['together', 'solo'].includes(body.group) ? body.group : null;
    const theme = group && themes.find(item => item.art === body.art);
    if (group && !theme) throw new Problem(400, 'Choose a preset theme for the study.');
    const title = theme?.title || text(body.title, 38);
    if (!title) throw new Problem(400, 'Give your invitation a name.');
    const voice = group ? null : assetRef(state, body.voice, 'audio', role);
    const invitation = theme?.starter || text(body.note) || 'Draw anything you can imagine!';
    const at = now();
    const work = { id: newId(), title, creator: role, art: ['castle','whale','rocket','home'].includes(body.art) ? body.art : 'bunny', invitation, voice, used: 0, revision: 1, updated: at, layers: blankLayers(), events: [{ id: newId(), actor: role, kind: 'invite', note: invitation, voice, at, preview: null }], preview: null };
    if (group) {
      work.group = group;
      work.activity = { strokes: 0, stickers: 0, colors: [], inkMs: 0 };
    }
    state.works.unshift(work);
    notify(state, work, role, 'invite', ['child']);
    return { id: work.id };
  });
}

const localStickers = new Set(['castle','whale','dragon','rocket','home','rainbow','star','bunny','flower'].map(artUrl));
const number = (value, min, max, fallback = min) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const sequence = value => Number.isSafeInteger(value) && value > 0 && value < 1e9 ? { order: value } : {};

function spotAt(input, withCue) {
  if (input == null) return null;
  const { x, y, cue } = input;
  if (!Number.isFinite(x) || x < 0 || x > W || !Number.isFinite(y) || y < 0 || y > H ||
      (withCue && (typeof cue !== 'string' || !Object.hasOwn(spotCues, cue)))) {
    throw new Problem(400, 'Choose a spot on the drawing.');
  }
  return { x: Math.round(x), y: Math.round(y), ...(withCue && { cue }) };
}

function normalizeLayers(state, layers) {
  if (!Array.isArray(layers) || layers.length > 45) throw new Problem(400, 'Too many layers. Remove a layer to continue.');
  const ids = new Set();
  return layers.map((layer) => {
    if (!layer || !validId(layer.id) || ids.has(layer.id)) throw new Problem(400, 'Invalid layer ID.');
    ids.add(layer.id);
    const base = { id: layer.id, name: text(layer.name, 36) || 'Layers', visible: layer.visible !== false };
    if (layer.type === 'sticker') {
      const src = typeof layer.src === 'string' && localStickers.has(layer.src) ? layer.src : assetRef(state, layer.src, 'sticker');
      if (!src) throw new Problem(400, 'Sticker missing.');
      return { ...base, type: 'sticker', src, x: number(layer.x, 0, W), y: number(layer.y, 0, H), w: number(layer.w, 36, 700, 180), rotation: number(layer.rotation, -360, 360, 0), ...sequence(layer.order) };
    }
    if (layer.type !== 'ink' || !Array.isArray(layer.strokes) || layer.strokes.length > 500) throw new Problem(400, 'Invalid layer or too many strokes.');
    return { ...base, type: 'ink', owner: typeof layer.owner === 'string' && isRole(layer.owner) ? layer.owner : undefined, strokes: layer.strokes.map((stroke) => {
      if (!Array.isArray(stroke?.points) || stroke.points.length > 2000) throw new Problem(400, 'Invalid brush stroke.');
      const tool = stroke.tool === 'erase' ? 'erase' : 'pen';
      const brush = tool === 'pen' && typeof stroke.brush === 'string' && Object.hasOwn(brushes, stroke.brush) ? stroke.brush : 'pen';
      return { tool, ...(brush !== 'pen' && { brush }), ...sequence(stroke.order),
        color: typeof stroke.color === 'string' && /^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : '#8750db',
        width: number(stroke.width, 2, 60, 8), points: stroke.points.map(point => [number(point?.[0], 0, W), number(point?.[1], 0, H)]) };
    }) };
  });
}

function comparable(layers, type) { return JSON.stringify(layers.filter((layer) => layer.type === type)); }
export function allowInteraction(work, role) {
  if (work.group === 'solo' && role !== 'child') throw new Problem(403, 'Parents can only watch this solo drawing.');
}

// A cheer never changes the canvas revision, creates a review or takes a turn.
export function cheer(store, role, id, body) {
  parent(role);
  return receipt(store, role, `cheer:${id}`, body.key, state => {
    const work = findWork(state, id);
    allowInteraction(work, role);
    const voice = assetRef(state, body.voice, 'audio', role);
    const reaction = Object.hasOwn(reactions, body.reaction) && typeof body.reaction === 'string' ? body.reaction : null;
    const spot = spotAt(body.spot, false);
    const message = text(body.message, 120);
    if (!reaction && !voice && !message) throw new Problem(400, 'Choose a reaction, write a message or record a comment.');
    const item = { id: newId(), actor: role, at: now(), reaction, voice, ...(spot && { spot }), ...(message && { message }) };
    (work.cheers ??= []).push(item);
    notify(state, work, role, 'cheer', ['child']);
    return { id: item.id };
  });
}

function checkedEdit(state, work, role, body) {
  allowInteraction(work, role);
  if (body.revision !== work.revision) throw new Problem(409, 'Someone updated this drawing. Open the latest version first. Your draft is still here.');
  const layers = normalizeLayers(state, body.layers);
  const baseline = normalizeLayers(state, work.draft?.layers ?? work.layers);
  // Replacing or dropping a layer must not bypass the eraser guard.
  for (const old of baseline) {
    if (!protectedInk(old, role)) continue;
    const next = layers.find(item => item.id === old.id);
    if (next?.type !== 'ink' || (old.owner && next.visible !== old.visible) ||
        JSON.stringify(next.strokes) !== JSON.stringify(old.strokes)) {
      throw new Problem(403, 'Draw on a new brush layer.');
    }
  }
  // Derive authorship from the authenticated session, never a submitted role.
  for (const layer of layers) {
    if (layer.type !== 'ink') continue;
    const old = baseline.find(item => item.type === 'ink' && item.id === layer.id);
    const owner = layer.strokes.length && (old?.strokes.length ? old.owner : role);
    if (owner) layer.owner = owner;
    else delete layer.owner;
  }
  const ink = comparable(baseline, 'ink') !== comparable(layers, 'ink');
  const sticker = comparable(baseline, 'sticker') !== comparable(layers, 'sticker');
  const oldIds = baseline.map(({ id }) => id);
  const newIds = layers.map(({ id }) => id);
  const reorder = JSON.stringify(oldIds.filter((key) => newIds.includes(key))) !== JSON.stringify(newIds.filter((key) => oldIds.includes(key)));
  if (ink) mode(state, role, 'free');
  if (sticker) mode(state, role, 'ai');
  if (reorder && role === 'child' && !state.settings.free && !state.settings.ai) mode(state, role, 'free');
  return { layers, changed: ink || sticker || reorder };
}

// A resumed session appends to the earlier evidence without returning private
// traces to the child's browser. Repeated writes replace this session's suffix.
function combinedTrace(work, role, body, note) {
  const prefix = work.draft?.actor === role && Number.isInteger(body.traceOffset)
    ? work.draft.trace.slice(0, Math.max(0, body.traceOffset)) : [];
  return [...prefix, ...cleanTrace(body.trace, note)].slice(-100);
}

// Only the latest snapshot needs a retry key. Older writes fail the revision check.
export function autosave(store, role, id, body) {
  if (!validId(body.key)) throw new Problem(400, 'Missing draft ID.');
  const current = findWork(store.state, id);
  if (current.draft?.actor === role && current.draft.key === body.key) return { revision: current.revision, traceLength: current.draft.traceLength };
  return store.change(state => {
    const work = findWork(state, id);
    const { layers } = checkedEdit(state, work, role, body);
    // Count completed gestures, independent of batching, undo and redo.
    if (role === 'child' && work.activity && Array.isArray(body.actions)) {
      const colors = new Set(work.activity.colors);
      for (const action of body.actions) {
        if (action?.kind === 'sticker') work.activity.stickers++;
        if (action?.kind !== 'pen' && action?.kind !== 'erase') continue;
        work.activity.inkMs += Math.round(number(action.ms, 0, 60000));
        if (action.kind === 'pen' && /^#[0-9a-f]{6}$/i.test(action.color)) {
          colors.add(action.color);
          work.activity.strokes++;
        }
      }
      work.activity.colors = [...colors];
    }
    // A role change starts a new comparison from what this artist actually saw.
    const checkpoint = work.draft && (work.draft.actor !== role || work.draft.checkpoint);
    if (work.draft && work.draft.actor !== role) {
      work.layers = work.draft.layers;
      work.preview = null;
    }
    const trace = combinedTrace(work, role, body, '');
    work.draft = { actor: role, key: body.key, layers, trace, traceLength: trace.length, ...(checkpoint && { checkpoint: true }) };
    work.updated = now();
    return { revision: ++work.revision, traceLength: trace.length };
  });
}

export function save(store, role, id, body) {
  return receipt(store, role, `save:${id}`, body.key, (state) => {
    const work = findWork(state, id);
    if (work.group === 'solo' && body.kind !== 'save') throw new Problem(403, 'Sharing is off for this drawing.');
    const { layers, changed } = checkedEdit(state, work, role, body);
    const switched = work.draft && work.draft.actor !== role;
    const baseline = normalizeLayers(state, switched ? work.draft.layers : work.layers);
    const voice = assetRef(state, body.voice, 'audio', role);
    const note = text(body.note);
    const kind = ['share', 'request', 'reply'].includes(body.kind) ? body.kind : 'save';
    if (kind === 'reply') parent(role);
    if (['share', 'request'].includes(kind) && role !== 'child') throw new Problem(403, 'Only the child can send this kind of invitation.');
    if (body.spot && !['request', 'reply'].includes(kind)) throw new Problem(400, 'Only a handoff can include a drawing prompt.');
    const spot = spotAt(body.spot, true);
    if (!changed && (!work.draft || switched || JSON.stringify(layers) === JSON.stringify(baseline)) && !voice && !note && kind === 'save') {
      return { revision: work.revision, unchanged: true };
    }
    const preview = assetRef(state, body.preview, 'preview', role);
    const start = (!switched && work.preview) || assetRef(state, body.start, 'preview', role);
    const at = now();
    const event = { id: newId(), actor: role, kind, note, voice, start, preview, at, trace: combinedTrace(work, role, body, note) };
    if (spot) event.spot = spot;
    event.replay = recordTurn(baseline, layers, switched || work.draft?.checkpoint || !work.events.at(-1)?.replay);
    if (!Array.isArray(body.trace) || body.trace.length > 100) event.traceIncomplete = true;
    event.assessment = localAssessment({ ...work, layers: baseline }, layers, event);
    event.observation = event.assessment.observation;
    Object.assign(work, { layers, revision: work.revision + 1, updated: at, preview });
    delete work.draft;
    work.events.push(event);
    if (kind === 'reply') notify(state, work, role, kind, ['child']);
    if (kind === 'share' || kind === 'request') notify(state, work, role, kind, ['mom', 'dad']);
    return { revision: work.revision };
  });
}

export const isRole = (role) => Object.hasOwn(roles, role);
export function settings(store, role, body) {
  parent(role);
  return store.change((state) => {
    const current = state.settings;
    for (const key of ['free', 'ai', 'external', 'assessOnline']) if (typeof body[key] === 'boolean') current[key] = body[key];
    if (['off', 'gentle', 'more'].includes(body.guidance)) current.guidance = body.guidance;
    if (Number.isInteger(body.limit)) current.limit = number(body.limit, 0, 12);
    if (Number.isInteger(body.age)) current.age = number(body.age, 4, 8);
    if (typeof body.interest === 'string') current.interest = text(body.interest, 60);
    if (Number.isInteger(body.minutes)) current.minutes = number(body.minutes, 5, 45);
    return current;
  });
}

export function approveObservation(store, role, workId, body) {
  parent(role);
  return store.change(state => {
    allowInteraction(findWork(state, workId), role);
    const event = findWork(state, workId).events.find(item => item.id === body.eventId);
    if (event?.assessment?.source !== 'online') throw new Problem(400, 'No online feedback is waiting for approval.');
    event.observation = event.assessment.observation;
    event.assessment.approved = true;
    return { observation: event.observation };
  });
}
