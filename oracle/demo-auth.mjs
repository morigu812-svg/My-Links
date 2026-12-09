import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const prefix = '/api/v1/linkbase/demo';
export const demoMethods = new Map([
  [prefix + '/auth/login', new Set(['POST'])],
  [prefix + '/session', new Set(['GET'])],
  [prefix + '/items', new Set(['GET'])],
  [prefix + '/admin/summary', new Set(['GET'])],
  [prefix + '/auth/logout', new Set(['POST'])],
]);
const digest = token => createHash('sha256').update(token).digest('hex');
const fixture = Object.freeze([
  Object.freeze({ id: 'demo-1', title: '学習資料（テスト）', category: '学習' }),
  Object.freeze({ id: 'demo-2', title: 'お知らせ（テスト）', category: 'お知らせ' }),
]);
function parseHash(value) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(value || '')) throw Error('Invalid demo password hash');
  const [salt, hash] = value.split(':');
  return { salt: Buffer.from(salt, 'hex'), hash: Buffer.from(hash, 'hex') };
}
export function demoCredentials(env) {
  if (!env.DEMO_VISITOR_HASH && !env.DEMO_ADMIN_HASH) return null;
  return new Map([
    ['visitor', parseHash(env.DEMO_VISITOR_HASH)],
    ['admin', parseHash(env.DEMO_ADMIN_HASH)],
  ]);
}
async function jsonBody(req) {
  if (!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type'] || '')) {
    return { error: 415 };
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 2048) {
      req.resume();
      return { error: 413 };
    }
    chunks.push(chunk);
  }
  try { return { value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }; }
  catch { return { error: 400 }; }
}
export function createDemoAuth(credentials, { now = Date.now, readItems = async () => fixture } = {}) {
  if (!credentials) return null;
  const sessions = new Map();
  const ttl = 30 * 60 * 1000;
  let windowStart = now(), attempts = 0;
  const fail = (status, error) => [status, { ok: false, error }];
  const ok = value => [200, { ok: true, service: 'linkbase', demo: true, ...value }];
  function prune() {
    const time = now();
    for (const [key, session] of sessions) if (session.expiresAt <= time) sessions.delete(key);
  }
  return async function handle(req) {
    prune();
    if (req.url === prefix + '/auth/login') {
      const time = now();
      if (time - windowStart >= 60000) { windowStart = time; attempts = 0; }
      if (++attempts > 20) return fail(429, 'too_many_attempts');
      const body = await jsonBody(req);
      if (body.error) return fail(body.error, 'invalid_body');
      const { role, password } = body.value || {};
      if (typeof role !== 'string' || !credentials.has(role) ||
          typeof password !== 'string' || !password || Buffer.byteLength(password) > 256) {
        return fail(401, 'invalid_credentials');
      }
      const expected = credentials.get(role);
      const actual = await derive(password, expected.salt, 32);
      if (!timingSafeEqual(actual, expected.hash)) return fail(401, 'invalid_credentials');
      if (sessions.size >= 256) return fail(503, 'session_capacity');
      const token = randomBytes(32).toString('hex');
      const expiresAt = now() + ttl;
      sessions.set(digest(token), { role, expiresAt });
      return ok({ token, role, expiresAt });
    }
    const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
    if (!match) return fail(401, 'authentication_required');
    const key = digest(match[1]);
    const session = sessions.get(key);
    if (!session || session.expiresAt <= now()) return fail(401, 'authentication_required');
    if (req.url === prefix + '/auth/logout') {
      sessions.delete(key);
      return ok({});
    }
    if (req.url === prefix + '/session') return ok({ role: session.role, expiresAt: session.expiresAt });
    const summary = req.url === prefix + '/admin/summary';
    if (summary && session.role !== 'admin') return fail(403, 'forbidden');
    if (summary || req.url === prefix + '/items') {
      let items;
      try { items = await readItems(); }
      catch { return fail(503, 'demo_data_unavailable'); }
      if (sessions.get(key) !== session || session.expiresAt <= now()) return fail(401, 'authentication_required');
      return summary ? ok({ sampleCount: items.length }) : ok({ items });
    }
    return fail(404, 'not_found');
  };
}
