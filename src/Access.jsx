import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { api, pages } from './api.js';
import './access.css';

export function StudioAccess({ studio, children }) {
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
  if (!status) return <main>{error ? <p role="alert">{error} <button onClick={() => location.reload()}>Reload</button></p> : <p role="status">Opening your studio…</p>}</main>;

  const setup = !child && status.setup;
  return <main className="entry">
    <a href="../"><ArrowLeft size={18}/> Doodle Buddy</a>
    <section className="panel">
      <div className={'story-art ' + studio}/>
      <form onSubmit={submit}>
        <h1>{child ? 'Artist studio' : 'Parent studio'}</h1>
        <p>{child ? 'Ask a parent for a code. They can find it under Pair device in the parent studio.' :
          setup ? 'Create a password for Mom and Dad. Use at least 12 characters and keep it private.' :
          'Sign in to start an activity or pair your child’s device.'}</p>
        <label>{child ? 'Pairing code' : setup ? 'Create parent password' : 'Parent password'}
          <input name="password" required type={child ? 'text' : 'password'} minLength={child ? 6 : 12}
            maxLength={child ? 6 : 256} pattern={child ? '[0-9]{6}' : undefined} inputMode={child ? 'numeric' : undefined}
            autoComplete={child ? 'one-time-code' : setup ? 'new-password' : 'current-password'} placeholder={child ? '6 digits' : undefined}/>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="primary">{child ? 'Start drawing' : setup ? 'Create password' : 'Sign in'} <ArrowRight size={20}/></button>
      </form>
    </section>
  </main>;
}
