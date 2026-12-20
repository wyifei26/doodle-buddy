import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Bell, ChevronRight, Images, Palette, PencilLine, Plus, ScanEye, Settings, ShieldCheck, UserRound, X } from 'lucide-react';
import { api, watchFamily } from './api.js';
import { makePreview } from './canvas.js';
import { Studio } from './Studio.jsx';
import { artUrl, avatars, roles } from './shared.js';
import { Invite } from './Invite.jsx';
import { Review } from './Review.jsx';
import './style.css';
import './family.css';
import './parent.css';
import './studio.css';

const key = 'doodle-buddy-view-v1';
function screenForRole(role, screen) {
  return role === 'child' && screen !== 'work' ? 'gallery' : screen;
}
function restored() {
  try {
    const view = JSON.parse(sessionStorage.getItem(key));
    if (view && Object.hasOwn(roles, view.role) && ['invite', 'gallery', 'work', 'settings', 'review'].includes(view.screen)) {
      return { ...view, screen: screenForRole(view.role, view.screen) };
    }
  } catch {}
  return { role: 'mom', screen: 'invite', id: null };
}

function App() {
  const [view, setView] = useState(restored);
  const [family, setFamily] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [inbox, setInbox] = useState(false);
  const [locked, setLocked] = useState(false);
  const [dirty, setDirty] = useState(false);
  const lock = useRef(false);
  const beforeLeave = useRef(null);
  const messages = useRef(null);
  const bell = useRef(null);
  const { role, screen, id } = view;
  const child = role === 'child';
  const work = family?.works.find(item => item.id === id);
  const unread = family?.notices.filter(item => !item.read).length || 0;

  useEffect(() => {
    let canceled = false;
    let sequence = 0;
    let retry;
    async function refresh() {
      clearTimeout(retry);
      const number = ++sequence;
      try {
        const data = await api(role, '/api/family');
        if (canceled || number !== sequence) return;
        setFamily(previous => {
          if (!previous) return data;
          const current = new Map(previous.works.map(item => [item.id, item]));
          return { ...data, works: data.works.map(item => current.get(item.id)?.revision > item.revision ? current.get(item.id) : item) };
        });
        setError('');
      } catch (problem) {
        if (!canceled && number === sequence) {
          setError(problem.message);
          retry = setTimeout(refresh, 3000);
        }
      }
    }
    const stop = watchFamily(refresh);
    refresh();
    return () => { canceled = true; clearTimeout(retry); stop(); };
  }, [role]);
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(view)); } catch {} }, [view]);
  useEffect(() => {
    if (!dirty) return;
    const warning = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warning);
    return () => window.removeEventListener('beforeunload', warning);
  }, [dirty]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!inbox) return;
    function dismiss(event) {
      if (!messages.current?.contains(event.target)) setInbox(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setInbox(false);
        bell.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [inbox]);

  function setLock(value) { lock.current = value; setLocked(value); }
  async function mayLeave() {
    if (lock.current) return false;
    if (!dirty) return true;
    if (!beforeLeave.current) return window.confirm('Leave without saving your changes?');
    setLock(true);
    try { return await beforeLeave.current(); }
    finally { setLock(false); }
  }
  async function changeRole(next) {
    if (next === role || !await mayLeave()) return;
    window.speechSynthesis?.cancel();
    setFamily(null); setError(''); setToast(''); setDirty(false); setInbox(false);
    window.scrollTo(0, 0);
    const nextScreen = screenForRole(next, screen);
    setView({ ...view, role: next, screen: nextScreen, turn: nextScreen === 'review' ? view.turn : null });
  }
  async function navigate(screen, id = view.id, confirm = true, turn = null) {
    if (screen === view.screen && id === view.id) { setInbox(false); window.scrollTo(0, 0); return true; }
    if (confirm && !await mayLeave()) return false;
    window.speechSynthesis?.cancel();
    setDirty(false); setInbox(false); setError(''); setToast('');
    setView({ role, screen, id, turn });
    window.scrollTo(0, 0);
    return true;
  }
  async function open(id) {
    if (!await navigate('work', id)) return;
    if (!family.notices.some(item => item.workId === id && !item.read)) return;
    try {
      await api(role, '/api/read', { workId: id });
      setFamily(previous => previous && { ...previous, notices: previous.notices.map(item => item.to === role && item.workId === id ? { ...item, read: true } : item) });
    } catch (problem) { setError(problem.message); }
  }
  async function publish(id) {
    setFamily(await api(role, '/api/family'));
    navigate('work', id, false);
    setToast('Invitation sent to your little artist.');
  }
  function updateWork(work, assessing) {
    setFamily(previous => {
      if (!previous) return previous;
      const current = previous.works.find(item => item.id === work.id);
      if (current.revision > work.revision) return previous;
      const latest = { ...current, ...work, draft: work.draft, cheers: (current.cheers?.length || 0) > (work.cheers?.length || 0) ? current.cheers : work.cheers };
      return { ...previous, assessing: assessing ?? previous.assessing, works: [latest, ...previous.works.filter(item => item.id !== work.id)] };
    });
  }

  const parentTools = !child && (
    <nav aria-label="Parent tools" className="parent-nav">
      <Nav screen={screen} value="invite" icon={Plus} disabled={locked} onClick={navigate}>New activity</Nav>
      <Nav screen={screen} value="review" icon={ScanEye} disabled={locked} onClick={navigate}>Turn review</Nav>
      <Nav screen={screen} value="settings" icon={Settings} disabled={locked} onClick={navigate}>Settings</Nav>
      {work && (screen === 'invite' || screen === 'settings') && <BackToCanvas disabled={locked} onClick={() => open(work.id)}/>}
    </nav>
  );

  return <div className="family-app" data-role={role} data-screen={screen}>
    <header className="top"><div className="top-inner">
      <div className="brand"><img className="buddy" src={artUrl('bunny')} alt=""/><div><strong>Doodle Buddy</strong><span>Family art studio</span></div></div>
      <div className="switcher" aria-label="Switch family member">{Object.entries(roles).map(([value, label]) => <button key={value} type="button" aria-label={`Switch to ${label}`} aria-pressed={role === value} disabled={locked} onClick={() => changeRole(value)}><span aria-hidden="true">{avatars[value]}</span><span className="role-label">{label}</span></button>)}</div>
      <div className="notices">
        <button type="button" className="to-gallery" aria-label="Gallery" aria-current={screen === 'gallery' ? 'page' : undefined}
          disabled={locked} onClick={() => navigate('gallery')}><Images size={22}/><span>Gallery</span></button>
        <div className="messages" ref={messages}>
          <button type="button" ref={bell} aria-expanded={inbox} aria-label={`Messages${unread ? `, ${unread} unread` : ''}`}
            disabled={locked || !family} onClick={() => setInbox(!inbox)}>
            <Bell size={21}/><span>Messages</span>{unread > 0 && <b>{unread}</b>}
          </button>
          {inbox && family && <section className="inbox panel" aria-label="Messages">
            <div className="section-title"><h2>Messages</h2><button className="icon" aria-label="Close messages" onClick={() => { setInbox(false); bell.current?.focus(); }}><X size={20}/></button></div>
            {!family.notices.length && <p>No messages yet.</p>}
            {family.notices.map(notice => <button type="button" key={notice.id} className="notice" onClick={() => open(notice.workId)}>
              <span>{!notice.read && <i/>}<strong>{roles[notice.actor]} {noticeText[notice.type]}</strong><small>{notice.title}</small></span><ChevronRight size={17}/>
            </button>)}
          </section>}
        </div>
      </div>
    </div></header>
    <main>
      {(screen !== 'work' || (family && !work)) && parentTools}
      {error && <p className="error" role="alert">{error} {!family && <button type="button" onClick={() => location.reload()}>Reload</button>}</p>}
      {!family && !error && <p role="status">Opening your family studio…</p>}
      {family && screen === 'invite' && role !== 'child' && <Invite key={role} role={role} settings={family.settings} onLock={setLock} onDirty={setDirty} onPublish={publish}/>}
      {family && screen === 'review' && !child && <Review role={role} family={family} initial={id} turn={view.turn} onRefresh={setFamily} onOpen={open} onLock={setLock} onSelect={(id, turn) => setView({ ...view, id, turn })}/>}
      {family && screen === 'settings' && role !== 'child' && <Preferences settings={family.settings} cloud={family.cloud} role={role} onLock={setLock} onDirty={setDirty} onSave={settings => { setFamily(previous => ({ ...previous, settings })); setToast('Family settings saved.'); }}/ >}
      {family && (screen === 'gallery' || (screen === 'work' && !work)) && <Gallery role={role} family={family} current={work} onOpen={open}/>}
      {family && screen === 'work' && work && <Studio beforeLeave={beforeLeave} parentTools={parentTools} onReview={turn => navigate('review', work.id, true, turn)} key={`${role}:${work.id}`} work={work} role={role} cloud={family.cloud} settings={family.settings} onLock={setLock} onDirty={setDirty} onUpdate={updateWork} onToast={setToast}/>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  </div>;
}

const noticeText = { cheer: 'sent encouragement', invite: 'sent you a drawing invitation', share: 'shared a drawing', request: 'invited you to draw next', reply: 'sent the drawing back' };

function Nav({ screen, value, icon: Icon, disabled, onClick, children }) {
  return <button type="button" aria-current={screen === value ? 'page' : undefined} disabled={disabled} onClick={() => onClick(value)}><Icon size={17}/>{children}</button>;
}

function Preferences({ settings, role, cloud, onLock, onDirty, onSave }) {
  const [form, setForm] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function change(field, value) { setForm({ ...form, [field]: value }); onDirty(true); }
  async function submit(event) {
    event.preventDefault();
    setBusy(true); onLock(true); setError('');
    try {
      const value = await api(role, '/api/settings', form);
      setForm(value); onDirty(false); onSave(value);
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); onLock(false); }
  }
  return <form className="preferences" onSubmit={submit}>
    <div className="page-intro"><h1>Settings</h1><p>Choose tools and hints for your child. Everyone in the family shares these settings.</p></div>
    <fieldset disabled={busy} className="flat">
      <div className="settings-grid"><section className="panel"><h2><Palette/>Drawing tools and hints</h2>
        <label className="check"><input type="checkbox" checked={form.free} onChange={event => change('free', event.target.checked)}/> Allow free drawing</label>
        <label className="check"><input type="checkbox" checked={form.ai} onChange={event => change('ai', event.target.checked)}/> Allow AI stickers</label>
        <label>AI hints<select value={form.guidance} onChange={event => change('guidance', event.target.value)}><option value="off">Off</option><option value="gentle">Gentle · One hint on request</option><option value="more">More · An extra step on request</option></select></label>
        <label>Sticker requests per drawing<input required type="number" min="0" max="12" value={form.limit} onChange={event => change('limit', event.target.value === '' ? '' : Number(event.target.value))}/></label>
        <small>Each successful request counts once, even for several stickers. Lowering the limit keeps the current count.</small>
      </section><section className="panel"><h2><UserRound/>About your child</h2>
        <label>Age in years<input required type="number" min="4" max="8" value={form.age} onChange={event => change('age', event.target.value === '' ? '' : Number(event.target.value))}/></label>
        <label>Interests<input maxLength="60" value={form.interest} onChange={event => change('interest', event.target.value)}/></label>
        <label>Time available (minutes)<input required type="number" min="5" max="45" value={form.minutes} onChange={event => change('minutes', event.target.value === '' ? '' : Number(event.target.value))}/></label>
      </section></div>
      <section className="privacy panel"><h2><ShieldCheck/>Microphone and privacy</h2><p>The microphone only turns on when you start recording or dictating. Drawings, history and voice notes stay on {import.meta.env.MODE === 'pages' ? 'this browser' : 'the computer running Doodle Buddy'}. Read-aloud uses a voice on this device.</p>
        <label className="check"><input type="checkbox" disabled={!cloud} checked={cloud && form.external} onChange={event => change('external', event.target.checked)}/> Allow online AI tools</label>
        <small>{cloud ? 'Hints and stickers send drawing ideas and basic canvas details to OpenAI. They exclude canvas images and family messages. Sending an idea recording for transcription requires a separate tap. Leave personal information out of ideas and recordings.' : 'No server key is configured. Hints and stickers work locally. Nothing is sent to online AI.'}</small>
        <label className="check"><input type="checkbox" disabled={!cloud} checked={Boolean(cloud && form.assessOnline)} onChange={event => change('assessOnline', event.target.checked)}/> Allow online turn reviews separately</label>
        <small>Reviews run locally by default. When enabled, each save sends the before and after images, theme, invitation, roles, current and past notes, layer changes, ideas, hints and sticker names to OpenAI. Recordings stay local. A parent must approve AI feedback before children see it. Turn this off to stop future requests.</small>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="primary">{busy ? 'Saving…' : 'Save settings'}</button>
    </fieldset>
  </form>;
}

