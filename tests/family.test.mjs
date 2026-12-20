import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createStore, findWork, invite, save, settings } from '../server/store.mjs';
import { components, onlineComponents } from '../server/ai.mjs';
import { blankLayers } from '../src/shared.js';

test('Rainbow wings stay attached to the whale', () => {
  assert.deepEqual(components('Pink castle and a whale with rainbow wings').map(item => item.key), ['castle', 'whale']);
  assert.deepEqual(components('A dancing scarf').map(item => item.key), ['star']);
});

test('Online sticker parsing, transparency and error handling with a mock service', async (context) => {
  const previousText = process.env.OPENAI_TEXT_MODEL;
  const previousImage = process.env.OPENAI_IMAGE_MODEL;
  process.env.OPENAI_TEXT_MODEL = 'test-text';
  process.env.OPENAI_IMAGE_MODEL = 'test-image';
  context.after(() => {
    if (previousText === undefined) delete process.env.OPENAI_TEXT_MODEL;
    else process.env.OPENAI_TEXT_MODEL = previousText;
    if (previousImage === undefined) delete process.env.OPENAI_IMAGE_MODEL;
    else process.env.OPENAI_IMAGE_MODEL = previousImage;
  });
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=';
  const calls = [];
  let fail = false;
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    const payload = JSON.parse(options.body);
    calls.push({ url, payload });
    if (fail) return new Response(null, { status: 503 });
    if (url.endsWith('/responses')) return Response.json({ output: [{ content: [{ type: 'output_text', text: '["Pink castle","Whale with rainbow wings"]' }] }] });
    return Response.json({ data: [{ b64_json: png }] });
  });
  const result = await onlineComponents('Pink castle and a whale with rainbow wings', 'a little flag', 6);
  assert.deepEqual(result.map(item => item.name), ['Pink castle', 'Whale with rainbow wings']);
  assert.equal(calls[0].payload.store, false);
  assert.equal(calls[0].payload.model, 'test-text');
  assert.equal(calls.length, 3);
  for (const { url, payload } of calls.slice(1)) {
    assert.match(url, /\/images\/generations$/);
    assert.equal(payload.model, 'test-image');
    assert.equal(payload.background, 'transparent');
    assert.equal(payload.output_format, 'png');
    assert.equal(payload.n, 1);
  }
  fail = true;
  await assert.rejects(onlineComponents('Pink castle', '', 6), { status: 502 });
});

test('Parents share a drawing and settings, saves are idempotent', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'doodle-store-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = createStore(directory);
  assert.equal(store.state.works[0].id, 'first-doodle');
  assert.throws(() => invite(store, 'child', { title: 'Not allowed', key: 'not-parent' }), { status: 403 });
  const invitation = { title: 'Magic Castle', key: 'same-invite', art: 'castle' };
  const { id } = invite(store, 'mom', invitation);
  assert.equal(invite(store, 'mom', invitation).id, id);
  assert.notEqual(invite(store, 'dad', invitation).id, id);
  const layers = blankLayers();
  const request = { key: 'child-turn', kind: 'request', note: 'Draw a dragon!', layers, revision: 1 };
  assert.deepEqual(save(store, 'child', id, request), save(store, 'child', id, request));
  assert.equal(store.state.notices.filter(item => item.workId === id && item.type === 'request').length, 2);
  assert.throws(() => save(store, 'dad', id, { ...request, kind: 'reply' }), { status: 409 });
  assert.deepEqual(save(store, 'dad', id, { ...request, key: 'dad-turn', kind: 'reply', revision: 2 }), { revision: 3 });
  settings(store, 'dad', { free: false, ai: false, guidance: 'off', limit: 0 });
  const restarted = createStore(directory);
  const work = findWork(restarted.state, id);
  assert.equal(work.revision, 3);
  assert.deepEqual(work.events.map(item => item.actor), ['mom', 'child', 'dad']);
  assert.equal(restarted.state.settings.guidance, 'off');
  assert.equal(restarted.state.settings.limit, 0);
  assert.throws(() => save(restarted, 'child', id, { revision: 3, key: 'off', layers: blankLayers() }), { status: 403 });
});

