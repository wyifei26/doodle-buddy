import { englishDefaults } from '../src/legacy.js';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seed } from '../src/family.js';
export * from '../src/family.js';

export function createStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'family.json');
  const persist = (value) => {
    writeFileSync(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
  };
  let state;
  try { state = englishDefaults(JSON.parse(readFileSync(path, 'utf8'))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; state = seed(); persist(state); }
  const blobs = join(directory, 'media');
  mkdirSync(blobs, { recursive: true, mode: 0o700 });
  return {
    get state() { return state; },
    change(edit) { const next = structuredClone(state); const result = edit(next); persist(next); state = next; return result; },
    media(id) { return join(blobs, id); },
  };
}
