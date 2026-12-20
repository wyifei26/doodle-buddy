import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assessTurn } from '../server/assessor.mjs';
import { approveObservation, createStore, findWork, invite, save, settings } from '../server/store.mjs';
import { localAssessment, visibleWorks } from '../src/assessment.js';

const previous = { title: 'Under the Sea', layers: [], events: [{ kind: 'reply', note: 'A jellyfish met a lost fish.' }] };
const idea = { kind: 'idea', text: 'I turned the jellyfish into a lighthouse' };
const hint = { kind: 'hint', text: 'You could turn the jellyfish into a lighthouse.' };
const sticker = { kind: 'stickers', text: 'Lighthouse and beam' };
const turn = { actor: 'child', start: 'before', preview: 'after', note: 'The jellyfish used its light to help the fish find its way home.', trace: [idea, sticker] };

test('Distinguish an original idea from a prior suggestion or missing chronology', () => {
  const report = localAssessment(previous, [], turn);
  assert.equal(report.originality.score, 2);
  assert.equal(report.elaboration.score, 2);
  assert.equal(report.continuity.score, 2);
  const tool = localAssessment(previous, [], { ...turn, trace: [hint, idea, sticker] });
  assert.equal(tool.originality.score, 'unclear');
  assert.match(tool.originality.evidence, /tool/);
  assert.equal(localAssessment(previous, [], { ...turn, traceIncomplete: true }).originality.score, 'unclear');
});

test('Invitations are excluded, missing images are unclear, single strokes provide evidence', () => {
  const work = { layers: [], events: [{ kind: 'invite' }] };
  const blank = { ...turn, note: '', trace: [] };
  const ink = [{ id: 'line', type: 'ink', visible: true, strokes: [{ tool: 'pen', color: '#4a82df', points: [[10, 4]] }] }];
  const first = localAssessment(work, ink, blank);
  assert.equal(first.continuity.score, 'na');
  assert.equal(first.originality.score, 'unclear');
  assert.match(first.observation, /Ocean blue/);
  const missing = localAssessment(previous, [], { ...turn, start: null });
  for (const key of ['originality','elaboration','continuity']) assert.equal(missing[key].score, 'unclear');
});

test('A sticker synonym does not count as a new idea', () => {
  const rabbit = { id: 'rabbit', type: 'sticker', visible: true, name: 'Bunny', x: 390, y: 340, w: 205, rotation: 0 };
  const trace = [{ kind: 'options', text: 'Bunny, Star' }, { kind: 'stickers', text: 'Bunny' }];
  const direct = localAssessment(previous, [rabbit], { ...turn, note: '', trace });
  assert.equal(direct.originality.score, 0);
  assert.equal(direct.elaboration.score, 0);
  const note = 'The rabbit ran home.';
  const story = localAssessment(previous, [rabbit], { ...turn, note, trace: [...trace, { kind: 'note', text: note }] });
  assert.equal(story.originality.score, 'unclear');
  assert.equal(story.elaboration.score, 1);
});

test('Review consent, image order, approval and child filtering with a mock service', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'doodle-assess-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createStore(dir);
  const { id } = invite(store, 'mom', { key: 'inv', title: 'Under the Sea' });
  for (const name of ['before','after']) {
    writeFileSync(store.media(name), name);
    store.change(state => { state.assets[name] = { kind: 'preview', owner: 'child' }; });
  }
  const work = () => findWork(store.state, id);
  save(store, 'child', id, { key: 's1', revision: 1, layers: work().layers, note: turn.note, trace: turn.trace, start: '/media/before', preview: '/media/after' });
  const event = () => work().events.at(-1);
  const eventId = event().id;
  let payload;
  const rating = { score: 1, evidence: 'The light shows the way home.' };
  const answer = { observation: 'The jellyfish lights the way!', originality: rating, elaboration: rating, continuity: rating };
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    payload = JSON.parse(options.body);
    return Response.json({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(answer) }] }] });
  });
  settings(store, 'dad', { external: true });
  await assessTurn(store, id, eventId);
  assert.equal(payload, undefined);
  settings(store, 'mom', { assessOnline: true, external: false });
  await assessTurn(store, id, eventId);
  assert.equal(payload.store, false);
  assert.deepEqual(payload.input[0].content.filter(part => part.type === 'input_image').map(part => part.image_url), ['before','after'].map(value => 'data:image/png;base64,' + Buffer.from(value).toString('base64')));
  assert.equal(event().assessment.continuity.score, 'na');
  assert.equal(event().assessment.source, 'online');
  assert.notEqual(event().observation, answer.observation);
  const child = visibleWorks([work()], 'child')[0].events.at(-1);
  for (const key of ['trace','assessment','start']) assert.ok(!(key in child));
  assert.throws(() => approveObservation(store, 'child', id, { eventId }), { status: 403 });
  approveObservation(store, 'dad', id, { eventId });
  assert.equal(event().observation, answer.observation);
  answer.originality = { score: 5, evidence: 'Invalid' };
  await assert.rejects(assessTurn(store, id, eventId), /Invalid dimension/);
  assert.equal(event().assessment.approved, true);
});
