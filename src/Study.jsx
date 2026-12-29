import { useTranslation } from './display.js';
import { useState } from 'react';
import { themes } from './shared.js';

function mean(items, measure) {
  const values = items.map(measure).filter(Number.isFinite);
  return values.length ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) : '—';
}

function summary(drawings) {
  const turns = drawings.flatMap(w => w.events.filter(e => e.actor === 'child'));
  const rating = key => {
    const scores = turns.map(e => e.assessment?.[key]?.score).filter(Number.isFinite);
    return scores.length ? mean(scores, n => n) + ' (' + scores.length + ')' : '—';
  };
  return [
    drawings.length,
    mean(drawings, w => (w.activity.inkMs || 0) / 1000),
    mean(drawings, w => w.activity.strokes),
    mean(drawings, w => w.activity.colors.length),
    mean(drawings, w => w.activity.stickers),
    mean(drawings, w => w.events.filter(e => e.actor === 'child' && (e.note || e.voice)).length),
    mean(drawings, w => w.cheers?.length ?? 0),
    rating('originality'), rating('elaboration'),
  ];
}

export function Study({ works }) {
  const t = useTranslation();
  const [art, setArt] = useState('');
  const activities = works.filter(w => w.group && (!art || w.art === art));
  const together = summary(activities.filter(w => w.group === 'together'));
  const solo = summary(activities.filter(w => w.group === 'solo'));
  return <details className="panel study">
    <summary>{t('Compare study groups')}</summary>
    <label>{t('Study theme')}<select value={art} onChange={e => setArt(e.target.value)}>
      <option value="">{t('All themes')}</option>
      {themes.map(item => <option key={item.art} value={item.art}>{t(item.title)}</option>)}
    </select></label>
    <p>{t('In New activity, choose a study group. Use the same theme, tools and drawing time for both groups.')}</p>
    <table><thead><tr><th>{t('Measure')}</th><th>{t('With parents')}</th><th>{t('Solo')}</th></tr></thead>
      <tbody>{['Activities', 'Drawing seconds', 'Artist strokes', 'Brush colors', 'Stickers added', 'Artist stories', 'Parent cheers', 'Originality', 'Elaboration'].map((label, i) =>
        <tr key={label}><th scope="row">{t(label)}</th><td>{together[i]}</td><td>{solo[i]}</td></tr>)}</tbody>
    </table>
    <small>{t("Counts are averages per assigned activity, including activities with no edits. Drafts count. Drawing seconds measure brush and eraser contact only. Undo and redo add no strokes. Cheers include voice comments. Originality and elaboration show the average out of 2 per rated child turn, with the number rated in parentheses. A dash means no data. These exploratory measures cannot establish a child's ability or a causal effect.")}</small>
  </details>;
}
