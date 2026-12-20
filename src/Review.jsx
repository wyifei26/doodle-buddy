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
    <div className="section-title"><div><h1>Turn review</h1><p>Compare the two drawings to see what changed this turn.</p></div>
      <button className="back-canvas" disabled={busy} onClick={() => onOpen(work.id)}><ArrowLeft size={19}/>Back to canvas</button></div>
    <Study works={works}/>
    <div className="review-layout">
      <aside className="panel turn-picker">
        <label>Choose a drawing<select value={work.id} disabled={busy} onChange={e => { onSelect(e.target.value, null); setError(''); }}>
          {works.map(item => <option key={item.id} value={item.id}>{item.title}{item.group ? (item.group === 'solo' ? ' · Solo' : ' · With parents') : ''}</option>)}</select></label>
        <div className="turn-buttons">{turns.map((item, index) => <button key={item.id} disabled={busy} aria-pressed={event === item} onClick={() => { onSelect(work.id, item.id); setError(''); }}>
          <span>{avatars[item.actor]}</span><span>Turn {index + 1} · {roles[item.actor]}<small>{new Date(item.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span><ChevronRight size={16}/>
        </button>)}</div>
        <details className="rubric"><summary>How scoring works</summary>
          {dimensions.map(([key, title, rules]) => <div key={key}><strong>{title}</strong>{rules.map((rule, score) => <small key={score}>{score} · {rule}</small>)}</div>)}
          <small>Continuity starts on the second turn. Missing or ambiguous evidence is marked unclear. This experimental rubric cannot measure a child’s ability.</small>
        </details>
      </aside>
      {!report ? <div className="panel empty-review"><BookOpen size={36}/><h2>{event ? 'No review for this earlier turn' : 'Waiting for the first turn'}</h2><p>{event ? 'Your drawing and notes are safe. Save a new turn to compare the changes.' : 'An invitation starts the activity. Make a drawing and save it to see the first review.'}</p></div> :
        <article className="panel report">
          <div className="report-heading"><h2><ScanEye size={21}/>{roles[event.actor]}’s turn</h2><span className="badge">{pending ? 'Reviewing…' : report.source === 'online' ? 'Online AI · Preview' : 'Local rules · Preview'}</span></div>
          <div className="comparison">{[[event.start,'Before'],[event.preview,'After']].map(([src, label]) => <figure key={label}>
            {src ? <img src={src} alt={label + ' canvas'}/> : <span>Image unavailable</span>}<figcaption>{label}</figcaption></figure>)}</div>
          {previous?.note && <p className="turn-note">Previous turn · {roles[previous.actor]} said “{previous.note}”</p>}
          {event.note && <p className="turn-note">This turn · {roles[event.actor]} said “{event.note}”</p>}
          <Recorded src={event.voice}/>
          <div className="family-feedback"><Sparkles size={21}/><div><strong>{work.group !== 'solo' && report.source === 'online' && !report.approved ? 'Pending parent approval' : 'Family feedback'}</strong><p>{report.observation}</p></div>
            {work.group !== 'solo' && report.source === 'online' && !report.approved && <button disabled={busy} onClick={() => submit('approve')}><Check size={17}/>Approve and share</button>}
          </div>
          <div className="dimensions">{dimensions.map(([key, title, anchors], i) => {
            const Icon = icons[i];
            const { score, evidence } = report[key];
            return <div key={key}><h2><Icon size={19}/>{title}</h2><strong>{labels[score] || score + ' / 2'}</strong>
              <p>{anchors[score] && <b>{anchors[score]}. </b>}{evidence}</p></div>;
          })}</div>
          {report.source === 'local' && <small>Local reviews compare layers, notes and activity. They cannot recognize freehand drawings. Check the images above for context.</small>}
          <details className="trace"><summary>Ideas and hints in order ({event.trace.length})</summary>
            {event.trace.length ? <ol>{event.trace.map((item, index) => <li key={index}><b>{traceLabels[item.kind]}</b> {item.text}</li>)}</ol> : <p>No ideas, hints or stickers were recorded this turn.</p>}
          </details>
          {report.failed && !pending && <small>Online review failed. The local review is still available.</small>}
          {work.group !== 'solo' && report.source === 'local' && family.cloud && family.settings.assessOnline && !pending && event.start && event.preview && <button disabled={busy} onClick={() => submit('assess')}>Send images and activity for online review</button>}
          {error && <p role="alert" className="error">{error}</p>}
        </article>}
    </div>
  </section>;
}
