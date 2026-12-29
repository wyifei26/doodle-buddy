import { useTranslation } from './display.js';
import { useEffect, useRef, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { api } from './api.js';

export function PairDevice({ role, disabled }) {
  const t = useTranslation();
  const dialog = useRef(null);
  const [pairing, setPairing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revoked, setRevoked] = useState(false);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!open || busy) return;
    let timer;
    let disposed = false;
    async function check() {
      try {
        const status = await api(role, '/api/pair');
        if (disposed) return;
        setCount(status.active);
        if (pairing && pairing.until !== status.until) setPairing(null);
      } catch {
        if (!disposed) setCount(null);
      }
      if (!disposed) timer = setTimeout(check, 3000);
    }
    check();
    return () => { disposed = true; clearTimeout(timer); };
  }, [open, busy, pairing, role]);

  async function change(revoke) {
    if (revoke && !window.confirm(t('Disconnect all artist devices? Wait for drawings to autosave first.'))) return;
    setBusy(true); setError(''); setRevoked(false);
    try {
      const result = await api(role, revoke ? '/api/unpair' : '/api/pair', {});
      setPairing(revoke ? null : result);
      setRevoked(revoke);
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }
  const url = new URL('/child/', location.origin);
  return <>
    <button disabled={disabled} onClick={() => { setOpen(true); dialog.current.showModal(); }}><Link2/>{t('Pair device')}</button>
    <dialog className="pair" ref={dialog} aria-labelledby="pair-title" onClose={() => { setOpen(false); setCount(null); setPairing(null); setError(''); setRevoked(false); }}>
      <div className="section-title"><h2 id="pair-title">{t("Pair an artist's device")}</h2>
        <button aria-label={t('Close pairing')} onClick={() => dialog.current.close()}><X size={20}/></button>
      </div>
      <p>{t("Open the artist studio on your child's device and enter a one-time code.")}</p>
      <strong>{url.href}</strong>
      {['127.0.0.1', 'localhost'].includes(url.hostname) && <small>{t('This address only works on this computer. Use a shared HTTPS address for another device.')}</small>}
      {pairing && <div role="status">
        <output>{pairing.code}</output>
        <small>{t('Valid once, until')} {new Date(pairing.until).toLocaleTimeString(t.locale)}{t('. A new code cancels the previous one.')}</small>
      </div>}
      {count !== null && <small role="status">{revoked && count === 0 ? t('All artist devices disconnected.') : t.zh ? `已配对设备数：${count}` : `Paired artist sessions: ${count}`}</small>}
      {error && <p role="alert" className="error">{t(error)}</p>}
      <button className="primary" disabled={busy} onClick={() => change(false)}>{pairing ? t('Get a new code') : t('Get pairing code')}</button>
      <button disabled={busy} onClick={() => change(true)}>{t('Disconnect all artist devices')}</button>
    </dialog>
  </>;
}
