import { useTranslation } from './display.js';
import { memo, useLayoutEffect, useRef } from 'react';
import { H, W } from './shared.js';
import { paintInk, paintStroke } from './canvas.js';

const Ink = memo(function Ink({ layer, activeRef }) {
  const canvas = useRef(null);
  useLayoutEffect(() => {
    const node = canvas.current;
    if (node.finishedStroke !== layer.strokes.at(-1) || !node.finishedStroke) paintInk(node, layer.strokes);
    node.finishedStroke = null;
  }, [layer.strokes]);
  return <canvas ref={node => { canvas.current = node; if (activeRef) activeRef.current = node; }} width={W} height={H}/>;
});

export function Drawing({ layers, selected, mode, style, locked, onSelect, onStroke, onMove, onActive, commitActive, separateInk, onProtected }) {
  const t = useTranslation();
  const board = useRef(null);
  const activeInk = useRef(null);
  const gesture = useRef(null);
  const layer = layers.find(item => item.id === selected && item.visible);
  const clamp = (val, max) => Math.max(0, Math.min(max, val));
  const point = (event, rect = board.current.getBoundingClientRect()) => {
    return [clamp((event.clientX - rect.left) * W / rect.width, W), clamp((event.clientY - rect.top) * H / rect.height, H)];
  };

  function start(event) {
    if (locked || gesture.current || event.button !== 0) return;
    const start = point(event);
    if (mode === 'free' && layer?.type === 'ink' && activeInk.current) {
      if (separateInk && style.tool === 'erase') return onProtected();
      if (!separateInk && layer.strokes.length >= 500) return onStroke(layer.id, null);
      const stroke = { ...style, points: [start] };
      const cursor = {};
      const context = activeInk.current.getContext('2d');
      paintStroke(context, stroke, 0, true, cursor);
      gesture.current = { pointer: event.pointerId, type: 'ink', began: performance.now(), layer, canvas: activeInk.current, context, stroke, cursor, separateInk };
    } else if (mode === 'ai') {
      const element = event.target.closest('[data-sticker]');
      if (!element) return;
      const sticker = layers.find(item => item.id === element.dataset.sticker);
      if (!sticker) return;
      onSelect(sticker.id);
      gesture.current = { pointer: event.pointerId, type: 'sticker', element, sticker, start, x: sticker.x, y: sticker.y };
    } else return;
    onActive(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    const rect = board.current.getBoundingClientRect();
    const next = point(event, rect);
    if (current.type === 'ink') {
      const points = current.stroke.points;
      const samples = event.nativeEvent.getCoalescedEvents?.();
      const from = points.length - 1;
      const append = sample => {
        const [x, y] = sample;
        if (points.length >= 2000 || Math.hypot(x - points.at(-1)[0], y - points.at(-1)[1]) < 1) return;
        points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
      };
      for (const sample of samples || []) append(point(sample, rect));
      append(next);
      if (points.length > from + 1) paintStroke(current.context, current.stroke, from, true, current.cursor);
    } else {
      current.x = clamp(current.sticker.x + next[0] - current.start[0], W);
      current.y = clamp(current.sticker.y + next[1] - current.start[1], H);
      Object.assign(current.element.style, { left: `${current.x / W * 100}%`, top: `${current.y / H * 100}%` });
    }
  }

  function finish(event, cancel = false) {
    const current = gesture.current;
    if (!current || (event && current.pointer !== event.pointerId)) return;
    if (!cancel && event) move(event);
    gesture.current = null;
    onActive(false);
    if (current.type === 'ink') {
      // A new artist's first stroke is previewed immediately, but committed
      // onto their own layer. A cancelled gesture adds no empty layers.
      if (cancel || current.separateInk) paintInk(current.canvas, current.layer.strokes);
      if (!cancel) {
        const last = current.stroke.points.length - 1;
        if (!current.separateInk) {
          if (last || current.stroke.brush === 'glow' && current.stroke.tool === 'pen') {
            paintStroke(current.context, current.stroke, last, false, current.cursor);
          }
          current.canvas.finishedStroke = current.stroke;
        }
        onStroke(current.layer.id, current.stroke, performance.now() - current.began, current.separateInk);
      }
    } else if (cancel) {
      Object.assign(current.element.style, { left: `${current.sticker.x / W * 100}%`, top: `${current.sticker.y / H * 100}%` });
    } else if (current.x !== current.sticker.x || current.y !== current.sticker.y) onMove(current.sticker.id, { x: current.x, y: current.y });
  }

  useLayoutEffect(() => { commitActive.current = finish; return () => { commitActive.current = null; }; });
  return <div ref={board} data-testid="drawing" aria-label={t('Shared canvas')} className={`drawing ${mode || ''}`} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}>
    {layers.filter(item => item.visible).map(item => item.type === 'ink'
      ? <Ink key={item.id} layer={item} activeRef={item.id === selected ? activeInk : null}/>
      : <img key={item.id} data-sticker={item.id} className={mode === 'ai' && item.id === selected ? 'selectedSticker' : ''} src={item.src} alt={t(item.name)} draggable="false" style={{ left: `${item.x / W * 100}%`, top: `${item.y / H * 100}%`, width: `${item.w / W * 100}%`, transform: `translate(-50%, -50%) rotate(${item.rotation}deg)` }}/>) }
    {!layers.some(item => item.visible && (item.type === 'sticker' || item.strokes.length)) && <span className="paper-mark" aria-hidden="true">·</span>}
  </div>;
}
