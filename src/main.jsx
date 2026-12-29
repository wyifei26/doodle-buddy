import { DisplaySettings } from './DisplaySettings.jsx';
import { useTranslation } from './display.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, ChevronRight, Images, LogOut, PencilLine, Plus, ScanEye, Settings, X } from 'lucide-react';
import { api, pages, watchFamily } from './api.js';
import { makePreview } from './canvas.js';
import { Studio } from './Studio.jsx';
import { artUrl, avatars, roles } from './shared.js';
import './style.css';
import './family.css';
import './parent.css';
import './studio.css';
import './relay.css';

function restored(key, child) {
  try {
    const view = JSON.parse(sessionStorage.getItem(key));
    const screens = child ? ['gallery', 'work'] : ['invite', 'gallery', 'work', 'settings', 'review'];
    if (screens.includes(view?.screen)) {
      return { ...view, role: child ? 'child' : view.role === 'dad' ? 'dad' : 'mom' };
    }
  } catch {}
  return { role: child ? 'child' : 'mom', screen: child ? 'gallery' : 'invite', id: null };
}

export function Family({ studio, Invite, Review, Preferences, PairDevice }) {
  const t = useTranslation();
  const child = studio === 'child';
  const key = 'doodle-view-v2:' + studio;
  const [view, setView] = useState(() => restored(key, child));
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
    const stop = watchFamily(refresh, studio);
    refresh();
    return () => { canceled = true; clearTimeout(retry); stop(); };
  }, [role, studio]);
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(view)); } catch {} }, [view, key]);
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
    if (!beforeLeave.current) return window.confirm(t('Leave without saving your changes?'));
    setLock(true);
    try { return await beforeLeave.current(); }
    finally { setLock(false); }
  }
  async function changeRole(next) {
    if (child || !['mom', 'dad'].includes(next) || next === role || !await mayLeave()) return;
    window.speechSynthesis?.cancel();
    setFamily(null); setError(''); setToast(''); setDirty(false); setInbox(false);
    window.scrollTo(0, 0);
    setView({ ...view, role: next });
  }
  async function leaveStudio() {
    if (child && !pages && !window.confirm(t('Disconnect this device? You’ll need a new code to draw again.'))) return;
    if (!await mayLeave()) return;
    setLock(true);
    try {
      if (!pages) await api(role, '/api/logout', {});
      window.speechSynthesis?.cancel();
      sessionStorage.removeItem(key);
      if (!child) sessionStorage.removeItem('doodle-parent-tab');
      setDirty(false);
      location.replace(import.meta.env.BASE_URL);
    } catch (problem) { setError(problem.message); setLock(false); }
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
    <nav aria-label={t('Parent tools')} className="parent-nav">
      <Nav screen={screen} value="invite" icon={Plus} disabled={locked} onClick={navigate}>{t('New activity')}</Nav>
      <Nav screen={screen} value="review" icon={ScanEye} disabled={locked} onClick={navigate}>{t('Turn review')}</Nav>
      <Nav screen={screen} value="settings" icon={Settings} disabled={locked} onClick={navigate}>{t('Settings')}</Nav>
      {!pages && <PairDevice role={role} disabled={locked}/>}
      {work && (screen === 'invite' || screen === 'settings') && <BackToCanvas disabled={locked} onClick={() => open(work.id)}/>}
    </nav>
  );

  return <div className="family-app" data-role={role} data-screen={screen}>
    <header className="top"><div className="top-inner">
      <div className="brand"><img className="buddy" src={artUrl('bunny')} alt=""/><div><strong>Doodle Buddy</strong><span>{child ? t('Artist studio') : t('Parent studio')}</span></div></div>
      {child ? <strong className="artist-name"><span aria-hidden="true">{avatars.child}</span> {t('Artist')}</strong> :
        <div className="switcher" aria-label={t('Choose parent')}>{['mom', 'dad'].map(value => <button key={value} type="button" aria-label={`${t('Switch to')} ${t(roles[value])}`} aria-pressed={role === value} disabled={locked} onClick={() => changeRole(value)}><span aria-hidden="true">{avatars[value]}</span><span className="role-label">{t(roles[value])}</span></button>)}</div>}
      <div className="notices">
        <button type="button" className="to-gallery" aria-label={t('Gallery')} aria-current={screen === 'gallery' ? 'page' : undefined}
          disabled={locked} onClick={() => navigate('gallery')}><Images size={22}/><span>{t('Gallery')}</span></button>
        <div className="messages" ref={messages}>
          <button type="button" ref={bell} aria-expanded={inbox} aria-label={`${t('Messages')}${unread ? t.zh ? `，${unread} 条未读` : `, ${unread} unread` : ''}`}
            disabled={locked || !family} onClick={() => setInbox(!inbox)}>
            <Bell size={21}/><span>{t('Messages')}</span>{unread > 0 && <b>{unread}</b>}
          </button>
          {inbox && family && <section className="inbox panel" aria-label={t('Messages')}>
            <div className="section-title"><h2>{t('Messages')}</h2><button className="icon" aria-label={t('Close messages')} onClick={() => { setInbox(false); bell.current?.focus(); }}><X size={20}/></button></div>
            {!family.notices.length && <p>{t('No messages yet.')}</p>}
            {family.notices.map(notice => <button type="button" key={notice.id} className="notice" onClick={() => open(notice.workId)}>
              <span>{!notice.read && <i/>}<strong>{t(roles[notice.actor])} {t(noticeText[notice.type])}</strong><small>{t.preset(notice.title)}</small></span><ChevronRight size={17}/>
            </button>)}
          </section>}
        </div>
        <DisplaySettings compact/>
        <button className="exit" disabled={locked} onClick={leaveStudio} title={pages ? t('Home') : child ? t('Disconnect device') : t('Sign out')}
          aria-label={pages ? t('Home') : child ? t('Disconnect device') : t('Sign out')}><LogOut size={20}/></button>
      </div>
    </div></header>
    <main>
      {(screen !== 'work' || (family && !work)) && parentTools}
      {error && <p className="error" role="alert">{t(error)} {!family && <button type="button" onClick={() => location.reload()}>{t('Reload')}</button>}</p>}
      {!family && !error && <p role="status">{t('Opening your family studio…')}</p>}
      {family && screen === 'invite' && role !== 'child' && <Invite key={role} role={role} settings={family.settings} onLock={setLock} onDirty={setDirty} onPublish={publish}/>}
      {family && screen === 'review' && !child && <Review role={role} family={family} initial={id} turn={view.turn} onRefresh={setFamily} onOpen={open} onLock={setLock} onSelect={(id, turn) => setView({ ...view, id, turn })}/>}
      {family && screen === 'settings' && role !== 'child' && <Preferences settings={family.settings} cloud={family.cloud} role={role} onLock={setLock} onDirty={setDirty} onSave={settings => { setFamily(previous => ({ ...previous, settings })); setToast('Family settings saved.'); }}/ >}
      {family && (screen === 'gallery' || (screen === 'work' && !work)) && <Gallery role={role} family={family} current={work} onOpen={open}/>}
      {family && screen === 'work' && work && <Studio beforeLeave={beforeLeave} parentTools={parentTools} onReview={turn => navigate('review', work.id, true, turn)} key={`${role}:${work.id}`} work={work} role={role} cloud={family.cloud} settings={family.settings} onLock={setLock} onDirty={setDirty} onUpdate={updateWork} onToast={setToast}/>}
      {toast && <div className="toast" role="status">{t(toast)}</div>}
    </main>
  </div>;
}

