import { useState } from 'react';
import { Palette, ShieldCheck, UserRound } from 'lucide-react';
import { api } from './api.js';

export function Preferences({ settings, role, cloud, onLock, onDirty, onSave }) {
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
