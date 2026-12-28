import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { newId } from './shared.js';

export const canvasLayers = work => work.draft?.layers ?? work.layers;

// Keep a single writer and at most one superseding snapshot. The acknowledged
// version, not a live prop, is the precondition for both drafts and final saves.
export function useDraft({ work, role, trace, traceOffset, locked, onUpdate, onRemote }) {
  const base = useRef(work);
  const latest = useRef(null);
  const writing = useRef(null);
  const timer = useRef(null);
  const pendingSince = useRef(null);
  const gesture = useRef(null);
  const actions = useRef([]);
  function track(action) {
    if (work.group && role === 'child') actions.current.push(action);
  }
  const mounted = useRef(true);
  const [state, setState] = useState('idle');
  const [problem, setProblem] = useState(null);

  function resetAutosave() {
    clearTimeout(timer.current);
    timer.current = null;
    pendingSince.current = null;
  }

  function queueAutosave() {
    clearTimeout(timer.current);
    const now = performance.now();
    pendingSince.current ??= now;
    // Take a checkpoint between strokes even during long drawing sessions.
    const delay = Math.min(900, Math.max(0, pendingSince.current + 5000 - now));
    timer.current = setTimeout(() => flush().catch(() => {}), delay);
  }

  function setDrawing(active) {
    if (active) {
      gesture.current = {};
      clearTimeout(timer.current);
      timer.current = null;
    } else {
      gesture.current?.resume?.();
      gesture.current = null;
      // Also resume after a canceled stroke or an unmoved sticker.
      if (pendingSince.current !== null) queueAutosave();
    }
  }

  function flush() {
    resetAutosave();
    if (writing.current) return writing.current;
    if (!latest.current) return Promise.resolve(base.current);
    setProblem(null);
    setState('saving');
    writing.current = (async () => {
      try {
        while (latest.current && mounted.current) {
          const snapshot = latest.current;
          const previous = base.current;
          const batch = actions.current.slice();
          const { revision, traceLength } = await api(role, '/api/works/' + work.id + '/draft', {
            ...snapshot, actions: batch, revision: previous.revision, traceOffset: traceOffset.current, trace: trace.current.filter(item => item.kind !== 'note'),
          }).finally(() => {
            // A request may finish after the next pointer-down. Keep both
            // success and error UI changes out of the active gesture.
            if (gesture.current) return new Promise(resolve => { gesture.current.resume = resolve; });
          });
          if (!mounted.current) return;
          actions.current.splice(0, batch.length);
          const switched = previous.draft && previous.draft.actor !== role;
          base.current = { ...previous, revision, draft: { ...snapshot, actor: role, traceLength },
            ...(switched && { layers: previous.draft.layers, preview: null }) };
          onUpdate({ id: work.id, revision, draft: base.current.draft, layers: base.current.layers, preview: base.current.preview });
          if (latest.current === snapshot) latest.current = null;
          // New edits have their own debounce unless an explicit flush is waiting.
          if (timer.current !== null) return base.current;
        }
        setState('idle');
        return base.current;
      } catch (error) {
        resetAutosave();
        setProblem(error);
        setState('error');
        throw error;
      } finally { writing.current = null; }
    })();
    return writing.current;
  }

  function schedule(layers) {
    if (!writing.current && !actions.current.length && layers === canvasLayers(base.current)) {
      resetAutosave();
      latest.current = null;
      setState('idle');
      setProblem(null);
      return;
    }
    latest.current = { layers, key: newId() };
    if (problem?.status === 409) return;
    setState('saving');
    queueAutosave();
  }

  function acknowledge(next) {
    base.current = next;
    latest.current = null;
    setProblem(null);
    setState('idle');
  }

  useEffect(() => {
    if (locked || latest.current || work.revision <= base.current.revision) return;
    acknowledge(work);
    onRemote(work);
  }, [work, locked, state, onRemote]);

  useEffect(() => {
    mounted.current = true;
    const hide = () => { if (document.hidden && latest.current) flush().catch(() => {}); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      mounted.current = false;
      gesture.current?.resume?.();
      gesture.current = null;
      resetAutosave();
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  return { track, setDrawing, schedule, flush, acknowledge, state, problem };
}
