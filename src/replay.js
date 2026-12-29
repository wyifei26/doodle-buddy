// A turn keeps only the visible layers and the new suffix of each stroke list.
// A checkpoint begins the chain after a legacy save or a change of draft author.
// This data never includes the private assessment, hint trace or unsent notes.
function artwork(layers) {
  return layers.filter(layer => layer.visible).map(layer => {
    const { type, id, strokes, src, x, y, w, rotation, order } = layer;
    return type === 'ink' ? { type, id, strokes } : { type, id, src, x, y, w, rotation, order };
  });
}

export function recordTurn(before, after, checkpoint) {
  const start = artwork(before);
  const old = new Map(start.map(layer => [layer.id, layer]));
  const layers = artwork(after).map(layer => {
    if (layer.type !== 'ink') return layer;
    const prior = old.get(layer.id)?.strokes || [];
    let keep = 0;
    while (keep < prior.length && keep < layer.strokes.length &&
      JSON.stringify(prior[keep]) === JSON.stringify(layer.strokes[keep])) keep++;
    return { id: layer.id, type: 'ink', keep, strokes: layer.strokes.slice(keep) };
  });
  return { ...(checkpoint && { start }), layers };
}

// Returned only when a viewer explicitly opens replay.
export function replayData(work) {
  return work.events.filter(event => event.replay).map(({ id, replay }) => ({ id, ...replay }));
}

function duration(stroke) {
  // Use path length, not pointer event count, to keep playback speed similar
  // across a pen, mouse and touch screen. This is an animation, not wall time.
  const { points } = stroke;
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return Math.min(1700, 160 + length * 2.9);
}

const sameSticker = (a, b) => a?.type === 'sticker' && a.src === b.src &&
  a.x === b.x && a.y === b.y && a.w === b.w && a.rotation === b.rotation;

function planTurn(start, packet) {
  const prior = new Map(start.map(layer => [layer.id, layer]));
  const steps = [];
  const end = packet.layers.map(layer => {
    const before = prior.get(layer.id);
    if (layer.type === 'sticker') {
      if (!sameSticker(before, layer)) steps.push({ layer: layer.id, order: layer.order, ms: 520 });
      return layer;
    }
    const prefix = (before?.strokes || []).slice(0, layer.keep);
    layer.strokes.forEach((stroke, i) => {
      steps.push({ layer: layer.id, index: prefix.length + i, order: stroke.order, ms: duration(stroke) });
    });
    return { type: 'ink', id: layer.id, strokes: [...prefix, ...layer.strokes] };
  });
  steps.sort((a, b) => (a.order || 0) - (b.order || 0));
  const total = steps.reduce((sum, step) => sum + step.ms, 0);
  const span = Math.min(18000, Math.max(1300, total));
  const byLayer = new Map();
  let at = 300;
  for (const step of steps) {
    step.from = at;
    at += step.ms * span / total;
    step.to = at;
    if (!byLayer.has(step.layer)) byLayer.set(step.layer, []);
    byLayer.get(step.layer).push(step);
  }
  return { start, end, prior, byLayer, length: at + (steps.length ? 1250 : 2300) };
}

// Older turns have a finished PNG only. Never invent intermediate strokes.
export function buildMovie(events, packets) {
  const data = new Map(packets.map(packet => [packet.id, packet]));
  const turns = [];
  let previous, total = 0;
  for (const event of events) {
    if (event.kind === 'invite') continue;
    const packet = data.get(event.id);
    const start = packet?.start ?? previous;
    const plan = packet && start ? planTurn(start, packet) : null;
    previous = plan?.end;
    if (!plan && !event.preview) continue;
    const length = plan?.length ?? 2700;
    turns.push({ event, plan, from: total, to: total + length });
    total += length;
  }
  return { turns, total };
}

export function frameAt(turn, position) {
  const { plan } = turn;
  const time = position - turn.from;
  if (!plan) return null;
  if (time < 300) return plan.start;
  if (position >= turn.to - 1000) return plan.end;
  return plan.end.map(layer => {
    const steps = plan.byLayer.get(layer.id);
    if (!steps) return layer;
    const step = steps.find(item => time < item.to);
    if (!step) return layer;
    const p = Math.max(0, (time - step.from) / (step.to - step.from));
    if (layer.type === 'sticker') {
      const old = plan.prior.get(layer.id);
      if (old?.type !== 'sticker') return { ...layer, w: p * layer.w };
      const lerp = key => old[key] + p * (layer[key] - old[key]);
      return { ...layer, x: lerp('x'), y: lerp('y'), w: lerp('w'), rotation: lerp('rotation') };
    }
    return { ...layer, count: step.index, progress: p };
  });
}

// Reveal part of a segment too, so a long two-point touch gesture still draws.
export function partialStroke(stroke, fraction) {
  const { points } = stroke;
  if (points.length <= 1 || fraction >= 1) return stroke;
  const n = fraction * (points.length - 1);
  const index = Math.floor(n);
  const partial = points.slice(0, index + 1);
  const last = points[index + 1].map((v, axis) => points[index][axis] + (v - points[index][axis]) * (n - index));
  return { ...stroke, points: [...partial, last] };
}
