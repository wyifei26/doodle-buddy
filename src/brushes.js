// Brushes sample distance along the path, independent of the device's pointer
// event rate. Only the live gesture needs a cursor. Saved strokes are plain data.
const circle = Math.PI * 2;
const tips = new Map();
const tipSize = 96;

function disk(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, circle);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Cache small pigment masks, never whole drawings. The grain is seeded so a
// saved image and a replay have the same texture as the ink under the pen.
function tip(brush, color) {
  const key = brush + color;
  if (tips.has(key)) return tips.get(key);
  const tile = document.createElement('canvas');
  tile.width = tile.height = tipSize;
  const ctx = tile.getContext('2d');
  const r = tipSize / 2;
  if (brush === 'crayon' || brush === 'pencil') {
    const pencil = brush === 'pencil';
    const pixels = ctx.createImageData(tipSize, tipSize);
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    let seed = 1927;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    const grain = pencil ? 4 : 6;
    for (let y = 0; y < tipSize; y += grain) {
      for (let x = 0; x < tipSize; x += grain) {
        const d = Math.hypot(x + grain / 2 - r, y + grain / 2 - r) / r;
        if (d >= 1) continue;
        const alpha = (pencil ? 0.13 + random() * 0.35 : random() > 0.62 ? 0.74 : 0.028)
          * Math.min(1, (1 - d) * (pencil ? 1.7 : 3.5));
        for (let dy = 0; dy < grain; dy++) for (let dx = 0; dx < grain; dx++) {
          const i = ((y + dy) * tipSize + x + dx) * 4;
          pixels.data.set(rgb, i);
          pixels.data[i + 3] = alpha * (128 + 127 * random());
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
  } else {
    const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
    const stops = brush === 'glow'
      ? [[0, '#fffffffa'], [0.13, '#ffffffed'], [0.19, color + 'd4'], [0.36, color + '58'], [0.67, color + '12'], [1, color + '00']]
      : [[0, color + '13'], [0.58, color + '0f'], [0.84, color + '0b'], [0.92, color + '0c'], [1, color + '00']];
    for (const [offset, shade] of stops) gradient.addColorStop(offset, shade);
    disk(ctx, r, r, r, gradient);
  }
  if (tips.size >= 64) tips.delete(tips.keys().next().value);
  tips.set(key, tile);
  return tile;
}

function star(ctx, x, y, radius, color, rotation, tips = 5) {
  ctx.beginPath();
  for (let i = 0; i < tips * 2; i++) {
    const angle = i * Math.PI / tips - Math.PI / 2 + rotation;
    const length = i % 2 ? radius * (tips === 4 ? 0.32 : 0.52) : radius;
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = radius * 0.15;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
}

function bubble(ctx, x, y, r, color) {
  const shine = ctx.createRadialGradient(x - r * .3, y - r * .4, 0, x, y, r);
  shine.addColorStop(0, '#ffffffa0');
  shine.addColorStop(.54, color + '12');
  shine.addColorStop(.86, color + '58');
  shine.addColorStop(1, color + '94');
  disk(ctx, x, y, r, shine);
  ctx.lineWidth = Math.max(.85, r * .09);
  ctx.strokeStyle = color + 'dd';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * .68, Math.PI * 1.11, Math.PI * 1.44);
  ctx.strokeStyle = 'white';
  ctx.lineWidth = r * .19;
  ctx.lineCap = 'round';
  ctx.stroke();
  disk(ctx, x + .37 * r, y + .42 * r, r * .13, '#ffffffda');
}

function hue(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const top = Math.max(r, g, b);
  const range = top - Math.min(r, g, b);
  if (!range) return 0;
  return 60 * (top === r ? (g - b) / range : top === g ? 2 + (b - r) / range : 4 + (r - g) / range);
}

function makeDab(ctx, { brush, width: w, color }) {
  if (brush === 'stars') {
    const r = Math.max(w * .97, 5);
    return { step: 2.25 * r, draw(x, y, i) {
      star(ctx, x, y, r * (i % 2 ? .69 : 1), color, Math.sin(i * 3.7) * .38);
      if (i % 2 === 0) star(ctx, x + r, y - r, r * .38, '#ffb62d', 0, 4);
    } };
  }
  if (brush === 'bubbles') {
    const r = Math.max(w * 1.2, 6);
    return { step: r * 2.14, draw(x, y, i) {
      bubble(ctx, x, y, r * (.84 + .16 * Math.cos(i * 2.4)), color);
      if (i % 3 === 1) bubble(ctx, x + r * .7, y - r * .93, r * .31, color);
    } };
  }
  if (brush === 'rainbow') {
    const start = hue(color);
    const step = Math.max(.75, w * .15);
    return { step, draw(x, y, i) {
      disk(ctx, x, y, w * .64, `hsl(${start + i * step * 1.65} 84% 61%)`);
    } };
  }
  if (brush === 'marker') {
    return { step: Math.max(.65, w * .11), draw(x, y) {
      ctx.beginPath();
      ctx.ellipse(x, y, w * .99, w * .28, -.82, 0, circle);
      ctx.fillStyle = color + '86';
      ctx.fill();
    } };
  }
  const mask = tip(brush, color);
  const diameter = w * ({ crayon: 1.55, wash: 2.5, pencil: .68, glow: 3.9 }[brush]);
  const spacing = brush === 'glow' ? .0625 : brush === 'wash' ? .078 : .155;
  return { step: Math.max(.65, diameter * spacing), draw(x, y, i) {
    const d = brush === 'wash' ? diameter * (1 + .11 * Math.sin(.21 * i) + .05 * Math.cos(.67 * i)) : diameter;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(i * 2.399963);
    ctx.drawImage(mask, -d / 2, -d / 2, d, d);
    ctx.restore();
  } };
}

export function paintMaterial(ctx, stroke, from, live, cursor) {
  const { points } = stroke;
  ctx.save();
  const { draw, step } = makeDab(ctx, stroke);
  if (!cursor.last) {
    cursor.last = points[0];
    cursor.index = 0;
    cursor.gap = step;
    draw(...points[0], cursor.index++);
  }
  function line(x, y) {
    const [x0, y0] = cursor.last;
    const dx = x - x0, dy = y - y0;
    const distance = Math.hypot(dx, dy);
    if (!distance) return;
    for (; cursor.gap <= distance; cursor.gap += step) {
      const t = cursor.gap / distance;
      draw(x0 + t * dx, y0 + t * dy, cursor.index++);
    }
    cursor.gap -= distance;
    cursor.last = [x, y];
  }
  // Subdivide the same midpoint quadratics as the round pen. Carry spacing
  // across all samples, including touch events delivered in batches.
  for (let i = from; i < points.length - 1; i++) {
    const [ax, ay] = cursor.last;
    const [cx, cy] = points[i], [nx, ny] = points[i + 1];
    const bx = (cx + nx) / 2, by = (cy + ny) / 2;
    const count = Math.max(1, Math.ceil(Math.sqrt(Math.hypot(ax - 2 * cx + bx, ay - 2 * cy + by))));
    for (let j = 1; j <= count; j++) {
      const t = j / count, u = 1 - t;
      line(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by);
    }
  }
  if (!live) line(...points.at(-1));
  ctx.restore();
}
