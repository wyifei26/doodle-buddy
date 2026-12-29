import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleWorks } from '../src/assessment.js';
import { autosave, cheer, findWork, invite, save, seed } from '../src/family.js';
import { buildMovie, frameAt, partialStroke, recordTurn, replayData } from '../src/replay.js';
import { artUrl, blankLayers, brushes, protectedInk } from '../src/shared.js';

function family(group) {
  const store = {
    state: seed(),
    change(edit) {
      const next = structuredClone(this.state);
      const result = edit(next);
      this.state = next;
      return result;
    },
  };
  const { id } = invite(store, 'mom', { key: 'new', art: 'home', title: 'Our cabin', group });
  const work = () => findWork(store.state, id);
  const write = (fn, actor, key, layers, extra) =>
    fn(store, actor, id, { key, layers, revision: work().revision, trace: [], ...extra });
  return { store, id, work, write };
}

const stroke = (brush, order) => ({ brush, order, tool: 'pen', points: [[40, 60], [140, 220]], width: 19, color: '#ff9855' });
const ink = (id, ...strokes) => ({ ...blankLayers(id)[0], strokes });

test('Materials round-trip through autosave. Old pens and erasers keep the original format', () => {
  const { work, write } = family();
  const all = Object.keys(brushes);
  const layer = ink('page', ...all.map((name, i) => stroke(name, i + 1)),
    stroke('unknown', -7), { ...stroke('pencil', 17), tool: 'erase' });
  layer.owner = 'dad';
  write(autosave, 'child', 'a', [layer]);
  assert.deepEqual(replayData(work()), []);
  const saved = work().draft.layers[0];
  assert.equal(saved.owner, 'child');
  assert.deepEqual(saved.strokes.slice(0, all.length).map(s => s.brush || 'pen'), all);
  assert.equal(saved.strokes.at(-2).order, undefined);
  assert.equal(saved.strokes.at(-2).brush, undefined);
  assert.equal(saved.strokes.at(-1).brush, undefined);
  assert.equal(saved.strokes.at(-1).tool, 'erase');
  write(save, 'child', 'b', [layer], { kind: 'save' });
  const again = write(save, 'child', 'c', [layer], { kind: 'save' });
  assert.equal(again.unchanged, true);
  assert.equal(replayData(work()).length, 1);
});

test('Handoffs protect ink from edits, hiding, deletion and reassignment. Undo releases an empty layer', () => {
  const { work, write } = family();
  const page = ink('page', stroke('crayon', 1));
  write(autosave, 'child', 'one', [page]);
  for (const replacement of [[], [ink('page')], [{ ...page, visible: false }], [ink('page', stroke('marker', 1))]]) {
    assert.throws(() => write(autosave, 'dad', 'try', replacement), { status: 403 });
  }
  write(autosave, 'child', 'undo', [ink('page')]);
  assert.equal(work().draft.layers[0].owner, undefined);
  write(autosave, 'dad', 'dad', [page]);
  write(save, 'dad', 'dad-save', [page], { kind: 'reply' });
  write(save, 'child', 'answer', [{ ...page, owner: 'child' }, ink('new', stroke('stars', 2))], { kind: 'request' });
  assert.deepEqual(work().layers.map(l => l.owner), ['dad', 'child']);
  assert.equal(protectedInk(work().layers[0], 'child'), true);
  assert.equal(protectedInk(work().layers[1], 'child'), false);
  assert.equal(protectedInk(page, 'child'), true); // Legacy mixed ink.
});

test('A prompt keeps its exact spot. Pinned cheers are separate from saved turns and respect solo mode', () => {
  const { store, id, work, write } = family('together');
  const spot = { x: 800, y: 0, cue: 'guess' };
  const layers = work().layers;
  for (const invalid of [{ ...spot, x: -1 }, { ...spot, y: 601 }, { ...spot, y: null },
    { ...spot, x: '800' }, { ...spot, cue: '__proto__' }, { ...spot, cue: 'other' }]) {
    assert.throws(() => write(save, 'child', 'no', layers, { spot: invalid, kind: 'request' }), { status: 400 });
  }
  assert.throws(() => write(save, 'child', 'no', layers, { spot, kind: 'share' }), { status: 400 });
  assert.throws(() => write(save, 'child', 'no', layers, { spot, kind: 'reply' }), { status: 403 });
  write(save, 'child', 'go', layers, { spot, kind: 'request', note: 'A shooting star?' });
  assert.deepEqual(work().events.at(-1).spot, spot);
  const revision = work().revision;
  const comment = { key: 'cheer', message: '  ' + 'a'.repeat(121), spot: { ...spot, x: 432.7 } };
  assert.throws(() => cheer(store, 'child', id, comment), { status: 403 });
  assert.throws(() => cheer(store, 'mom', id, { ...comment, spot: { x: NaN, y: 5 } }), { status: 400 });
  assert.deepEqual(cheer(store, 'mom', id, comment), cheer(store, 'mom', id, comment));
  assert.equal(work().cheers.length, 1);
  assert.equal(work().cheers[0].message, 'a'.repeat(120));
  assert.deepEqual(work().cheers[0].spot, { x: 433, y: 0 });
  assert.equal(work().revision, revision);
  assert.equal(work().events.length, 2);
  const solo = family('solo');
  assert.throws(() => cheer(solo.store, 'mom', solo.id, comment), { status: 403 });
  assert.throws(() => solo.write(save, 'child', 's', layers, { spot, kind: 'request' }), { status: 403 });
});

