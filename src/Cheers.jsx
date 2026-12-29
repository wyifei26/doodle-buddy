import { useTranslation } from './display.js';
import { useEffect, useRef, useState } from 'react';
import { MapPin, MessageCircle, Mic, Send } from 'lucide-react';
import { api } from './api.js';
import { artUrl, newId, reactions, roles } from './shared.js';
import { Recorded, Voice } from './Voice.jsx';
import { SavedSpot, Spot, SpotPicker, suggestedSpot } from './Spots.jsx';

function Reaction({ name }) {
  const t = useTranslation();
  const icon = reactions[name];
  if (!icon) return <Mic/>;
  return /^[a-z]+$/.test(icon) ? <img alt={t(name)} src={artUrl(icon)}/> : <span role="img" aria-label={t(name)}>{icon}</span>;
}

export function PopUp({ work }) {
  const t = useTranslation();
  const last = work.cheers?.at(-1);
  const key = 'seen-cheer:' + work.id;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!last) return;
    try {
      if (sessionStorage.getItem(key) === last.id) return;
      sessionStorage.setItem(key, last.id);
    } catch {}
    setShown(true);
    const timer = setTimeout(() => setShown(false), 4800);
    return () => clearTimeout(timer);
  }, [last?.id, key]);
  // A new handoff takes precedence. Earlier cheers remain in Our story.
  if (!shown || !last || work.events.at(-1)?.at > last.at) return null;
  const content = <>
    {last.message ? <MessageCircle size={20}/> : <Reaction name={last.reaction}/>}
    <span>{last.message || (last.reaction ? t('From') : t('Voice note from'))} {last.message && '· '}{t(roles[last.actor])}</span>
  </>;
  return last.spot
    ? <Spot spot={last.spot}><span role="status" className="pinned-cheer">{content}</span></Spot>
    : <div key={last.id} role="status" className="pop-cheer">{content}</div>;
}

export function CheerHistory({ work, layers }) {
  const t = useTranslation();
  if (!work.cheers?.length) return null;
  return <section className="cheer-log" aria-label={t('Encouragement')}>
    {[...work.cheers].reverse().map(item => <div key={item.id}>
      {item.message ? <MessageCircle size={18}/> : <Reaction name={item.reaction}/>}
      <strong>{t(roles[item.actor])}</strong>{item.message && <p>{item.message}</p>}
      <Recorded src={item.voice}/>
      {item.spot && <SavedSpot spot={item.spot} layers={layers}/>}
    </div>)}
  </section>;
}

export function CheerBar({ work, role, layers, audio, setAudio, recording, onLock, locked, run, onUpdate, onToast, message, setMessage }) {
  const t = useTranslation();
  const attempt = useRef(null);
  const [spot, setSpot] = useState(null);
  const [sent, setSent] = useState(false);
  function send(reaction, written = '') {
    setSent(false);
    run('Sending…', async () => {
      const blob = reaction || written ? null : audio;
      const signature = JSON.stringify([reaction, written, spot]);
      if (!attempt.current || attempt.current.blob !== blob || attempt.current.signature !== signature) {
        attempt.current = { key: newId(), blob, signature };
      }
      const request = attempt.current;
      if (blob && !request.voice) request.voice = (await api(role, '/api/media', blob, 'audio')).url;
      await api(role, '/api/works/' + work.id + '/cheer', { key: request.key, reaction, voice: request.voice, spot, message: written });
      const family = await api(role, '/api/family');
      onUpdate(family.works.find(item => item.id === work.id));
      if (blob) setAudio(null);
      if (written) setMessage('');
      setSent(true);
      attempt.current = null;
      onToast(blob ? t('Voice comment sent!') : t('Cheer sent!'));
    });
  }
  return <fieldset disabled={locked && !recording} className="flat cheer-bar">
    <legend>{t('Cheer on your artist')}</legend>
    <button className="pin-toggle" type="button" disabled={locked} aria-pressed={Boolean(spot)}
      onClick={() => { setSpot(spot ? null : suggestedSpot(layers)); setSent(false); }}>
      <MapPin size={19}/>{t('Pin to the drawing')}
    </button>
    {spot && <SpotPicker spot={spot} layers={layers} disabled={locked} onChange={value => { setSpot(value); setSent(false); }}/>}
    <div className="reactions">{Object.keys(reactions).map(name =>
      <button key={name} type="button" disabled={locked} aria-label={t('Send') + ' ' + t(name)} onClick={() => send(name)}><Reaction name={name}/></button>)}</div>
    <div className="written-cheer">
      <input type="text" maxLength="120" value={message} aria-label={t('Written cheer')} disabled={locked}
        placeholder={t('I love this detail!')} onChange={event => { setMessage(event.target.value); setSent(false); }}/>
      <button type="button" className="primary" aria-label={t('Send encouragement')} disabled={locked || !message.trim()}
        onClick={() => send(null, message.trim())}><Send size={18}/></button>
    </div>
    <Voice blob={audio} label={t('Record voice comment')} onChange={setAudio} onLock={onLock} hint={t('Send a comment without taking a turn.')}/>
    {audio && <button className="primary" disabled={locked} onClick={() => send(null)}><Send size={18}/>{t('Send voice comment')}</button>}
    {sent && <small className="cheer-sent" role="status">{t('Cheer sent!')}</small>}
  </fieldset>;
}
