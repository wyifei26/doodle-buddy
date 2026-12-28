import { useTranslation } from './display.js';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2 } from 'lucide-react';

export function Voice({ blob, onChange, onLock, hint, label = 'Record a note' }) {
  const t = useTranslation();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const active = useRef(null);
  const stream = useRef(null);
  const timer = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(timer.current); stream.current?.getTracks().forEach(track => track.stop()); };
  }, []);
  useEffect(() => {
    if (!blob) return;
    const local = URL.createObjectURL(blob);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [blob]);

  async function start() {
    if (active.current || status) return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Recording is unavailable here. Type a message instead.');
      return;
    }
    onLock(true);
    setStatus('Waiting for permission…');
    try {
      const granted = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { granted.getTracks().forEach(track => track.stop()); return; }
      stream.current = granted;
      const recorder = new MediaRecorder(granted);
      active.current = recorder;
      const chunks = [];
      let failed = false;
      const finish = () => {
        clearTimeout(timer.current);
        granted.getTracks().forEach(track => track.stop());
        stream.current = active.current = null;
        if (!mounted.current) return;
        setStatus('');
        onLock(false);
      };
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => { failed = true; finish(); if (mounted.current) setError('Recording stopped. Try again or type a message.'); };
      recorder.onstop = () => {
        finish();
        if (!mounted.current || failed) return;
        if (chunks.length) onChange(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
        else setError('No sound recorded. Try again or type a message.');
      };
      recorder.start();
      setStatus('Recording');
      timer.current = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 60000);
    } catch (problem) {
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = active.current = null;
      if (!mounted.current) return;
      setStatus('');
      onLock(false);
      setError(problem.name === 'NotAllowedError' ? t('Microphone access denied. Allow it in your browser or type a message.') : t('Microphone unavailable. Try again or type a message.'));
    }
  }
  return <div className="voice">
    <div className="row">
      {status === 'Recording' ? <button type="button" className="recording" onClick={() => { if (active.current?.state === 'recording') active.current.stop(); }}><Square size={16}/> {t('Stop recording')}</button>
        : <button type="button" disabled={Boolean(status)} onClick={start}><Mic size={16}/> {t(status) || (blob ? t('Record again') : t(label))}</button>}
      {blob && !status && <button type="button" className="quiet" onClick={() => onChange(null)}>{t('Remove recording')}</button>}
    </div>
    <small>{status === 'Recording' ? t('Recording up to 60 seconds.') : hint || t('Tap to use the mic. Send only what you want to share with your family.')}</small>
    {error && <p className="error" role="alert">{t(error)}</p>}
    {blob && url && <audio aria-label={t('Play your recording')} controls src={url}/>}
  </div>;
}

export function Recorded({ src }) {
  const t = useTranslation();
  return src ? <div className="recorded"><small>{t('Voice note')}</small><audio aria-label={t('Voice note')} controls preload="metadata" src={src}/></div> : null;
}

export function Speak({ text, compact }) {
  const t = useTranslation();
  const [failed, setFailed] = useState(false);
  function speak() {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return setFailed(true);
    const voice = window.speechSynthesis.getVoices().find(item => item.localService && item.lang.split('-')[0] === t.locale.split('-')[0]);
    if (!voice) return setFailed(true);
    const message = new SpeechSynthesisUtterance(text);
    message.lang = voice.lang;
    message.voice = voice;
    message.rate = .84;
    message.onerror = event => { if (!['canceled', 'interrupted'].includes(event.error)) setFailed(true); };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(message);
    setFailed(false);
  }
  return <div className="read-aloud"><button type="button" aria-label={t('Read aloud')} onClick={speak}><Volume2 size={21}/>{!compact && t('Read aloud')}</button>{failed && <small role="status" className="error">{t('No English voice here. Ask someone to read it with you.')}</small>}</div>;
}
