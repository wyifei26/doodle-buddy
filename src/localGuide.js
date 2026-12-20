import { mode, Problem, findWork, text } from './family.js';

export function toolAllowed(state, role, data) {
  if (data.task === 'refine') mode(state, role, 'ai');
  else if (data.canvasMode === 'ai') mode(state, role, 'ai');
  else mode(state, role, 'free');
  if (state.settings.guidance === 'off') throw new Problem(403, 'A parent turned off AI hints.');
}

export function localGuide(state, workId, data) {
  const work = findWork(state, workId);
  const layerNames = Array.isArray(data.stickers) ? data.stickers.slice(0, 8).map(item => text(item, 36)).filter(Boolean) : [];
  const strokes = Number.isFinite(data.strokes) ? Math.max(0, Math.min(data.strokes, 1000)) : 0;
  const idea = text(data.idea, 220);
  if (data.task === 'refine' && !idea) throw new Problem(400, 'Tell me what you want to draw first.');
  const more = state.settings.guidance === 'more';
  const subject = layerNames.length ? layerNames.join(', ') : work.title;
  const question = /castle|城堡/i.test(idea)
    ? 'What shape could the flag on your castle be?'
    : 'What color or shape would you like to add?';
  const suggestion = strokes
    ? `You made ${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}. Try a curvy line to join two places.`
    : 'Draw a little curve. Could it be a path or a cloud?';
  const answer = data.task === 'refine'
    ? `${question}${more ? ' Where would you put it?' : ''}`
    : `${subject} · ${suggestion}${more ? ' Who might visit your picture?' : ''}`;
  return { answer, source: 'Offline hint' };
}