function BackToCanvas({ disabled, onClick }) {
  return <button type="button" className="back-canvas" disabled={disabled} onClick={onClick}><ArrowLeft size={19}/>Back to canvas</button>;
}

function Thumbnail({ work }) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    let disposed = false;
    let url;
    if (work.draft) makePreview(work.draft.layers).then(blob => {
      if (!disposed) setPreview(url = URL.createObjectURL(blob));
    }).catch(() => setPreview(null));
    return () => { disposed = true; if (url) URL.revokeObjectURL(url); };
  }, [work.draft]);
  const src = (work.draft && preview) || work.preview;
  return <img className={src ? 'preview' : ''} src={src || artUrl(work.art)}
    alt={src || work.id === 'first-doodle' ? `Preview of ${work.title}` : ''}/>;
}

function Gallery({ role, family, current, onOpen }) {
  return <section className="gallery">
    <div className="section-title">
      <h1>Pick a drawing</h1>
      {current && <BackToCanvas onClick={() => onOpen(current.id)}/>}
    </div>
    <div className="gallery-grid">{family.works.map(work => <article key={work.id} className="panel tile">
      <button type="button" className="tile-open" onClick={() => onOpen(work.id)}>
        <div className={`tile-art ${work.art}`}>
          <Thumbnail work={work}/>
        </div>
        <div className="tile-copy">
          <div><h2>{work.title}</h2>{work.group && role !== 'child' && <small>{work.group === 'solo' ? 'Solo' : 'With parents'}</small>}<small className="sr-only">{[...new Set(work.events.map(event => roles[event.actor]))].join(', ')} · {work.events.length} {work.events.length === 1 ? 'entry' : 'entries'}</small></div>
          <span className="draw-link"><PencilLine size={19}/>Draw</span>
        </div>
      </button>
    </article>)}</div>
  </section>;
}

createRoot(document.querySelector('#root')).render(<App/>);
