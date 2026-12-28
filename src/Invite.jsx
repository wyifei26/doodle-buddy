import { useTranslation } from './display.js';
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
  const t = useTranslation();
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
  const englishTip = settings.minutes <= 10
    ? 'Sketch the ' + subject + ' and leave the rest for the next turn.'
    : detail + ' the ' + subject + ', then add ' + additions + '.' + interest;

  const [object, details] = {
    castle: ['城堡', '高塔、旗子或花园'], whale: ['鲸鱼', '水母或珊瑚礁'],
    rocket: ['火箭', '圆窗或流星'], home: ['小屋', '烟囱或花园小路'],
  }[selected] || ['主角', '一位朋友或一个玩耍的地方'];
  const suggestion = !t.zh ? englishTip : settings.minutes <= 10
    ? `先画出${object}的轮廓，剩下的留给下一棒吧。`
    : `${settings.age <= 5 ? '用圆圈和线条画出' : '画出'}${object}，再加上${details}。`
      + (settings.interest ? `也可以从${settings.interest === 'fairy tales and sea animals' ? t(settings.interest) : settings.interest}中找找灵感。` : '');
  const displayTitle = group || title === theme?.title ? t(theme.title) : title;
  const displayNote = group || note === theme?.starter ? t(theme.starter) : note;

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
    <h1>{t('Start a drawing relay')}</h1>
    <div className="invitation-layout">
      <section className="theme-picker">
        <div className="theme-heading">
          <h2><Palette/>{t('Choose a theme')}</h2>
          <button type="button" aria-pressed={selected === 'custom'} disabled={Boolean(group || busy || recording)} onClick={() => select()}>
            <Pencil size={18}/>{t('Custom theme')}
          </button>
        </div>
        <div className="story-grid-picker">{themes.map(item => (
          <button type="button" className="story-choice" disabled={busy || recording} key={item.art}
            aria-pressed={selected === item.art} onClick={() => select(item)}>
            <span className={`theme-picture ${item.art}`}>
              <img src={artUrl(item.art)} alt=""/>
            </span>
            <span className="choice-body">
              <strong>{t(item.title)}</strong><small>{t(item.detail)}</small>
              <span className="choice-mark">{selected === item.art && <Check strokeWidth={3}/>}</span>
            </span>
          </button>
        ))}</div>
      </section>
      <form className="panel letter" onSubmit={publish}>
        <h2><LetterIcon/>{t('Your invitation')}</h2>
        <fieldset disabled={busy} className="flat">
          <label>{t('Parent interaction')}
            <select value={group} disabled={recording} onChange={e => {
              const next = e.target.value;
              setGroup(next);
              if (next && !theme) select(themes[0]);
              onDirty(true);
            }}>
              <option value="">{t('Family relay')}</option>
              <option value="together">{t('Study · With parents')}</option>
              <option value="solo">{t('Study · Solo (control)')}</option>
            </select>
          </label>
          {group && <small>{t('Both groups start with the same theme prompt.')} {group === 'solo' ? t('Parents can watch only.') : t('Parents can draw, send cheers and reply.')} {t('Compare results in Turn review.')}</small>}
          <label>{t('Activity name')}
            <input ref={nameInput} maxLength="38" required readOnly={!!group} value={displayTitle} placeholder={t('Name your drawing relay')} onChange={event => { setTitle(event.target.value); onDirty(true); }}/>
          </label>
          <label className="message-field">{t('Message')}
            <textarea rows="3" maxLength="300" readOnly={!!group} value={displayNote} placeholder={t('What shall we draw today?')} onChange={event => { setNote(event.target.value); onDirty(true); }}/>
            <span aria-hidden="true">{displayNote.length} / 300</span>
          </label>
          {!group && <Voice blob={voice} onChange={value => { setVoice(value); onDirty(true); }} onLock={active => { setRecording(active); onLock(active); }}
            hint={t('Add a voice note for your family.')}/>}
          <div className="letter-tip">
            <h3><Lightbulb/>{t('Drawing tip')}</h3>
            <p>{suggestion}</p>
          </div>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button type="submit" className="primary" disabled={recording || (!group && !title.trim())}><Send/>{busy ? t('Sending…') : t('Send invitation')}</button>
        </fieldset>
      </form>
    </div>
  </section>;
}
