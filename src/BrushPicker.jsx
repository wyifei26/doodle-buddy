import { useLayoutEffect, useRef } from 'react';
import { Check, Grid2X2 } from 'lucide-react';
import { brushes } from './shared.js';
import { paintStroke } from './canvas.js';
import { useTranslation } from './display.js';

const samples = Array.from({ length: 81 }, (_, i) => [
  15 + i * 1.22, 21 - 8 * Math.sin(i / 80 * Math.PI * 2.46),
]);

function Swatch({ name, style, onPick, compact }) {
  const t = useTranslation();
  const ref = useRef(null);
  const active = style.tool === 'pen' && style.brush === name;
  let label = t(brushes[name]);
  if (!t.zh && name === 'wash') label = compact ? 'Wash' : <>Water<wbr/>color</>;
  if (!t.zh && compact && name === 'rainbow') label = 'Rainbow';
  const { color, width } = style;
  useLayoutEffect(() => {
    const ctx = ref.current.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 128, 42);
    // Compress the size range so even the broadest preview fits its tile.
    const size = (4 + Math.sqrt(width) * 1.55) * (['glow', 'bubbles', 'wash'].includes(name) ? .76 : 1);
    paintStroke(ctx, { tool: 'pen', brush: name, color, width: size, points: samples });
  }, [name, color, width]);
  return <button type="button" className="brush-swatch" aria-pressed={active} aria-label={t(brushes[name])}
    title={t(brushes[name])} onClick={() => onPick(name)}>
    <canvas ref={ref} className={color === '#ffffff' ? 'on-dark' : ''} width="256" height="84" aria-hidden="true"/>
    <span>{label}</span>{active && <Check size={13} aria-hidden="true"/>}
  </button>;
}

export function BrushPicker({ style, onPick, onMore }) {
  const t = useTranslation();
  const quick = ['pen', 'crayon', 'wash', 'stars'];
  if (!quick.includes(style.brush)) quick[3] = style.brush;
  return <div className={onMore ? 'brush-strip' : 'brush-library'} role="group" aria-label={t('Brush styles')}>
    {(onMore ? quick : Object.keys(brushes)).map(name => <Swatch key={name} name={name} style={style} onPick={onPick} compact={Boolean(onMore)}/>)}
    {onMore && <button type="button" className="brush-more" aria-label={t('All brushes')} title={t('All brushes')} onClick={onMore}>
      <Grid2X2 size={19}/><span>{t('More')}</span>
    </button>}
  </div>;
}
