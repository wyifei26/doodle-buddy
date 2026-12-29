import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pages = process.env.DOODLE_TEST_PAGES === '1';
const url = pages ? 'http://127.0.0.1:43174/doodle-buddy/' : 'http://127.0.0.1:43173';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.mjs', workers: 1,
  grep: pages ? /Display settings default|Drafts, stickers, voice comments|Material brushes|Creative relay/ : undefined,
  webServer: pages ? {
    timeout: 180000,
    command: 'npm run build:pages && vite preview --base=/doodle-buddy/ --outDir=dist-pages --host=127.0.0.1 --port=43174 --strictPort', url,
  } : {
    timeout: 180000,
    command: 'npm run build && npm start', url,
    env: { PORT: '43173', HOST: '127.0.0.1', OPENAI_API_KEY: '', DOODLE_PARENT_PASSWORD: 'isolated-test-family', DOODLE_DATA_DIR: mkdtempSync(join(tmpdir(), 'doodle-e2e-')) },
  },
  use: { baseURL: url, viewport: { width: 1280, height: 900 }, channel: process.env.DOODLE_BROWSER_CHANNEL || undefined, launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } },
});
