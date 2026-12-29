import { useTranslation } from './display.js';
import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Check, ChevronRight, Lightbulb, Link2, PencilLine, ScanEye, Sparkles } from 'lucide-react';
import { dimensions, traceLabels } from './assessment.js';
import { api } from './api.js';
import { avatars, roles } from './shared.js';
import { Study } from './Study.jsx';
import { Recorded } from './Voice.jsx';

const icons = [Lightbulb, PencilLine, Link2];
const labels = { na: 'Not applicable', unclear: 'Unclear' };

export function Review({ family, role, initial, turn, onOpen, onRefresh, onLock, onSelect }) {
  const t = useTranslation();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const works = family.works;
  const work = works.find(item => item.id === initial) || works.find(item => item.events.some(e => e.assessment)) || works[0];
  const turns = work.events.filter(e => e.kind !== 'invite');
  const event = turns.find(e => e.id === turn) || turns.at(-1);
  const previous = turns[turns.indexOf(event) - 1];
  const report = event?.assessment;
  const pending = family.assessing?.includes(event?.id);

  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const updated = await api(role, '/api/family');
        if (!cancelled) onRefresh(updated);
      } catch (problem) { if (!cancelled) setError(problem.message); }
    }, 2500);
    return () => { cancelled = true; clearInterval(timer); };
  }, [pending, role, onRefresh, event?.id]);

  async function submit(action) {
    setBusy(true); onLock(true); setError('');
    try {
      await api(role, '/api/works/' + work.id + '/' + action, { eventId: event.id });
      onRefresh(await api(role, '/api/family'));
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); onLock(false); }
  }
  return <section className="review">
    <div className="section-title"><div><h1>{t('Turn review')}</h1><p>{t('Compare the two drawings to see what changed this turn.')}</p></div>
      <button className="back-canvas" disabled={busy} onClick={() => onOpen(work.id)}><ArrowLeft size={19}/>{t('Back to canvas')}</button></div>
    <Study works={works}/>
    <div className="review-layout">
      <aside className="panel turn-picker">
        <label>{t('Choose a drawing')}<select value={work.id} disabled={busy} onChange={e => { onSelect(e.target.value, null); setError(''); }}>
          {works.map(item => <option key={item.id} value={item.id}>{t.preset(item.title)}{item.group ? (item.group === 'solo' ? t(' · Solo') : t(' · With parents')) : ''}</option>)}</select></label>
        <div className="turn-buttons">{turns.map((item, index) => <button key={item.id} disabled={busy} aria-pressed={event === item} onClick={() => { onSelect(work.id, item.id); setError(''); }}>
          <span>{avatars[item.actor]}</span><span>{t('Turn')} {index + 1} · {t(roles[item.actor])}<small>{new Date(item.at).toLocaleString(t.locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span><ChevronRight size={16}/>
        </button>)}</div>
        <details className="rubric"><summary>{t('How scoring works')}</summary>
          {dimensions.map(([key, title, rules]) => <div key={key}><strong>{t(title)}</strong>{rules.map((rule, score) => <small key={score}>{score} · {t(rule)}</small>)}</div>)}
          <small>{t("Continuity starts on the second turn. Missing or ambiguous evidence is marked unclear. This experimental rubric cannot measure a child's ability.")}</small>
        </details>
      </aside>
      {!report ? <div className="panel empty-review"><BookOpen size={36}/><h2>{event ? t('No review for this earlier turn') : t('Waiting for the first turn')}</h2><p>{event ? t('Your drawing and notes are safe. Save a new turn to compare the changes.') : t('An invitation starts the activity. Make a drawing and save it to see the first review.')}</p></div> :
        <article className="panel report">
          <div className="report-heading"><h2><ScanEye size={21}/>{t(roles[event.actor])}{t("'s turn")}</h2><span className="badge">{pending ? t('Reviewing…') : report.source === 'online' ? t('Online AI · Preview') : t('Local rules · Preview')}</span></div>
          <div className="comparison">{[[event.start,'Before'],[event.preview,'After']].map(([src, label]) => <figure key={label}>
            {src ? <img src={src} alt={t(label) + t(' canvas')}/> : <span>{t('Image unavailable')}</span>}<figcaption>{t(label)}</figcaption></figure>)}</div>
          {previous?.note && <p className="turn-note">{t('Previous turn ·')} {t(roles[previous.actor])} {t('said “')}{previous.id === 'seed-story' ? t.preset(previous.note) : previous.note}”</p>}
          {event.note && <p className="turn-note">{t('This turn ·')} {t(roles[event.actor])} {t('said “')}{event.id === 'seed-story' ? t.preset(event.note) : event.note}”</p>}
          <Recorded src={event.voice}/>
          <div className="family-feedback"><Sparkles size={21}/><div><strong>{work.group !== 'solo' && report.source === 'online' && !report.approved ? t('Pending parent approval') : t('Family feedback')}</strong><p>{report.observation}</p></div>
            {work.group !== 'solo' && report.source === 'online' && !report.approved && <button disabled={busy} onClick={() => submit('approve')}><Check size={17}/>{t('Approve and share')}</button>}
          </div>
          <div className="dimensions">{dimensions.map(([key, title, anchors], i) => {
            const Icon = icons[i];
            const { score, evidence } = report[key];
            return <div key={key}><h2><Icon size={19}/>{t(title)}</h2><strong>{t(labels[score]) || score + ' / 2'}</strong>
              <p>{anchors[score] && <b>{t(anchors[score])}{t.zh ? '。' : '. '}</b>}{t(evidence)}</p></div>;
          })}</div>
          {report.source === 'local' && <small>{t('Local reviews compare layers, notes and activity. They cannot recognize freehand drawings. Check the images above for context.')}</small>}
          <details className="trace"><summary>{t('Ideas and hints in order (')}{event.trace.length}{t.zh ? '）' : ')'}</summary>
            {event.trace.length ? <ol>{event.trace.map((item, index) => <li key={index}><b>{t(traceLabels[item.kind])}</b> {item.text}</li>)}</ol> : <p>{t('No ideas, hints or stickers were recorded this turn.')}</p>}
          </details>
          {report.failed && !pending && <small>{t('Online review failed. The local review is still available.')}</small>}
          {work.group !== 'solo' && report.source === 'local' && family.cloud && family.settings.assessOnline && !pending && event.start && event.preview && <button disabled={busy} onClick={() => submit('assess')}>{t('Send images and activity for online review')}</button>}
          {error && <p role="alert" className="error">{t(error)}</p>}
        </article>}
    </div>
  </section>;
}
