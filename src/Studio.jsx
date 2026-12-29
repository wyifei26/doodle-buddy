import { useTranslation } from './display.js';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Heart, Settings, History, BookOpen, Check, Brush, Redo2, Star, Lightbulb, Mic, ScanEye, WandSparkles, ArrowDown, ArrowUp, Eraser, Eye, EyeOff, Layers, Pencil, Plus, Save, Send, Sparkles, Trash2, Undo2, MapPin, CirclePlay, X } from 'lucide-react';
import { BrushPicker } from './BrushPicker.jsx';
import { Replay, canReplay } from './Replay.jsx';
import { SavedSpot, Spot, SpotPicker, SpotPrompts, suggestedSpot } from './Spots.jsx';
import { CheerBar, CheerHistory, PopUp } from './Cheers.jsx';
import { canvasLayers, useDraft } from './useDraft.js';
import { api } from './api.js';
import { makePreview } from './canvas.js';
import { Drawing } from './Drawing.jsx';
import { artUrl, avatars, blankLayers, colors, newId, protectedInk, roles, spotCues } from './shared.js';
import { Recorded, Speak, Voice } from './Voice.jsx';

const eventNames = { invite: 'Sent an invitation', save: 'Saved a drawing', share: 'Shared a drawing', request: 'Invited a parent to draw', reply: 'Passed it back' };

const quick = [['bunny','Bunny'], ['star','Star'], ['whale','Whale with rainbow wings'], ['castle','Pink castle'], ['rocket','Rocket'], ['flower','Flower'], ['dragon','Dragon'], ['rainbow','Rainbow'], ['home','Forest Cabin']];
const options = quick.map(item => item[1]).join(', ');