test('Replay is opt-in data. Saved strokes are appended once and drafts do not add turns', () => {
  const { work, write } = family();
  const first = ink('sky', stroke('rainbow', 1));
  const second = ink('sky', ...first.strokes, stroke('wash', 2));
  const hidden = { ...ink('hidden', stroke('marker', 3)), visible: false };
  write(save, 'child', 'first', [first], { trace: [{ kind: 'idea', text: 'private idea' }] });
  write(autosave, 'child', 'draft', [second, hidden]);
  assert.equal(replayData(work()).length, 1);
  write(save, 'child', 'second', [second, hidden]);
  const packets = replayData(work());
  assert.equal(packets[0].start.length, 1);
  assert.equal(packets[1].start, undefined);
  assert.equal(packets[1].layers.length, 1);
  assert.equal(packets[1].layers[0].keep, 1);
  assert.deepEqual(packets[1].layers[0].strokes, [stroke('wash', 2)]);
  assert.doesNotMatch(JSON.stringify(packets), /hidden|assessment|trace|private idea|note|activity/);
  for (const role of ['child', 'mom']) {
    const [view] = visibleWorks([work()], role);
    const event = view.events[1];
    assert.equal(event.hasReplay, true);
    assert.equal(event.replay, undefined);
    assert.equal(Boolean(event.assessment), role === 'mom');
    const movie = buildMovie(view.events, packets);
    assert.equal(movie.turns.length, 2);
    assert.deepEqual(frameAt(movie.turns[1], movie.total)[0].strokes, second.strokes);
  }
});

test('A draft changing hands starts a fresh baseline even after multiple autosaves', () => {
  const { work, write } = family();
  const first = ink('sky', stroke('rainbow', 1));
  const second = ink('sky', ...first.strokes, stroke('pencil', 2));
  write(save, 'child', 'first', [first]);
  write(autosave, 'child', 'draft', [second]);
  write(autosave, 'mom', 'other', [second, ink('mom', stroke('stars', 3))]);
  const last = [second, ink('mom', stroke('stars', 3), stroke('bubbles', 4))];
  write(autosave, 'mom', 'more', last);
  write(save, 'mom', 'save', last);
  const movie = buildMovie(work().events, replayData(work()));
  assert.equal(movie.turns.length, 2);
  assert.deepEqual(movie.turns[1].plan.start[0].strokes, second.strokes);
  assert.deepEqual(frameAt(movie.turns[1], movie.total).map(l => l.strokes), last.map(l => l.strokes));
});

test('Replay follows cross-layer order, includes erasing and sticker moves, and falls back to old pictures', () => {
  const home = { type: 'sticker', id: 'cabin', visible: true, src: artUrl('home'), x: 90, y: 200, w: 150, rotation: 0 };
  const start = [home, ink('lines', stroke('pen', 1), stroke('wash', 2))];
  const end = [{ ...home, order: 4, x: 450, rotation: 45 },
    ink('lines', stroke('pen', 1), { ...stroke('pen', 5), tool: 'erase' }),
    ink('lights', stroke('glow', 3))];
  const packet = { id: 'new', ...recordTurn(start, end, true) };
  assert.equal(packet.layers[1].keep, 1);
  const events = [{ kind: 'invite' }, { id: 'empty' }, { id: 'old', preview: '/media/old' }, { id: 'new', preview: '/media/last' }];
  const { turns, total } = buildMovie(events, [packet]);
  assert.equal(turns.length, 2);
  assert.equal(frameAt(turns[0], 300), null);
  const { plan, from } = turns[1];
  const step = id => plan.byLayer.get(id)[0];
  assert.ok(step('lights').from < step('cabin').from && step('cabin').from < step('lines').from);
  const mid = frameAt(turns[1], from + (step('cabin').from + step('cabin').to) / 2);
  assert.ok(Math.abs(mid[0].x - 270) < 0.001);
  assert.equal(mid[1].count, 1);
  assert.equal(frameAt(turns[1], total)[1].strokes.at(-1).tool, 'erase');
  assert.deepEqual(partialStroke(stroke('pen', 1), .5).points, [[40, 60], [90, 140]]);
  assert.equal(buildMovie(events, []).turns.length, 2);
});
