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
  const actions = useRef([]);
  function track(action) {
    if (work.group && role === 'child') actions.current.push(action);
  }
  const mounted = useRef(true);
  const [state, setState] = useState('idle');
  const [problem, setProblem] = useState(null);

  function flush() {
    clearTimeout(timer.current);
    timer.current = null;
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
          });
          if (!mounted.current) return;
          actions.current.splice(0, batch.length);
          const switched = previous.draft && previous.draft.actor !== role;
          base.current = { ...previous, revision, draft: { ...snapshot, actor: role, traceLength },
            ...(switched && { layers: previous.draft.layers, preview: null }) };
          onUpdate({ id: work.id, revision, draft: base.current.draft, layers: base.current.layers, preview: base.current.preview });
          if (latest.current === snapshot) latest.current = null;
        }
        setState('idle');
        return base.current;
      } catch (error) {
        setProblem(error);
        setState('error');
        throw error;
      } finally { writing.current = null; }
    })();
    return writing.current;
  }

  function schedule(layers) {
    if (!writing.current && !actions.current.length && layers === canvasLayers(base.current)) {
      clearTimeout(timer.current);
      timer.current = null;
      latest.current = null;
      setState('idle');
      setProblem(null);
      return;
    }
    latest.current = { layers, key: newId() };
    if (problem?.status === 409) return;
    setState('saving');
    // Bound the wait even if the artist keeps making quick strokes.
    if (!writing.current && !timer.current) timer.current = setTimeout(() => flush().catch(() => {}), 320);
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
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  return { track, schedule, flush, acknowledge, state, problem };
}
