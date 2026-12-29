import { memo, useLayoutEffect, useRef } from 'react';
import { H, W } from './shared.js';
import { paintInk, paintStroke } from './canvas.js';
import { partialStroke } from './replay.js';

// Read-only art for the pin picker and the player. During playback keep a
// raster of the finished prefix. Only the current stroke changes per frame.
const InkFrame = memo(function InkFrame({ strokes, count = strokes.length, progress = 0 }) {
  const ref = useRef(null);
  const cache = useRef(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (count === strokes.length) {
      paintInk(canvas, strokes);
      cache.current = null;
      return;
    }
    let ink = cache.current;
    if (!ink || ink.strokes !== strokes || count < ink.count) {
      const base = Object.assign(document.createElement('canvas'), { width: W, height: H });
      cache.current = ink = { strokes, base, count: 0 };
    }
    while (ink.count < count) paintStroke(ink.base.getContext('2d'), strokes[ink.count++]);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(ink.base, 0, 0);
    if (progress > 0) paintStroke(ctx, partialStroke(strokes[count], progress));
  }, [strokes, count, progress]);
  return <canvas ref={ref} width={W} height={H}/>;
});

export function Artwork({ layers, preview }) {
  return <div className="artwork" aria-hidden="true">
    {layers ? layers.map(layer => {
      if (layer.visible === false) return null;
      if (layer.type === 'ink') return <InkFrame key={layer.id} strokes={layer.strokes} count={layer.count} progress={layer.progress}/>;
      return <img key={layer.id} src={layer.src} alt="" draggable="false" style={{
        left: `${layer.x / W * 100}%`, top: `${layer.y / H * 100}%`, width: `${layer.w / W * 100}%`,
        transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
      }}/>;
    }) : preview && <img className="artwork-preview" src={preview} alt="" draggable="false"/>}
  </div>;
}