export function Timeline({ work, child, onReview, locked }) {
  const t = useTranslation();
  return <section className="panel timeline"><ol>{work.events.map(event => <li key={event.id}>
    <strong>{t(roles[event.actor])} · {t(eventNames[event.kind])}</strong>
    <time dateTime={event.at}>{new Date(event.at).toLocaleString(t.locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
    {event.note && <p>{event.kind === 'invite' || event.id === 'seed-story' ? t.preset(event.note) : event.note}</p>}
    <Recorded src={event.voice}/>
    {event.spot && event.preview && <SavedSpot spot={event.spot} preview={event.preview}/>}
    {event.observation && <div className="observation"><Sparkles size={17}/><p>{event.observation}</p><Speak compact text={event.observation}/></div>}
    {!child && event.assessment && <button className="see-review" disabled={locked} onClick={() => onReview(event.id)}><ScanEye size={16}/>{t('Review this turn')}</button>}
    {event.preview && <details><summary>{t('See this drawing')}</summary><img src={event.preview} alt={`${t(roles[event.actor])}${t("'s drawing")}`} loading="lazy"/></details>}
  </li>)}</ol></section>;
}

function controls(work, role, settings) {
  return { free: role !== 'child' || settings.free, ai: role !== 'child' || settings.ai, remaining: Math.max(settings.limit - work.used, 0) };
}

function preferredLayer(layers, mode, role) {
  if (mode === 'ai') return layers.find(item => item.visible && item.type === 'sticker');
  const ink = layers.filter(item => item.visible && item.type === 'ink');
  return ink.findLast(item => !protectedInk(item, role)) || ink.at(-1);
}

export function Studio({ beforeLeave, parentTools, onReview, work, role, settings, cloud, onLock, onDirty, onUpdate, onToast }) {
  const t = useTranslation();
  const child = role === 'child';
  const [panel, setPanel] = useState(null);
  const solo = work.group === 'solo';
  const watching = solo && !child;
  const trace = useRef([]);
  const traceOffset = useRef(work.draft?.actor === role ? work.draft.traceLength : 0);
  // Keep the relative order of ideas typed before a hint, without saving abandoned drafts.
  const draft = useRef(null);
  function stageIdea(value, extra) {
    draft.current = { kind: 'idea', text: [value, extra].filter(Boolean).join(', '), index: trace.current.length };
  }
  function submitIdea() {
    const item = draft.current;
    if (!item) return;
    if (item.text.trim()) trace.current.splice(item.index, 0, { kind: item.kind, text: item.text });
    draft.current = null;
  }
  function log(kind, text) {
    if (!text.trim()) return;
    const last = trace.current.at(-1);
    if (last?.kind !== kind || last.text !== text) trace.current.push({ kind, text });
  }
  const permissions = controls(work, role, settings);
  const [tab, setTab] = useState(permissions.ai && !permissions.free ? 'ai' : 'free');
  const [layers, setLayers] = useState(() => canvasLayers(work));
  const [selected, setSelected] = useState(() => preferredLayer(canvasLayers(work), tab, role)?.id);
  const [style, setStyle] = useState({ tool: 'pen', brush: 'pen', color: '#8750db', width: 8 });
  const [spot, setSpot] = useState(null);
  const [encouragement, setEncouragement] = useState('');
  const order = useRef(0);
  const [note, setNote] = useState('');
  const [voice, setVoice] = useState(null);
  const [comment, setComment] = useState(null);
  const [redo, setRedo] = useState([]);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState('');
  const [recording, setRecording] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [idea, setIdea] = useState('');
  const [detail, setDetail] = useState('');
  const [ideaVoice, setIdeaVoice] = useState(null);
  const [hint, setHint] = useState(null);
  const [question, setQuestion] = useState(null);
  const [source, setSource] = useState('');
  const [fallback, setFallback] = useState(false);
  const saveAttempt = useRef(null);
  const generationAttempt = useRef(null);
  const stopping = useRef(null);
  const operation = useRef(false);
  const current = layers.find(layer => layer.id === selected);
  const protectedLayer = layer => protectedInk(layer, role);
  function nextOrder() {
    // Continue the ordering across layers when a draft is re-opened.
    for (const layer of layers) {
      const last = layer.type === 'ink' ? layer.strokes.at(-1) : layer;
      order.current = Math.max(order.current, last?.order || 0);
    }
    return ++order.current;
  }
  const activeMode = watching ? null : permissions[tab] ? tab : permissions.free ? 'free' : permissions.ai ? 'ai' : null;
  useEffect(() => {
    if (activeMode === 'ai') log('options', options);
  }, [activeMode]);
  const online = cloud && settings.external;
  const locked = Boolean(busy || recording || dragging);
  const sync = useDraft({ work, role, trace, traceOffset, locked, onUpdate, onRemote(next) {
    const latest = canvasLayers(next);
    setLayers(latest);
    setHistory([]);
    setRedo([]);
    setSelected(latest.find(item => item.id === selected && item.visible && !protectedLayer(item))?.id ??
      preferredLayer(latest, activeMode, role)?.id);
    traceOffset.current = next.draft?.actor === role ? next.draft.traceLength : 0;
    trace.current = trace.current.filter(item => item.kind === 'note');
    draft.current = null;
  } });
  useImperativeHandle(beforeLeave, () => async () => {
    try { await sync.flush(); }
    catch { return window.confirm(t('The drawing could not be saved. Leave and discard local changes?')); }
    return !(note.trim() || voice || comment || encouragement.trim()) || window.confirm(t('Leave without sending your story or recording?'));
  });
  useEffect(() => {
    onDirty(sync.state !== 'idle' || Boolean(note.trim() || voice || comment || encouragement.trim()));
  }, [sync.state, note, voice, comment, encouragement, onDirty]);
  async function downloadDraft() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await makePreview(layers));
    link.download = 'my-drawing.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function change(next, select = selected) {
    setHistory(previous => [...previous.slice(-39), { layers, selected }]);
    setLayers(next);
    setSelected(select);
    setRedo([]);
    sync.schedule(next);
  }
  function edit(id, patch) {
    change(layers.map(layer => layer.id === id
      ? { ...layer, ...patch, ...(layer.type === 'sticker' && { order: nextOrder() }) } : layer), id);
  }
  function undo(forward = false) {
    const previous = (forward ? redo : history).at(-1);
    if (!previous) return;
    const target = previous.layers.find(item => item.id === previous.selected);
    if (target && changeable(target)) setTab(target.type === 'sticker' ? 'ai' : 'free');
    const now = { layers, selected };
    setHistory(forward ? [...history, now] : history.slice(0, -1));
    setRedo(forward ? redo.slice(0, -1) : [...redo, now]);
    setLayers(previous.layers);
    setSelected(previous.selected);
    sync.schedule(previous.layers);
  }
  function setMode(mode) {
    if (current?.type !== (mode === 'ai' ? 'sticker' : 'ink') || !current.visible || protectedLayer(current)) setSelected(preferredLayer(layers, mode, role)?.id);
    setTab(mode);
    setError('');
  }
  function addInk(tool = 'pen', stroke) {
    if (layers.length >= 45) return setError('You can have up to 45 layers.');
    const [layer] = blankLayers();
    layer.name = `Brush layer ${layers.filter(item => item.type === 'ink').length + 1}`;
    if (stroke) { layer.owner = role; layer.strokes.push(stroke); }
    change([...layers, layer], layer.id);
    setStyle(old => ({ ...old, tool }));
    setTab('free');
  }
  function addStickers(stickers) {
    if (layers.length + stickers.length > 45) throw new Error(t('You can have up to 45 layers. Remove one first.'));
    log('stickers', stickers.map(item => item.name).join(', '));
    stickers.forEach(() => sync.track({ kind: 'sticker' }));
    const additions = stickers.map((sticker, index) => ({ ...sticker, id: newId(), order: nextOrder(), type: 'sticker', visible: true, x: stickers.length > 1 ? 240 + index * 200 : 390, y: index % 2 ? 228 : 340, w: stickers.length > 1 ? 250 : 205, rotation: 0 }));
    const inkStart = layers.findLastIndex(item => item.type === 'ink');
    const at = inkStart < 0 ? layers.length : inkStart;
    change([...layers.slice(0, at), ...additions, ...layers.slice(at)], additions[0].id);
    setTab('ai');
  }
  function shift(delta) {
    const next = [...layers];
    const index = layers.indexOf(current);
    if (!current || !next[index + delta]) return;
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    change(next);
  }
  function lock(which, value) { setRecording(value ? which : false); onLock(value); }
  async function run(label, action) {
    if (operation.current || recording || dragging) return;
    operation.current = true;
    setError('');
    setBusy(label);
    onLock(true);
    try { await action(); }
    catch (problem) { setError(problem.message || t("That didn't work. Please try again.")); }
    finally { operation.current = false; setBusy(''); onLock(false); }
  }

  const endpoint = action => `/api/works/${work.id}/${action}`;
  function guidance(task, local = false) {
    run('Thinking…', async () => {
      try {
        if (task === 'refine') submitIdea();
        const result = await api(role, endpoint('guide'), { task, language: t.zh ? 'zh' : 'en', canvasMode: activeMode, idea: task === 'refine' ? idea : '', local, stickers: layers.filter(layer => layer.visible && layer.type === 'sticker').map(layer => layer.name), strokes: layers.filter(layer => layer.visible && layer.type === 'ink').reduce((count, layer) => count + layer.strokes.length, 0) });
        log('hint', result.answer);
        if (task === 'refine') setQuestion(result);
        else setHint(result);
      } catch (problem) { if (online) setFallback(true); throw problem; }
    });
  }
  function generate(local = false, picked = '') {
    run('Making stickers…', async () => {
      if (layers.length > 42) throw new Error(t('Leave room for three more layers before making stickers.'));
      const request = { idea: picked || idea, detail: picked ? '' : detail, local };
      if (!picked) submitIdea();
      const signature = JSON.stringify(request);
      if (generationAttempt.current?.signature !== signature) generationAttempt.current = { signature, key: newId() };
      try {
        const result = await api(role, endpoint('generate'), { ...request, key: generationAttempt.current.key });
        generationAttempt.current = null;
        addStickers(result.stickers);
        setSource(result.source);
        setPanel(null);
        onUpdate({ ...work, used: result.used });
      } catch (problem) { if (online) setFallback(true); throw problem; }
    });
  }
  function transcribe() {
    run('Turning speech into text…', async () => {
      const { url } = await api(role, '/api/media', ideaVoice, 'audio');
      const result = await api(role, endpoint('transcribe'), { voice: url, language: t.zh ? 'zh' : 'en' });
      stageIdea(result.text, detail);
      setIdea(result.text);
      setQuestion(null);
    });
  }
  function dictateLocally() {
    run('Listening offline…', async () => {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition?.available || !navigator.mediaDevices?.getUserMedia) throw new Error(t('Offline dictation is unavailable. Record your idea or type it.'));
      const locale = [t.locale];
      const available = await Recognition.available({ langs: locale, processLocally: true });
      if (available !== 'available') throw new Error(t('English dictation is not installed. Record your idea or type it.'));
      const transcript = await new Promise((resolve, reject) => {
        const recognition = new Recognition();
        recognition.lang = locale[0];
        recognition.processLocally = true;
        const timer = setTimeout(() => { recognition.abort(); reject(new Error(t('I missed part of that. Try again or type your idea.'))); }, 18000);
        recognition.onresult = event => resolve(event.results[0][0].transcript);
        recognition.onerror = event => reject(new Error(event.error === 'not-allowed' ? t('Microphone access denied. Type your idea instead.') : t("I couldn't hear you. Record your idea or type it.")));
        recognition.onend = () => { clearTimeout(timer); reject(new Error(t("I couldn't hear you. Try typing instead."))); };
        try { recognition.start(); } catch (problem) { clearTimeout(timer); reject(problem); }
      });
      stageIdea(transcript.slice(0, 220), detail);
      setIdea(transcript.slice(0, 220));
      setQuestion(null);
    });
  }
  function persist(kind, target = null) {
    run('Saving your drawing…', async () => {
      stopping.current?.();
      const base = await sync.flush();
      const signature = JSON.stringify([base.revision, layers, note, kind, target, trace.current]);
      if (saveAttempt.current?.signature !== signature || saveAttempt.current.blob !== voice) saveAttempt.current = { signature, blob: voice, key: newId() };
      const attempt = saveAttempt.current;
      if (voice && !attempt.voice) attempt.voice = (await api(role, '/api/media', voice, 'audio')).url;
      const switched = base.draft && base.draft.actor !== role;
      if ((!base.preview || switched) && !attempt.start) attempt.start = (await api(role, '/api/media', await makePreview(switched ? base.draft.layers : base.layers), 'preview')).url;
      if (!attempt.preview) attempt.preview = (await api(role, '/api/media', await makePreview(layers), 'preview')).url;
      const response = await api(role, endpoint('save'), { key: attempt.key, revision: base.revision, layers, note, voice: attempt.voice, preview: attempt.preview, start: attempt.start, trace: trace.current, traceOffset: traceOffset.current, kind, spot: target });
      if (response.unchanged) {
        onToast('Already saved. No new changes.'); return;
      }
      const family = await api(role, '/api/family');
      const latest = family.works.find(item => item.id === work.id);
      sync.acknowledge(latest);
      setLayers(canvasLayers(latest));
      setRedo([]);
      setHistory([]); setNote(''); setVoice(null); setSpot(null);
      trace.current = []; traceOffset.current = 0; draft.current = null;
      setIdea(''); setDetail(''); setQuestion(null); setHint(null); setSource(''); setIdeaVoice(null);
      setPanel(null);
      onUpdate(latest, family.assessing);
      onToast(kind === 'reply' ? t('Sent back to your little artist.') : kind === 'request' || kind === 'share' ? t('Mom and Dad got your message!') : t('Drawing saved!'));
    });
  }

  const changeable = (layer) => layer?.type === 'ink' ? permissions.free && !protectedLayer(layer) : layer?.type === 'sticker' && permissions.ai;
  const canToggle = layer => changeable(layer) || (permissions.free && layer.type === 'ink' && !layer.owner);
  const allowedGeneration = role !== 'child' || permissions.remaining > 0;
  const chooseLayer = layer => { setSelected(layer.id); if (changeable(layer)) setTab(layer.type === 'ink' ? 'free' : 'ai'); };


  function finishStroke(id, stroke, ms, separate) {
    if (!stroke) return setError('This layer is full. Add a brush layer.');
    if (separate && layers.length >= 45) return setError('You can have up to 45 layers.');
    stroke.order = nextOrder();
    sync.track({ kind: stroke.tool, color: stroke.color, ms });
    if (separate) addInk('pen', stroke);
    else edit(id, { owner: role, strokes: [...layers.find(item => item.id === id).strokes, stroke] });
  }
  const board = <Drawing layers={layers} mode={activeMode} selected={selected} style={style}
    locked={Boolean(busy || recording || !activeMode)} onSelect={setSelected}
    separateInk={protectedLayer(current)} onProtected={() => onToast("The other artist's lines are protected.")}
    onActive={active => { sync.setDrawing(active); setDragging(active); onLock(active); }}
    commitActive={stopping} onStroke={finishStroke} onMove={edit}/>;
  const transforms = current?.type === 'sticker' && permissions.ai && <div className="transforms">
    <label className="range">{t('Size')} <input aria-label={t('Sticker size')} type="range" min="36" max="700" value={current.w} onChange={event => edit(current.id, { w: Number(event.target.value) })}/></label>
                <label className="range">{t('Rotate')} <input aria-label={t('Sticker rotation')} type="range" min="-360" max="360" value={current.rotation} onChange={event => edit(current.id, { rotation: Number(event.target.value) })}/></label>
  </div>;
  const layerPanel = (<section className="panel layers"><h2><Layers size={19}/> {t('Layers')}</h2>
          <fieldset disabled={Boolean(busy || recording || dragging)} className="flat">
            {permissions.free && <>
              <button type="button" onClick={() => addInk()}><Plus size={18}/>{t('Brush layer')}</button>
              <label className="range">{t('Brush size')}<input type="range" min="2" max="45" value={style.width} onChange={event => setStyle({ ...style, width: Number(event.target.value) })}/></label>
            </>}
            {layers.some(protectedLayer) && <small>{t("The other artist's lines are protected.")}</small>}
            <ul>{[...layers].reverse().map(layer => <li key={layer.id}>
              <button type="button" className="layer-name" aria-pressed={selected === layer.id}
                disabled={protectedLayer(layer)} onClick={() => chooseLayer(layer)}>
                {layer.owner && avatars[layer.owner]} {t(layer.name)}
              </button>
              <button type="button" className="icon" disabled={!canToggle(layer)} aria-label={`${layer.visible ? t('Hide') : t('Show')} ${t(layer.name)}`}
                onClick={() => edit(layer.id, { visible: !layer.visible })}>{layer.visible ? <Eye size={16}/> : <EyeOff size={16}/>}</button>
            </li>)}</ul>
            {current && changeable(current) && <>
              <div className="row"><button type="button" className="icon" aria-label={t('Move layer up')} disabled={layers.at(-1) === current} onClick={() => shift(1)}><ArrowUp size={17}/></button><button type="button" className="icon" aria-label={t('Move layer down')} disabled={layers[0] === current} onClick={() => shift(-1)}><ArrowDown size={17}/></button><button type="button" className="icon" aria-label={t('Delete layer')} onClick={() => change(layers.filter(layer => layer.id !== selected), null)}><Trash2 size={16}/></button></div>
            </>}
          </fieldset>
        </section>);
  const maker = (<fieldset disabled={Boolean(busy || dragging || (recording && recording !== 'idea'))} className="flat">
            <label>{t('My idea')}<textarea maxLength="220" rows="2" value={idea} onChange={event => { stageIdea(event.target.value, detail); setIdea(event.target.value); setQuestion(null); }} placeholder={t('Say it or type it')}/></label>
            <div className="row"><button type="button" disabled={recording} onClick={dictateLocally}><Mic size={17}/>{t('Dictate offline')}</button>{online && ideaVoice && <button type="button" disabled={recording} onClick={transcribe}>{t('I agree to send this recording for transcription')}</button>}</div>
            <Voice blob={ideaVoice} onChange={setIdeaVoice} onLock={value => lock('idea', value)} label={t('Record idea')}/>
            {ideaVoice && !online && <small>{t('Play your recording here, then type your idea.')}</small>}
            {settings.guidance !== 'off' && <div className="row"><button type="button" disabled={!idea.trim() || recording} onClick={() => guidance('refine')}>{t('Ask me a question')}</button>{fallback && <button type="button" disabled={!idea.trim() || recording} onClick={() => guidance('refine', true)}>{t('Ask offline')}</button>}</div>}
            {question && <Guide result={question}/>}
            <label>{t('Add a detail (optional)')}<input maxLength="160" value={detail} onChange={event => { stageIdea(idea, event.target.value); setDetail(event.target.value); }} placeholder={t('A shape, a color…')}/></label>
            <div className="row"><button type="button" className="primary" disabled={!idea.trim() || !allowedGeneration || recording} onClick={() => generate()}><Sparkles size={16}/> {t('Make stickers')}</button>{fallback && <button type="button" disabled={!idea.trim() || !allowedGeneration || recording} onClick={() => generate(true)}>{t('Use local stickers')}</button>}</div>
            {source && <small role="status">{t('Added to the canvas ·')} {t(source)}</small>}
            {!allowedGeneration && <small>{t('No more stickers for this drawing. You can still move the ones you have.')}</small>}
          </fieldset>);
  const story = <fieldset className="flat" disabled={Boolean(busy || dragging || (recording && recording !== 'reply'))}>
    <label>{t('Story note (optional)')}<textarea rows="2" maxLength="300" value={note} onChange={event => {
      const value = event.target.value;
      const oldNote = trace.current.findIndex(item => item.kind === 'note');
      if (oldNote >= 0) {
        if (draft.current && oldNote < draft.current.index) draft.current.index--;
        trace.current.splice(oldNote, 1);
      }
      log('note', value);
      setNote(value);
    }}/></label>
    <Voice blob={voice} onChange={setVoice} onLock={value => lock('reply', value)} label={t('Record story')}/>
  </fieldset>;
  const ask = activeMode && settings.guidance !== 'off' &&
    <button className="ask" disabled={locked} aria-label={t('Help me · Ask AI for a hint')} onClick={() => {
      setPanel('Drawing hint');
      setHint(null);
      guidance('hint');
    }}><Lightbulb/>{t('Help me')}</button>;
  const status = <>{busy && <p role="status">{t(busy)}</p>}{error && <p role="alert" className="error">{t(error)}</p>}</>;
  const saveButton = <button type="button" aria-label={t('Save drawing')} disabled={locked} onClick={() => persist('save')}><Save size={21}/>{t('Save')}</button>;
  const timeline = <Timeline locked={locked} work={work} child={child} onReview={onReview}/>;
  function pickTool(tool, brush = style.brush) {
    setMode('free');
    setStyle({ ...style, tool, brush });
    if (!layers.some(layer => layer.type === 'ink' && layer.visible)) addInk(tool);
  }
  function pickBrush(name) {
    pickTool('pen', name);
    setPanel(null);
  }
  function markDrawing() {
    setError('');
    setSpot({ ...suggestedSpot(layers), cue: 'draw' });
    setPanel('Draw here');
  }
  const last = work.events.at(-1);
  const incoming = !solo && last?.kind === (child ? 'reply' : 'request') ? last : null;
  const message = incoming || work.events.findLast(event => event.actor !== role && (event.voice || event.note))
    || work.events.find(event => event.kind === 'invite');
  const storyText = incoming && !incoming.note ? t(spotCues[incoming.spot?.cue] || 'Your turn to draw!')
    : !message || message.kind === 'invite' || message.id === 'seed-story'
    ? t.preset(message?.note || work.invitation) : message.note || t.preset(work.invitation);
  const recipient = child ? t('Ask a parent to draw') : t('Send back to child');
  const sender = message?.actor || work.creator;
  const replayable = work.events.some(canReplay);
  const replayButton = <button type="button" className="replay-link" aria-label={t('Replay')} disabled={locked || !replayable}
    title={replayable ? t('Drawing replay') : t('Save a turn to start a replay.')} onClick={() => setPanel('Drawing replay')}>
    <CirclePlay/><span>{t('Replay')}</span>
  </button>;
  return <>
    <div className="playroom">
      <section className="paper">
        <div className="paper-head">
          <h1 title={t.preset(work.title)}>{t.preset(work.title)}</h1>
          {(incoming || message?.note !== '') && <Speak compact text={storyText}/>}
          <div className={'sync ' + sync.state} role="status">
            {sync.state === 'idle' && <Check/>}
            {sync.state === 'idle' ? (work.draft ? t('Autosaved') : t('Saved')) : sync.state === 'saving' ? t('Saving…') : t('Not saved')}
          </div>
          <div className="history">
            {replayButton}
            {!watching && <>
            <button aria-label={t('Undo')} disabled={locked || !history.length} onClick={() => undo()}><Undo2/><span>{t('Undo')}</span></button>
            <button aria-label={t('Redo')} disabled={locked || !redo.length} onClick={() => undo(true)}><Redo2/><span>{t('Redo')}</span></button>
            </>}
          </div>
        </div>
        {sync.problem && <div className="desk-alert error row" role="alert">{t(sync.problem.message)}
          {sync.problem.status !== 409 && <button onClick={() => sync.flush().catch(() => {})}>{t('Retry autosave')}</button>}
          <button onClick={downloadDraft}>{t('Download my drawing')}</button>
          {sync.problem.status === 409 && <button onClick={() => location.reload()}>{t('Reload latest')}</button>}
        </div>}
        <div className="canvas-space">
          <div className="paper-edge">
            {board}
            {incoming?.spot && !dragging && !history.length && work.draft?.actor !== role &&
              <Spot spot={incoming.spot}><span role="status" className="handoff-prompt">{avatars[sender]} {t(spotCues[incoming.spot.cue])}</span></Spot>}
            {child && !solo && <PopUp work={work}/>}
            {!watching && activeMode === 'free' && (!current?.visible || current.type !== 'ink') &&
              <button className="resume-ink" disabled={locked} onClick={() => pickTool('pen')}><Pencil/>{t('Keep drawing')}</button>}
          </div>
        </div>
        <div className="desk-links">
          <button disabled={locked} aria-label={t('Our story')} onClick={() => setPanel('Our story')}>
            <History/><strong>{t('Our story')}</strong><span>{avatars[sender]} {storyText}</span>
          </button>
          {!solo && <button className="marker-link" type="button" disabled={locked} aria-label={t('Draw here')}
            onClick={markDrawing}><MapPin/>{t('Draw here')}</button>}
          {!child && !solo && <button className="cheer-link" disabled={locked} onClick={() => setPanel('Cheer')}><Heart/>{t('Cheer')}</button>}
          {parentTools && <button className="tools-link" aria-label={t('Parent tools')} title={t('Parent tools')} disabled={locked} onClick={() => setPanel('Parent tools')}><Settings/><strong>{t('Parent tools')}</strong></button>}
          {child && !solo && <button className="share" aria-label={t('Show Mom and Dad · Share with parents')} disabled={locked} onClick={() => persist('share')}><Send/>{t('Show Mom and Dad')}</button>}
        </div>
      </section>
      <aside className="kit">
        {watching ? <section className="panel"><h2>{t('Solo drawing')}</h2><p>{t('You can watch as your artist draws. Parent tools for drawing, comments and sharing are off for this activity.')}</p></section> : <>
        <section className="panel drawing-tools">
          <fieldset disabled={locked} className="flat">
            <div className="tools-three">
              <button aria-label={t('Brush · Free draw')} aria-pressed={activeMode === 'free' && style.tool === 'pen'} disabled={!permissions.free} onClick={() => pickTool('pen')}><Brush/>{t('Brush')}</button>
              <button aria-pressed={activeMode === 'free' && style.tool === 'erase'} disabled={!permissions.free} onClick={() => pickTool('erase')}><Eraser/>{t('Eraser')}</button>
              <button aria-label={t('Stickers · AI stickers')} aria-pressed={activeMode === 'ai'} disabled={!permissions.ai} onClick={() => setMode('ai')}><Star/>{t('Stickers')}</button>
            </div>
            {!activeMode && <small>{t('Look at the picture or listen to the story.')}</small>}
            {activeMode === 'free' && <>
              <BrushPicker style={style} onPick={pickBrush} onMore={() => setPanel('All brushes')}/>
              <h2>{t('Colors')}</h2>
              <div className="paints">{colors.map(([color, label]) => <button key={color} aria-label={t(label)} aria-pressed={style.color === color && style.tool === 'pen'} style={{ '--paint': color }} onClick={() => setStyle({ ...style, tool: 'pen', color })}><Check/></button>)}</div>
              <h2>{t('Brush size')}</h2>
              <div className="nibs">{[[4,'Fine'],[8,'Medium'],[19,'Bold'],[38,'Extra bold']].map(([width, label]) => <button key={width} aria-label={t(label) + t(' brush tip')} aria-pressed={style.width === width} onClick={() => setStyle({ ...style, width })}><i style={{ width: width * .75 + 6 }}/></button>)}</div>
            </>}
          </fieldset>
          {activeMode === 'ai' && <>
            <fieldset disabled={locked} className="flat">
              <div className="quick-stickers">{quick.map(([key, name]) => <button key={key} aria-label={t('Add') + ' ' + t(name)} disabled={!allowedGeneration} onClick={() => generate(true, name)}><img alt="" src={artUrl(key)}/></button>)}</div>
              <div className="make-more"><small>{child ? t.zh ? `剩余 ${permissions.remaining} 次` : `${permissions.remaining} left` : t('Pick a sticker')}</small><button onClick={() => setPanel('Make stickers')}><WandSparkles size={19}/>{t('Make my own')}</button></div>
              {transforms}
            </fieldset>
            {source && <small className="sticker-source" role="status">{t(source)} {t('· Drag to move')}</small>}
          </>}
          <div className="drawing-extras">{ask}
            <button disabled={locked} onClick={() => setPanel('Tell a story')}><BookOpen/>{t('Tell a story')}{(note.trim() || voice) && <i aria-hidden="true"/>}</button>
            <button disabled={locked} onClick={() => setPanel('Layers')}><Layers/>{t('Layers')}</button>
          </div>
        </section>
        <div className="finish">{saveButton}{!solo && <button disabled={locked} className="primary" aria-label={`${t('Pass it on')} · ${recipient}`} title={recipient} onClick={() => persist(child ? 'request' : 'reply')}><Send size={23}/>{t('Pass it on')}</button>}</div>
        </>}
      </aside>
    </div>
    {!panel && (busy || error) && <div className="desk-alert">{status}</div>}
    {panel && <DeskPanel title={panel} locked={locked} onDone={() => setPanel(null)}>
      {panel === 'All brushes' && <BrushPicker style={style} onPick={pickBrush}/>}
      {panel === 'Drawing replay' && <Replay work={work} role={role}/>}
      {panel === 'Draw here' && spot && <>
        <SpotPicker spot={spot} layers={layers} onChange={setSpot} disabled={locked}/>
        <SpotPrompts spot={spot} onChange={setSpot} disabled={locked}/>
        <details className="pin-story" open={Boolean(recording || note.trim() || voice) || undefined}>
          <summary><BookOpen size={16}/>{t('Add a story or voice note')}</summary>{story}
        </details>
        <button className="primary pin-send" type="button" disabled={locked} onClick={() => persist(child ? 'request' : 'reply', spot)}>
          <Send size={20}/>{child ? t('Send to parents') : t('Send to artist')}
        </button>
      </>}
      {panel === 'Our story' && <>
        {replayable && replayButton}
        <p>{avatars[sender]} {t(roles[sender])} · {storyText}</p>
        <Recorded src={message?.voice}/>
        {!solo && <CheerHistory work={work} layers={layers}/>}
        {timeline}
      </>}
      {panel === 'Parent tools' && parentTools}
      {panel === 'Cheer' && <CheerBar {...{ work, role, layers, locked, run, onUpdate, onToast }} recording={recording === 'cheer'}
        audio={comment} setAudio={setComment} message={encouragement} setMessage={setEncouragement} onLock={value => lock('cheer', value)}/>}
      {panel === 'Layers' && layerPanel}
      {panel === 'Tell a story' && story}
      {panel === 'Make stickers' && <><small>{online ? t('Online AI') : t('Local stickers')}</small>{maker}</>}
      {panel === 'Drawing hint' && <>
        {fallback && <button disabled={locked} onClick={() => guidance('hint', true)}>{t('Get an offline hint')}</button>}
        {hint && <Guide result={hint}/>}
      </>}
      {status}
    </DeskPanel>}
  </>;
}

function DeskPanel({ title, locked, onDone, children }) {
  const t = useTranslation();
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const cancel = title === 'Draw here';
  return <dialog className="desk-panel" data-panel={title} ref={dialog} aria-labelledby="desk-title"
    onCancel={event => { event.preventDefault(); if (!locked) onDone(); }}>
    <div className="section-title"><h2 id="desk-title">{t(title)}</h2>
      <button disabled={locked} onClick={onDone}>{cancel ? <X size={18}/> : <Check size={18}/>}{cancel ? t('Cancel') : t('Done')}</button>
    </div>
    <div className="desk-content" key={title}>{children}</div>
  </dialog>;
}

function Guide({ result }) {
  const t = useTranslation();
  return <div className="guide"><strong>Doodle Buddy AI · {t(result.source)}</strong><p>{result.answer}</p><Speak compact text={result.answer}/></div>;
}
