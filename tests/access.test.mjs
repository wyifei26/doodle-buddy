import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAccess } from '../server/access.mjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'doodle-access-'));
  const password = process.env.DOODLE_PARENT_PASSWORD;
  delete process.env.DOODLE_PARENT_PASSWORD;
  t.after(() => {
    if (password !== undefined) process.env.DOODLE_PARENT_PASSWORD = password;
    rmSync(directory, { recursive: true, force: true });
  });
  return directory;
}

function device(role) {
  const headers = { host: 'localhost:4173', 'x-doodle-role': role };
  const request = { method: 'POST', headers, socket: { remoteAddress: '127.0.0.1' } };
  const response = { setHeader(key, value) {
    assert.equal(key, 'Set-Cookie');
    assert.match(value, /HttpOnly; SameSite=Strict/);
    headers.cookie = value.split(';')[0];
  } };
  return {
    request, headers,
    async login(access, password) {
      const result = await access.handle(request, response, '/api/login', { password });
      if (result.tab) headers['x-parent-tab'] = result.tab;
    },
    call(access, path) { return access.handle(request, response, path, {}); },
  };
}

test('A parent sets up locally once. Only a password hash persists between processes', async t => {
  const directory = fixture(t);
  assert.throws(() => createAccess(directory, false), /DOODLE_PARENT_PASSWORD/);
  const access = createAccess(directory, true);
  const parent = device('mom');
  const password = 'a private test password';
  parent.headers.host = 'remote.example';
  await assert.rejects(parent.login(access, password), { status: 403 });
  parent.headers.host = 'localhost';
  await assert.rejects(parent.login(access, 'short'), { status: 400 });
  await parent.login(access, password);
  const saved = readFileSync(join(directory, 'parent.json'), 'utf8');
  assert.ok(!saved.includes(password));
  const restarted = createAccess(directory, false);
  assert.throws(() => restarted.requireSession(parent.request, 'mom'), { status: 401 });
  await assert.rejects(parent.login(restarted, 'different password'), { status: 401 });
  await parent.login(restarted, password);
  restarted.requireSession(parent.request, 'dad');
  delete parent.headers['x-parent-tab'];
  assert.throws(() => restarted.requireSession(parent.request, 'mom'), { status: 401 });
});

test('Pairing codes expire, are single use and have an attempt limit. Sessions expire too', async t => {
  const directory = fixture(t);
  const access = createAccess(directory, true);
  const parent = device('mom');
  const child = device('child');
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await parent.login(access, 'family test password');
  const first = parent.call(access, '/api/pair');
  now = first.until;
  await assert.rejects(child.login(access, first.code), { status: 401 });
  const second = parent.call(access, '/api/pair');
  for (let i = 0; i < 5; i++) await assert.rejects(child.login(access, '000000'), { status: 401 });
  await assert.rejects(child.login(access, second.code), { status: 401 });
  const last = parent.call(access, '/api/pair');
  await child.login(access, last.code);
  await assert.rejects(child.login(access, last.code), { status: 401 });
  access.requireSession(child.request, 'child');
  assert.throws(() => access.requireSession(child.request, 'dad'), { status: 401 });
  now += 8 * 60 * 60 * 1000;
  assert.throws(() => access.requireSession(parent.request, 'mom'), { status: 401 });
  access.requireSession(child.request, 'child');
  now += 7 * 24 * 60 * 60 * 1000;
  assert.throws(() => access.requireSession(child.request, 'child'), { status: 401 });
});
