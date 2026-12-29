import { brushes, H, W } from './shared.js';
import { paintMaterial } from './brushes.js';

const images = new Map();
export function loadImage(src) {
  if (!images.has(src)) {
    const image = new Image();
    const promise = new Promise((resolve, reject) => {
      image.onload = () => resolve(image);
      image.onerror = () => { images.delete(src); reject(new Error('A sticker could not load. Try again.')); };
    });
    images.set(src, { image, promise });
    image.src = src;
  }
  return images.get(src).promise;
}

function midpoint(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }

// Live ink and saved previews follow the same midpoint Bézier path.
// While dragging, leave the last half segment open until the next sample.
export function paintStroke(context, stroke, from = 0, live = false, cursor = {}) {
  const points = stroke.points;
  if (!points.length) return;
  if (stroke.tool !== 'erase' && stroke.brush !== 'pen' && Object.hasOwn(brushes, stroke.brush)) {
    paintMaterial(context, stroke, from, live, cursor);
    // Finish the bright centre as one continuous line over the soft glow.
    if (stroke.brush !== 'glow' || live) return;
    stroke = { ...stroke, color: '#fffaff', width: Math.max(1, stroke.width * .33) };
    from = 0;
  }
  context.globalCompositeOperation = stroke.tool === 'erase' ? 'destination-out' : 'source-over';
  context.strokeStyle = context.fillStyle = stroke.color;
  context.lineWidth = stroke.width;
  context.lineCap = context.lineJoin = 'round';
  context.beginPath();
  const [startX, startY] = points[0];
  if (from === 0 && points.length === 1) {
    context.arc(startX, startY, stroke.width / 2, 0, Math.PI * 2);
    context.fill();
  } else {
    context.moveTo(...(from ? midpoint(points[from - 1], points[from]) : points[0]));
    for (let index = from; index < points.length - 1; index++) {
      context.quadraticCurveTo(...points[index], ...midpoint(points[index], points[index + 1]));
    }
    if (!live) context.lineTo(...points.at(-1));
    context.stroke();
  }
  context.globalCompositeOperation = 'source-over';
}

export function paintInk(canvas, strokes) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, W, H);
  strokes.forEach(stroke => paintStroke(context, stroke));
}

export async function makePreview(layers) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const scratch = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, W, H);
  for (const layer of layers) {
    if (!layer.visible) continue;
    if (layer.type === 'ink') {
      paintInk(scratch, layer.strokes);
      context.drawImage(scratch, 0, 0);
    } else {
      const image = await loadImage(layer.src);
      const height = layer.w * image.naturalHeight / image.naturalWidth;
      context.save();
      context.translate(layer.x, layer.y);
      context.rotate(layer.rotation * Math.PI / 180);
      context.drawImage(image, -layer.w / 2, -height / 2, layer.w, height);
      context.restore();
    }
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create a preview.')), 'image/png'));
}
