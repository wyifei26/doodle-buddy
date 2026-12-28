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
  if (data.language === 'zh') {
    const question = /castle|城堡/i.test(idea) ? '城堡上的旗子可以是什么形状呢？' : '你想加上什么颜色或形状呢？';
    const suggestion = strokes
      ? `你已经画了 ${strokes} 笔啦。试着用一条弯线把两个地方连起来吧。`
      : '画一条小小的曲线吧。它会是一条小路，还是一朵云呢？';
    const answer = data.task === 'refine'
      ? question + (more ? '你想把它放在哪里？' : '')
      : suggestion + (more ? '谁会来你的画里做客呢？' : '');
    return { answer, source: 'Offline hint' };
  }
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
