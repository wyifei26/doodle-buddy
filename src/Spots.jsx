import { useState } from 'react';
import { Heart, MapPin, MessageCircleQuestion, Paintbrush, Lightbulb } from 'lucide-react';
import { useTranslation } from './display.js';
import { H, W, spotCues } from './shared.js';
import { Artwork } from './Artwork.jsx';

const cueIcons = { draw: Paintbrush, guess: MessageCircleQuestion, idea: Lightbulb };

export function suggestedSpot(layers) {
  let newest;
  for (const layer of layers) {
    if (!layer.visible || layer.type !== 'ink') continue;
    const stroke = layer.strokes.findLast(item => item.tool === 'pen' && item.points.length);
    if (stroke && (!newest || (stroke.order || 0) >= (newest.order || 0))) newest = stroke;
  }
  const [x, y] = newest?.points.at(-1) || [W / 2, H / 2];
  return { x: Math.round(x), y: Math.round(y) };
}

// The anchor is the exact drawing coordinate. Flip the label, not the anchor,
// near the edges. A marker is never part of the exported or editable artwork.
export function Spot({ spot, children }) {
  const horizontal = spot.x < W * .32 ? 'left' : spot.x > W * .68 ? 'right' : 'center';
  return <span className={`spot spot-${horizontal}${spot.y < H * .34 ? ' below' : ''}`}
    style={{ left: `${spot.x / W * 100}%`, top: `${spot.y / H * 100}%` }}>
    <span className="spot-ring"/>
    <span className="spot-tag">{children || <Heart aria-hidden="true" fill="currentColor"/>}</span>
  </span>;
}

export function SpotPicker({ layers, spot, onChange, disabled }) {
  const t = useTranslation();
  const clamp = (value, limit) => Math.min(limit, Math.max(0, Math.round(value)));
  function move(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    onChange({ ...spot, x: clamp((event.clientX - rect.left) * W / rect.width, W),
      y: clamp((event.clientY - rect.top) * H / rect.height, H) });
  }
  function key(event) {
    const offset = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (!offset) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 8;
    onChange({ ...spot, x: clamp(spot.x + offset[0] * step, W), y: clamp(spot.y + offset[1] * step, H) });
  }
  return <div className="spot-picker">
    <p><MapPin size={17}/>{t('Tap the picture or drag the heart.')}</p>
    <div className="art-frame">
      <Artwork layers={layers}/>
      <button type="button" className="spot-hit" aria-label={t('Choose a spot on the drawing.')} disabled={disabled}
        aria-describedby="spot-position" onKeyDown={key}
        onPointerDown={event => {
          if (disabled || !event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event);
        }}
        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event); }}
        onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event); }}/>
      <Spot spot={spot}/>
    </div>
    <small id="spot-position" className="sr-only" aria-live="polite">{t('Move the heart with the arrow keys.')} {spot.x}, {spot.y}</small>
  </div>;
}

export function SpotPrompts({ spot, onChange, disabled }) {
  const t = useTranslation();
  return <div className="spot-prompts" role="group" aria-label={t('Pick a question or invitation')}>
    {Object.entries(spotCues).map(([cue, label]) => {
      const Icon = cueIcons[cue];
      return <button type="button" key={cue} aria-pressed={spot.cue === cue} disabled={disabled}
        onClick={() => onChange({ ...spot, cue })}><Icon size={20}/>{t(label)}</button>;
    })}
  </div>;
}

export function SavedSpot({ spot, preview, layers }) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  return <details className="saved-spot" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><MapPin size={16}/>{spot.cue ? t(spotCues[spot.cue]) : t('See this spot')}</summary>
    {open && <div className="art-frame">
      <Artwork layers={preview ? null : layers} preview={preview}/><Spot spot={spot}/>
    </div>}
  </details>;
}