test('Only built-in labels change when a family opens an older drawing', async () => {
  const { englishDefaults } = await import('../src/legacy.js');
  const work = {
    id: 'existing', art: 'castle', title: '梦幻城堡', invitation: '画我家的猫',
    layers: [{ name: '画笔图层 2' }], events: [{ kind: 'invite', note: '画我家的猫' }, { kind: 'reply', note: '谢谢' }],
  };
  const state = { settings: { interest: '小猫' }, works: [work], notices: [{ workId: work.id, title: work.title }] };
  englishDefaults(state);
  assert.equal(work.title, 'Magic Castle');
  assert.equal(state.notices[0].title, work.title);
  assert.equal(work.layers[0].name, 'Brush layer 2');
  assert.deepEqual(work.events.map(event => event.note), ['画我家的猫', '谢谢']);
  assert.equal(state.settings.interest, '小猫');
  assert.deepEqual(englishDefaults(structuredClone(state)), state);
});

test('Autosave keeps one version, independent cheers, private trace and a single reviewed turn', async context => {
  const { autosave, cheer } = await import('../src/family.js');
  const { visibleWorks } = await import('../src/assessment.js');
  const directory = mkdtempSync(join(tmpdir(), 'doodle-drafts-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = createStore(directory);
  const { id } = invite(store, 'mom', { key: 'group', art: 'castle', group: 'together' });
  const work = () => findWork(store.state, id);
  const layers = structuredClone(work().layers);
  layers[0].strokes.push({ color: '#123456', points: [[2, 3]] });
  const request = { key: 'draft1', revision: 1, layers, actions: [{ kind: 'pen', ms: 260, color: '#123456' }], trace: [{ kind: 'idea', text: 'a dragon' }] };
  const result = autosave(store, 'child', id, request);
  assert.deepEqual(autosave(store, 'child', id, request), result);
  assert.throws(() => autosave(store, 'dad', id, { ...request, key: 'other' }), { status: 409 });
  const reaction = { key: 'love', reaction: 'heart' };
  assert.throws(() => cheer(store, 'child', id, reaction), { status: 403 });
  assert.throws(() => cheer(store, 'dad', id, { key: 'bad', reaction: 'invalid' }), { status: 400 });
  assert.deepEqual(cheer(store, 'mom', id, reaction), cheer(store, 'mom', id, reaction));
  assert.equal(work().cheers.length, 1);
  assert.equal(work().events.length, 1);
  assert.equal(work().revision, 2);
  const [child] = visibleWorks([work()], 'child');
  assert.equal(child.activity, undefined);
  assert.equal(child.draft.trace, undefined);
  assert.equal(findWork(createStore(directory).state, id).draft.layers[0].strokes.length, 1);
  save(store, 'child', id, { key: 'end', revision: 2, kind: 'save', layers, traceOffset: child.draft.traceLength, trace: [] });
  assert.equal(work().draft, undefined);
  assert.equal(work().activity.strokes, 1);
  assert.equal(work().activity.inkMs, 260);
  assert.equal(work().events.length, 2);
  assert.deepEqual(work().events.at(-1).trace, request.trace);
  assert.match(work().events.at(-1).assessment.summary, /drew/);
});

test('Solo study fixes the prompt and denies parent actions and child sharing', async context => {
  const { autosave, cheer } = await import('../src/family.js');
  const directory = mkdtempSync(join(tmpdir(), 'doodle-solo-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = createStore(directory);
  const { id } = invite(store, 'mom', { key: 'solo', group: 'solo', art: 'home', note: 'custom', voice: '/media/missing' });
  const work = findWork(store.state, id);
  assert.notEqual(work.invitation, 'custom');
  assert.equal(work.voice, null);
  const body = { key: 'reply', revision: 1, layers: work.layers, kind: 'reply', reaction: 'star' };
  for (const action of [save, autosave, cheer]) assert.throws(() => action(store, 'dad', id, body), { status: 403 });
  assert.throws(() => save(store, 'child', id, { ...body, kind: 'share' }), { status: 403 });
  assert.throws(() => save(store, 'child', id, { ...body, kind: 'request' }), { status: 403 });
});
