import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { api } from './api.js';
import { Artwork } from './Artwork.jsx';
import { useTranslation } from './display.js';
import { buildMovie, frameAt } from './replay.js';
import { avatars, roles, spotCues } from './shared.js';
import { Spot } from './Spots.jsx';
import { Recorded } from './Voice.jsx';

export function canReplay(event) {
  return event.kind !== 'invite' && (event.hasReplay || event.preview);
}

export function Replay({ work, role }) {
  const t = useTranslation();
  // Freeze the playlist while it's open. A live update must not move the
  // playhead or replace a voice note that is being listened to.
  const [events] = useState(() => work.events.filter(canReplay));
  const [packets, setPackets] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let disposed = false;
    if (!events.some(event => event.hasReplay)) { setPackets([]); return; }
    api(role, '/api/works/' + work.id + '/replay').then(data => {
      if (!disposed) setPackets(data);
    }).catch(() => {
      if (!disposed) { setFailed(true); setPackets([]); }
    });
    return () => { disposed = true; };
  }, [work.id, role, events, retry]);
  const movie = useMemo(() => packets && buildMovie(events, packets), [events, packets]);
  return <>
    {failed && <div className="error row" role="alert">{t('Could not load the strokes. Showing saved pictures.')}
      <button onClick={() => { setFailed(false); setPackets(null); setRetry(retry + 1); }}>{t('Retry')}</button>
    </div>}
    {!movie ? <p role="status">{t('Loading the replay…')}</p> : movie.turns.length
      ? <Player movie={movie}/> : <p>{t('Save a turn to start a replay.')}</p>}
  </>;
}

function clock(ms) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function Player({ movie: { turns, total } }) {
  const t = useTranslation();
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [speed, setSpeed] = useState(1);
  const audio = useRef(null);
  const index = position === total ? turns.length - 1 : turns.findIndex(turn => position < turn.to);
  const turn = turns[index];
  const event = turn.event;
  const stopAudio = () => audio.current?.querySelector('audio')?.pause();
  const frame = frameAt(turn, position);
  const author = t(roles[event.actor]);
  const number = t.zh ? `第 ${index + 1} / ${turns.length} 回合` : `Turn ${index + 1} of ${turns.length}`;
  const ended = position >= total;
  const playingLabel = playing ? 'Pause' : ended ? 'Play again' : 'Play';

  useEffect(() => {
    if (!playing || ended) return;
    let last = performance.now();
    let id;
    function tick(now) {
      const delta = now - last;
      if (delta >= 32) {
        last = now;
        setPosition(old => Math.min(total, old + Math.min(delta, 160) * speed));
      }
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, ended, speed, total]);
  useEffect(() => { if (ended) setPlaying(false); }, [ended]);

  function seek(ms) {
    stopAudio();
    setPlaying(false);
    setPosition(ms);
  }
  function toggle() {
    if (!playing) stopAudio();
    if (ended) setPosition(0);
    setPlaying(!playing);
  }
  return <div className="replay">
    <div className="replay-heading" aria-live="polite">
      <strong data-actor={event.actor}><span aria-hidden="true">{avatars[event.actor]}</span> {author}</strong>
      <span>{number}</span>
      {!turn.plan && <small>{t('Saved picture')}</small>}
    </div>
    <div className="art-frame replay-frame" role="img" aria-label={author + ' · ' + number}>
      <Artwork layers={frame} preview={event.preview}/>
      {event.spot && position >= turn.to - 1100 && <Spot spot={event.spot}/>}
    </div>
    <div className="scrubber">
      <time>{clock(position)}</time>
      <input type="range" min="0" max={total} step="any" aria-label={t('Replay position')} value={position}
        aria-valuetext={number + ' · ' + clock(position)} onChange={e => seek(Number(e.target.value))}/>
      <time>{clock(total)}</time>
    </div>
    <div className="player-controls">
      <button type="button" aria-label={t('Restart replay')} title={t('Restart replay')} onClick={() => seek(0)}><RotateCcw size={19}/></button>
      <button type="button" aria-label={t('Previous turn')} title={t('Previous turn')} disabled={index === 0}
        onClick={() => seek(turns[index - 1].from)}><SkipBack size={19}/></button>
      <button type="button" className="primary" onClick={toggle} aria-label={t(playingLabel)} title={t(playingLabel)}>
        {playing ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
      </button>
      <button type="button" aria-label={t('Next turn')} title={t('Next turn')} disabled={index === turns.length - 1}
        onClick={() => seek(turns[index + 1].from)}><SkipForward size={19}/></button>
      <button type="button" aria-label={t('Playback speed') + ' ' + speed + '×'}
        onClick={() => setSpeed(speed === 1 ? 2 : speed === 2 ? .5 : 1)}>{speed}×</button>
    </div>
    <div className="replay-notes" key={event.id} onPlayCapture={() => setPlaying(false)} ref={audio}>
      {event.spot && <strong>{t(spotCues[event.spot.cue])}</strong>}
      {event.note && <p>{event.id === 'seed-story' ? t.preset(event.note) : event.note}</p>}
      <Recorded src={event.voice}/>
    </div>
    {turns.length > 1 && <div className="replay-reel" role="group" aria-label={t('Saved turns')}>
      {turns.map(({ event: entry, to }, i) => <button key={entry.id} type="button" aria-pressed={index === i}
        aria-label={t('Turn') + ' ' + (i + 1) + ' · ' + t(roles[entry.actor])}
        onClick={() => seek(i === turns.length - 1 ? total : to - 1)}>
        {entry.preview && <img src={entry.preview} alt="" loading="lazy"/>}
        <span>{i + 1} · {t(roles[entry.actor])}</span>
      </button>)}
    </div>}
  </div>;
}
