import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Problem, isRole } from './store.mjs';

const derive = promisify(scrypt);
const secret = () => randomBytes(32).toString('hex');
const minute = 60_000;
const lifetime = { parent: 8 * 60 * minute, child: 7 * 24 * 60 * minute };
const audience = role => role === 'child' ? 'child' : 'parent';

export function createAccess(directory, allowSetup) {
  const file = join(directory, 'parent.json');
  const password = process.env.DOODLE_PARENT_PASSWORD;
  let credentials = !password && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (password && (password.length < 12 || password.length > 256)) throw new Error('DOODLE_PARENT_PASSWORD must be 12 to 256 characters.');
  if (!credentials && !password && !allowSetup) {
    throw new Error('Set DOODLE_PARENT_PASSWORD or create a parent password with npm run dev on localhost first.');
  }

  const sessions = new Map();
  const failures = new Map();
  let pairing;
  function remove(token) {
    const session = sessions.get(token);
    sessions.delete(token);
    session?.streams.forEach(stream => stream.end('event: expired\ndata: expired\n\n'));
  }
  setInterval(() => {
    for (const [token, session] of sessions) if (session.until <= Date.now()) remove(token);
    for (const [ip, attempt] of failures) if (attempt.until <= Date.now()) failures.delete(ip);
  }, minute).unref();

  function cookie(req, type) {
    return req.headers.cookie?.split(/;\s*/).find(item => item.startsWith('doodle_' + type + '='))?.split('=')[1];
  }
  function setCookie(res, type, token) {
    const secure = process.env.DOODLE_SECURE_COOKIES === '1' ? '; Secure' : '';
    const age = token ? lifetime[type] / 1000 : 0;
    res.setHeader('Set-Cookie', `doodle_${type}=${token}; Max-Age=${age}; Path=/; HttpOnly; SameSite=Strict${secure}`);
  }
  function lookup(req, type) {
    const token = cookie(req, type);
    const session = sessions.get(token);
    if (session?.type !== type) return;
    if (session.until <= Date.now()) return remove(token);
    return session;
  }
  function requireSession(req, role) {
    if (!isRole(role)) throw new Problem(400, 'Choose a family member.');
    const session = lookup(req, audience(role));
    // A separate parent tab must unlock even on a browser paired with the child.
    if (!session || (session.type === 'parent' && session.tab !== req.headers['x-parent-tab'])) {
      throw new Problem(401, 'Please reconnect to your studio.');
    }
    return session;
  }

  async function login(req, res, role, value) {
    if (typeof value !== 'string' || !value || value.length > 256) throw new Problem(400, 'Check your sign-in details.');
    const type = audience(role);
    const key = type + ':' + req.socket.remoteAddress;
    let attempts = failures.get(key);
    if (!attempts || attempts.until <= Date.now()) {
      attempts = { count: 0, until: Date.now() + minute };
      failures.set(key, attempts);
    }
    if (++attempts.count > 8) throw new Problem(429, 'Too many attempts. Try again in a minute.');
    if (type === 'child') {
      if (!pairing || pairing.until <= Date.now() || ++pairing.tries > 5 || pairing.code !== value) {
        throw new Problem(401, 'Check the code or ask for a new one.');
      }
      pairing = null;
    } else if (password) {
      const actual = Buffer.from(value);
      const expected = Buffer.from(password);
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new Problem(401, 'Incorrect parent password.');
    } else if (credentials) {
      const hash = await derive(value, credentials.salt, 64);
      if (!timingSafeEqual(Buffer.from(credentials.hash, 'hex'), hash)) throw new Problem(401, 'Incorrect parent password.');
    } else {
      if (!allowSetup || !/^((127\.0\.0\.1)|localhost)(:\d+)?$/.test(req.headers.host) || req.headers['x-forwarded-for'] || req.headers.forwarded) {
        throw new Problem(403, 'Set up the parent password on localhost.');
      }
      if (value.length < 12) throw new Problem(400, 'Choose at least 12 characters.');
      const salt = secret();
      const hash = (await derive(value, salt, 64)).toString('hex');
      if (credentials) throw new Problem(409, 'A password has already been set. Reload to sign in.');
      writeFileSync(file, JSON.stringify({ salt, hash }), { flag: 'wx', mode: 0o600 });
      credentials = { salt, hash };
    }
    failures.delete(key);
    if (lookup(req, type)) remove(cookie(req, type));
    const token = secret();
    const tab = type === 'parent' ? secret() : undefined;
    sessions.set(token, { type, tab, until: Date.now() + lifetime[type], streams: new Set() });
    setCookie(res, type, token);
    return { tab };
  }

  return {
    requireSession,
    media(req) {
      if (!lookup(req, 'child') && !lookup(req, 'parent')) throw new Problem(401, 'Sign in to view media.');
    },
    stream(req, res, type) {
      const session = ['parent', 'child'].includes(type) && lookup(req, type);
      if (!session) throw new Problem(401, 'Please reconnect to your studio.');
      session.streams.add(res);
      res.on('close', () => session.streams.delete(res));
    },
    handle(req, res, path, data) {
      const role = req.headers['x-doodle-role'];
      if (!isRole(role)) throw new Problem(400, 'Choose a family member.');
      if (path === '/api/session' && req.method === 'GET') {
        const session = lookup(req, audience(role));
        return { active: Boolean(session && (role === 'child' || session.tab === req.headers['x-parent-tab'])), setup: !credentials && !password };
      }
      if (req.method === 'POST' && path === '/api/login') return login(req, res, role, data?.password);
      const session = requireSession(req, role);
      if (req.method === 'POST' && path === '/api/logout') {
        remove(cookie(req, session.type));
        setCookie(res, session.type, '');
        return { ok: true };
      }
      if (session.type !== 'parent') throw new Problem(403, 'Ask a parent to do this.');
      if (req.method === 'GET' && path === '/api/pair') {
        return { active: [...sessions.values()].filter(item => item.type === 'child' && item.until > Date.now()).length,
          until: pairing && pairing.tries < 5 && pairing.until > Date.now() ? pairing.until : null };
      }
      if (req.method === 'POST' && path === '/api/pair') {
        pairing = { code: String(randomInt(100000, 1000000)), until: Date.now() + 5 * minute, tries: 0 };
        return { code: pairing.code, until: pairing.until };
      }
      if (req.method === 'POST' && path === '/api/unpair') {
        pairing = null;
        for (const [token, item] of sessions) if (item.type === 'child') remove(token);
        return { ok: true };
      }
      throw new Problem(404, 'Endpoint not found.');
    },
  };
}
