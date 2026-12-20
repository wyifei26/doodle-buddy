import { useRef, useState } from 'react';
import { Check, Lightbulb, Palette, Pencil, Send } from 'lucide-react';
import { api } from './api.js';
import { artUrl, newId, themes } from './shared.js';
import { Voice } from './Voice.jsx';

const prompts = {
  castle: ['castle', 'a tower, a flag or a garden'],
  whale: ['whale', 'a jellyfish or a coral reef'],
  rocket: ['rocket', 'a round window or a shooting star'],
  home: ['cabin', 'a chimney or a garden path'],
};

function LetterIcon() {
  return <svg viewBox="0 0 32 26" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="1.5" y="2" width="29" height="22" rx="4"/>
    <path d="M2.5 5 12 12M29.5 5 20 12M16 17c-2-2-5.3-4-5.3-6.3a3 3 0 0 1 5.3-1.6 3 3 0 0 1 5.3 1.6C21.3 13 18 15 16 17Z"/>
  </svg>;
}

export function Invite({ role, settings, onLock, onDirty, onPublish }) {
  const [group, setGroup] = useState('');
  const [selected, setSelected] = useState(themes[0].art);
  const [title, setTitle] = useState(themes[0].title);
  const [note, setNote] = useState(themes[0].starter);
  const [voice, setVoice] = useState(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef(null);
  const pending = useRef(false);
  const theme = themes.find(item => item.art === selected);
  const nameInput = useRef(null);
  const [subject, additions] = prompts[theme?.art] || ['main character', 'a friend or a place to play'];
  const detail = settings.age <= 5 ? 'Use circles and lines to draw' : 'Sketch';
  const interest = settings.interest ? ' Take inspiration from ' + settings.interest + '.' : '';
  const suggestion = settings.minutes <= 10
    ? 'Sketch the ' + subject + ' and leave the rest for the next turn.'
    : detail + ' the ' + subject + ', then add ' + additions + '.' + interest;

  function select(item) {
    setSelected(item?.art ?? 'custom'); setTitle(item?.title ?? ''); setNote(item?.starter ?? ''); setError(''); onDirty(true);
    if (!item) nameInput.current?.focus();
  }
  async function publish(event) {
    event.preventDefault();
    if (pending.current || recording || (!group && !title.trim())) return;
    pending.current = true; setBusy(true); onLock(true); setError('');
    const signature = JSON.stringify([title, note, selected, group]);
    if (attempt.current?.signature !== signature || attempt.current?.blob !== voice) attempt.current = { signature, blob: voice, key: newId() };
    try {
      const request = attempt.current;
      if (!group && voice && !request.voice) request.voice = (await api(role, '/api/media', voice, 'audio')).url;
      const result = await api(role, '/api/invite', { key: request.key, group, title, note, art: selected, voice: request.voice });
      await onPublish(result.id);
    } catch (problem) { setError(problem.message); }
    finally { pending.current = false; setBusy(false); onLock(false); }
  }
  return <section className="launch">
    <h1>Start a drawing relay</h1>
    <div className="invitation-layout">
      <section className="theme-picker">
        <div className="theme-heading">
          <h2><Palette/>Choose a theme</h2>
          <button type="button" aria-pressed={selected === 'custom'} disabled={Boolean(group || busy || recording)} onClick={() => select()}>
            <Pencil size={18}/>Custom theme
          </button>
        </div>
        <div className="story-grid-picker">{themes.map(item => (
          <button type="button" className="story-choice" disabled={busy || recording} key={item.art}
            aria-pressed={selected === item.art} onClick={() => select(item)}>
            <span className={`theme-picture ${item.art}`}>
              <img src={artUrl(item.art)} alt=""/>
            </span>
            <span className="choice-body">
              <strong>{item.title}</strong><small>{item.detail}</small>
              <span className="choice-mark">{selected === item.art && <Check strokeWidth={3}/>}</span>
            </span>
          </button>
        ))}</div>
      </section>
      <form className="panel letter" onSubmit={publish}>
        <h2><LetterIcon/>Your invitation</h2>
        <fieldset disabled={busy} className="flat">
          <label>Parent interaction
            <select value={group} disabled={recording} onChange={e => {
              const next = e.target.value;
              setGroup(next);
              if (next && !theme) select(themes[0]);
              onDirty(true);
            }}>
              <option value="">Family relay</option>
              <option value="together">Study · With parents</option>
              <option value="solo">Study · Solo (control)</option>
            </select>
          </label>
          {group && <small>Both groups start with the same theme prompt. {group === 'solo' ? 'Parents can watch only.' : 'Parents can draw, send cheers and reply.'} Compare results in Turn review.</small>}
          <label>Activity name
            <input ref={nameInput} maxLength="38" required readOnly={!!group} value={group ? theme.title : title} placeholder="Name your drawing relay" onChange={event => { setTitle(event.target.value); onDirty(true); }}/>
          </label>
          <label className="message-field">Message
            <textarea rows="3" maxLength="300" readOnly={!!group} value={group ? theme.starter : note} placeholder="What shall we draw today?" onChange={event => { setNote(event.target.value); onDirty(true); }}/>
            <span aria-hidden="true">{group ? theme.starter.length : note.length} / 300</span>
          </label>
          {!group && <Voice blob={voice} onChange={value => { setVoice(value); onDirty(true); }} onLock={active => { setRecording(active); onLock(active); }}
            hint="Add a voice note for your family."/>}
          <div className="letter-tip">
            <h3><Lightbulb/>Drawing tip</h3>
            <p>{suggestion}</p>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="primary" disabled={recording || (!group && !title.trim())}><Send/>{busy ? 'Sending…' : 'Send invitation'}</button>
        </fieldset>
      </form>
    </div>
  </section>;
}
