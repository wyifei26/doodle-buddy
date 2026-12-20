import { useEffect, useRef, useState } from 'react';
import { Mic, Send } from 'lucide-react';
import { api } from './api.js';
import { artUrl, newId, reactions, roles } from './shared.js';
import { Recorded, Voice } from './Voice.jsx';

function Reaction({ name }) {
  const icon = reactions[name];
  if (!icon) return <Mic/>;
  return /^[a-z]+$/.test(icon) ? <img alt={name} src={artUrl(icon)}/> : <span role="img" aria-label={name}>{icon}</span>;
}

export function PopUp({ work }) {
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
  return shown && last ? <div key={last.id} role="status" className="pop-cheer"><Reaction name={last.reaction}/>{last.reaction ? 'From' : 'Voice note from'} {roles[last.actor]}</div> : null;
}

export function CheerHistory({ work }) {
  if (!work.cheers?.length) return null;
  return <section className="cheer-log" aria-label="Encouragement">
    {[...work.cheers].reverse().map(item => <div key={item.id}>
      <Reaction name={item.reaction}/><strong>{roles[item.actor]}</strong><Recorded src={item.voice}/>
    </div>)}
  </section>;
}

export function CheerBar({ work, role, audio, setAudio, recording, onLock, locked, run, onUpdate, onToast }) {
  const attempt = useRef(null);
  function send(reaction) {
    run('Sending…', async () => {
      const blob = reaction ? null : audio;
      if (!attempt.current || attempt.current.blob !== blob || attempt.current.reaction !== reaction) {
        attempt.current = { key: newId(), blob, reaction };
      }
      const request = attempt.current;
      if (blob && !request.voice) request.voice = (await api(role, '/api/media', blob, 'audio')).url;
      await api(role, '/api/works/' + work.id + '/cheer', { key: request.key, reaction, voice: request.voice });
      const family = await api(role, '/api/family');
      onUpdate(family.works.find(item => item.id === work.id));
      if (blob) setAudio(null);
      attempt.current = null;
      onToast(blob ? 'Voice comment sent!' : 'Cheer sent!');
    });
  }
  return <fieldset disabled={locked && !recording} className="flat cheer-bar">
    <legend>Cheer on your artist</legend>
    <div className="reactions">{Object.keys(reactions).map(name =>
      <button key={name} type="button" disabled={locked} aria-label={'Send ' + name} onClick={() => send(name)}><Reaction name={name}/></button>)}</div>
    <Voice blob={audio} label="Record voice comment" onChange={setAudio} onLock={onLock} hint="Send a comment without taking a turn."/>
    {audio && <button className="primary" disabled={locked} onClick={() => send(null)}><Send size={18}/>Send voice comment</button>}
  </fieldset>;
}
