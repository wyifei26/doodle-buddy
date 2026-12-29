import { useSyncExternalStore } from 'react';
import { firstStory, themes } from './shared.js';
import messages from './zh.json';

const key = 'doodle-display-v1';
export const defaults = { language: 'zh', ui: 100, font: 100 };
export const limits = { ui: [90, 110], font: [90, 130] };
const listeners = new Set();
const title = document.title.split(' · ')[1];

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    const value = { ...defaults };
    if (saved?.language === 'en') value.language = 'en';
    for (const [name, [min, max]] of Object.entries(limits)) {
      const n = saved?.[name];
      if (Number.isInteger(n) && n % 10 === 0 && n >= min && n <= max) value[name] = n;
    }
    return value;
  } catch { return defaults; }
}

const en = Object.assign(text => text, { zh: false, locale: 'en-US' });
const zh = Object.assign(text => {
  if (Object.hasOwn(messages, text)) return messages[text];
  return typeof text === 'string' ? text.replace(/^Brush layer (\d+)$/, '画笔图层 $1') : text;
}, { zh: true, locale: 'zh-CN' });

// Only localize known presets when showing stored family content.
const presets = new Set([
  ...themes.flatMap(theme => [theme.title, theme.starter]),
  'My First Drawing', 'Draw a new friend for the cabin in the woods!',
  firstStory,
  'Draw anything you can imagine!',
]);
function preset(text, translate) {
  // Match older built-in wording without changing a family's own punctuation.
  const key = typeof text === 'string' ? text.replaceAll('\u2019', "'") : text;
  return presets.has(key) ? translate(key) : text;
}
en.preset = text => preset(text, en);
zh.preset = text => preset(text, zh);

let display;
function apply(next) {
  display = next;
  const t = translation();
  const root = document.documentElement;
  root.lang = t.locale;
  document.title = 'Doodle Buddy · ' + t(title);
  root.style.setProperty('--ui', next.ui / 100);
  root.style.setProperty('--font', next.font / 100);
  for (const notify of listeners) notify();
}

export function updateDisplay(patch) {
  const next = { ...display, ...patch };
  try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep in-memory settings. */ }
  apply(next);
}

function subscribe(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
function translation() { return display.language === 'en' ? en : zh; }
export function useTranslation() { return useSyncExternalStore(subscribe, translation); }
export function useDisplay() { return useSyncExternalStore(subscribe, () => display); }

apply(read());
window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) apply(read());
});
window.addEventListener('pageshow', event => {
  if (event.persisted) apply(read());
});
