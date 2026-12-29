import { DisplaySettings } from './DisplaySettings.jsx';
import { useTranslation } from './display.js';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { api, pages } from './api.js';
import './access.css';

export function StudioAccess({ studio, children }) {
  const t = useTranslation();
  const child = studio === 'child';
  const role = child ? 'child' : 'mom';
  const [status, setStatus] = useState(pages ? { active: true } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (pages) return;
    let current = true;
    function check() {
      api(role, '/api/session').then(value => {
        if (current) setStatus(value);
      }).catch(problem => { if (current) setError(problem.message); });
    }
    function expire() {
      setStatus({ active: false });
      setError('Your session ended. Please reconnect.');
    }
    function restore(event) { if (event.persisted) check(); }
    check();
    window.addEventListener('studio-expired', expire);
    window.addEventListener('pageshow', restore);
    return () => {
      current = false;
      window.removeEventListener('studio-expired', expire);
      window.removeEventListener('pageshow', restore);
    };
  }, [role]);

  async function submit(event) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setError(''); setBusy(true);
    try {
      const { tab } = await api(role, '/api/login', { password });
      if (!child) sessionStorage.setItem('doodle-parent-tab', tab);
      setStatus({ active: true });
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }

  if (status?.active) return children;
  if (!status) return <main>{error ? <p role="alert">{t(error)} <button onClick={() => location.reload()}>{t('Reload')}</button></p> : <p role="status">{t('Opening your studio…')}</p>}</main>;

  const setup = !child && status.setup;
  return <main className="entry">
    <DisplaySettings compact/>
    <a href="../"><ArrowLeft size={18}/> Doodle Buddy</a>
    <section className="panel">
      <div className={'story-art ' + studio}/>
      <form onSubmit={submit}>
        <h1>{child ? t('Artist studio') : t('Parent studio')}</h1>
        <p>{child ? t('Ask a parent for a code. They can find it under Pair device in the parent studio.') :
          setup ? t('Create a password for Mom and Dad. Use at least 12 characters and keep it private.') :
          t("Sign in to start an activity or pair your child's device.")}</p>
        <label>{child ? t('Pairing code') : setup ? t('Create parent password') : t('Parent password')}
          <input name="password" required type={child ? 'text' : 'password'} minLength={child ? 6 : 12}
            maxLength={child ? 6 : 256} pattern={child ? '[0-9]{6}' : undefined} inputMode={child ? 'numeric' : undefined}
            autoComplete={child ? 'one-time-code' : setup ? 'new-password' : 'current-password'} placeholder={child ? t('6 digits') : undefined}/>
        </label>
        {error && <p className="error" role="alert">{t(error)}</p>}
        <button type="submit" disabled={busy} className="primary">{child ? t('Start drawing') : setup ? t('Create password') : t('Sign in')} <ArrowRight size={20}/></button>
      </form>
    </section>
  </main>;
}