const noticeText = { cheer: 'sent encouragement', invite: 'sent you a drawing invitation', share: 'shared a drawing', request: 'invited you to draw next', reply: 'sent the drawing back' };

function Nav({ screen, value, icon: Icon, disabled, onClick, children }) {
  return <button type="button" aria-current={screen === value ? 'page' : undefined} disabled={disabled} onClick={() => onClick(value)}><Icon size={17}/>{children}</button>;
}

function BackToCanvas({ disabled, onClick }) {
  const t = useTranslation();
  return <button type="button" className="back-canvas" disabled={disabled} onClick={onClick}><ArrowLeft size={19}/>{t('Back to canvas')}</button>;
}

function Thumbnail({ work }) {
  const t = useTranslation();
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
    alt={src || work.id === 'first-doodle' ? `${t('Preview of')} ${t.preset(work.title)}` : ''}/>;
}

function Gallery({ role, family, current, onOpen }) {
  const t = useTranslation();
  const unread = new Map();
  for (const notice of family.notices) {
    if (!notice.read && !unread.has(notice.workId)) unread.set(notice.workId, t(roles[notice.actor]));
  }
  return <section className="gallery">
    <div className="section-title">
      <h1>{t('Pick a drawing')}</h1>
      {current && <BackToCanvas onClick={() => onOpen(current.id)}/>}
    </div>
    <div className="gallery-grid">{family.works.map(work => <article key={work.id} className="panel tile">
      <button type="button" className="tile-open" onClick={() => onOpen(work.id)}>
        <div className={`tile-art ${work.art}`}>
          <Thumbnail work={work}/>
          {unread.has(work.id) && <span className="tile-news">{t('New from')} {t(unread.get(work.id))}</span>}
        </div>
        <div className="tile-copy">
          <div><h2>{t.preset(work.title)}</h2>{work.group && role !== 'child' && <small>{work.group === 'solo' ? t('Solo') : t('With parents')}</small>}<small className="sr-only">{[...new Set(work.events.map(event => t(roles[event.actor])))].join(', ')} · {work.events.length} {work.events.length === 1 ? t('entry') : t('entries')}</small></div>
          <span className="draw-link"><PencilLine size={19}/>{t('Draw')}</span>
        </div>
      </button>
    </article>)}</div>
  </section>;
}
