import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const prefix = '/api/v1/linkbase/demo';
export const demoMethods = new Map([
  [prefix + '/auth/login', new Set(['POST'])],
  [prefix + '/session', new Set(['GET'])],
  [prefix + '/items', new Set(['GET'])],
  [prefix + '/admin/summary', new Set(['GET'])],
  [prefix + '/admin/rehearsal', new Set(['GET'])],
  [prefix + '/admin/items', new Set(['POST'])],
  [prefix + '/auth/logout', new Set(['POST'])],
  [prefix + '/notices', new Set(['GET','POST'])],
  [prefix + '/chat', new Set(['GET','POST'])],
  [prefix + '/direct', new Set(['GET','POST'])],
  [prefix + '/surveys', new Set(['GET','POST'])],
  [prefix + '/entertainment', new Set(['GET'])],
]);
const digest = token => createHash('sha256').update(token).digest('hex');
const fixture = Object.freeze([
  Object.freeze({ id: 'demo-1', title: '学習資料（テスト）', category: '学習' }),
  Object.freeze({ id: 'demo-2', title: 'お知らせ（テスト）', category: 'お知らせ' }),
]);
// Independent, bounded, memory-only synthetic data store. Never writes to Sheets.
export function createDemoStore({initial={items:fixture,revision:0}}={}) {
  let items = initial.items.map(item => Object.freeze({...item}));
  let revision = initial.revision;
  const fail = (status, error) => ({status, error});
  const snapshot = () => ({items: items.slice(), revision});
  function mutate(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        !['create','update','delete'].includes(body.operation) ||
        !Number.isSafeInteger(body.revision) || body.revision < 0) return fail(400,'invalid_item');
    const op = body.operation;
    const keys = op === 'create' ? ['operation','revision','title','category'] :
      op === 'update' ? ['operation','revision','id','title','category'] : ['operation','revision','id'];
    if (Object.keys(body).length !== keys.length || !keys.every(key => Object.hasOwn(body,key))) return fail(400,'invalid_item');
    if (body.revision !== revision) return fail(409,'revision_conflict');
    if (revision >= Number.MAX_SAFE_INTEGER) return fail(409,'revision_capacity');
    const id = body.id;
    if (op !== 'create' && (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id))) return fail(400,'invalid_item');
    const index = items.findIndex(item => item.id === id);
    if (op !== 'create' && index === -1) return fail(404,'item_not_found');
    if (op === 'delete') {
      items = items.filter(item => item.id !== id);
    } else {
      if (typeof body.title !== 'string' || typeof body.category !== 'string') return fail(400,'invalid_item');
      const title = body.title.trim(), category = body.category.trim();
      if (!title || title.length > 160 || !category || category.length > 64 ||
          /[\u0000-\u001f\u007f]/.test(title + category)) return fail(400,'invalid_item');
      if (op === 'create') {
        if (items.length >= 20) return fail(409,'item_capacity');
        items = [...items,Object.freeze({id:'demo-'+randomBytes(16).toString('hex'),title,category})];
      } else {
        items = items.map((item,i) => i === index ? Object.freeze({id,title,category}) : item);
      }
    }
    revision++;
    return {status:200,...snapshot()};
  }
  return Object.freeze({snapshot,mutate});
}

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
async function jsonBody(req, limit=2048) {
  if (!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type'] || '')) {
    return { error: 415 };
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      return { error: 413 };
    }
    chunks.push(chunk);
  }
  try { return { value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }; }
  catch { return { error: 400 }; }
}
export function createDemoAuth(credentials, { now = Date.now, readItems, writeStore = null, communications = null, surveys = null, entertainment = null, readRehearsal = null } = {}) {
  if ((writeStore || communications || surveys || readRehearsal) && readItems) throw Error('Writable demo store or communications and Sheets reader cannot be combined');
  readItems ||= async () => fixture;
  if (!credentials) return null;
  const sessions = new Map();
  const ttl = 30 * 60 * 1000;
  let windowStart = now(), attempts = 0;
  const fail = (status, error) => [status, { ok: false, error }];
  const ok = value => [200, { ok: true, service: 'linkbase', demo: true, ...value }];
  function prune() {
    const time = now();
    for (const [key, session] of sessions) if (session.expiresAt <= time) { communications?.endSession(session); sessions.delete(key); }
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
      return ok({ token, role, expiresAt, ...(communications ? {communicationsEnabled:true,noticesPersistent:communications.noticesPersistent===true} : {}), ...(surveys ? {surveysEnabled:true,surveysPersistent:surveys.persistent===true} : {}), ...(entertainment ? {entertainmentEnabled:true} : {}), ...(readRehearsal && role==='admin' ? {rehearsalEnabled:true} : {}) });
    }
    const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
    if (!match) return fail(401, 'authentication_required');
    const key = digest(match[1]);
    const session = sessions.get(key);
    if (!session || session.expiresAt <= now()) return fail(401, 'authentication_required');
    if (req.url === prefix + '/auth/logout') {
      communications?.endSession(session);
      sessions.delete(key);
      return ok({});
    }
    if (req.url === prefix + '/session') return ok({ role: session.role, expiresAt: session.expiresAt });
    if (req.url === prefix + '/admin/rehearsal') {
      if (session.role !== 'admin') return fail(403,'forbidden');
      if (!readRehearsal) return fail(403,'demo_rehearsal_disabled');
      let report;
      try { report = await readRehearsal(); }
      catch {
        if (sessions.get(key)!==session || session.expiresAt<=now()) return fail(401,'authentication_required');
        return fail(503,'demo_data_unavailable');
      }
      if (sessions.get(key)!==session || session.expiresAt<=now()) return fail(401,'authentication_required');
      return ok({report});
    }
    if (req.url === prefix + '/entertainment') {
      if (!entertainment) return fail(403,'demo_entertainment_disabled');
      return ok(entertainment.snapshot());
    }
    if (req.url === prefix + '/surveys') {
      if (!surveys) return fail(403,'demo_surveys_disabled');
      if (req.method === 'GET') { try{return ok(surveys.snapshot(session));}catch{return fail(503,'demo_data_unavailable');} }
      const body = await jsonBody(req,8192);
      if (body.error) return fail(body.error,'invalid_body');
      if (sessions.get(key)!==session || session.expiresAt<=now()) return fail(401,'authentication_required');
      const result = surveys.mutate(session,body.value);
      if (result.status!==200) return fail(result.status,result.error);
      return ok({surveys:result.surveys});
    }
    const channel = req.url === prefix + '/notices' ? 'notices' : req.url === prefix + '/chat' ? 'chat' : req.url === prefix + '/direct' ? 'direct' : null;
    if (channel) {
      if (!communications) return fail(403,'demo_communications_disabled');
      if (req.method === 'GET') { try{return ok(communications.snapshot(channel,session));}catch{return fail(503,'demo_data_unavailable');} }
      if (channel === 'notices' && session.role !== 'admin') return fail(403,'forbidden');
      const body = await jsonBody(req);
      if (body.error) return fail(body.error,'invalid_body');
      if (sessions.get(key) !== session || session.expiresAt <= now()) return fail(401,'authentication_required');
      const result = communications.mutate(channel,session,body.value);
      if (result.status !== 200) return fail(result.status,result.error);
      const {status,...payload}=result;
      return ok(payload);
    }
    if (req.url === prefix + '/admin/items') {
      if (session.role !== 'admin') return fail(403,'forbidden');
      if (!writeStore) return fail(403,'demo_read_only');
      const body = await jsonBody(req);
      if (body.error) return fail(body.error,'invalid_body');
      if (sessions.get(key) !== session || session.expiresAt <= now()) return fail(401,'authentication_required');
      const result = writeStore.mutate(body.value);
      if (result.status !== 200) return fail(result.status,result.error);
      return ok({items:result.items,revision:result.revision,canEdit:true,persistent:writeStore.persistent===true});
    }
    const summary = req.url === prefix + '/admin/summary';
    if (summary && session.role !== 'admin') return fail(403, 'forbidden');
    if (summary || req.url === prefix + '/items') {
      if (writeStore) {
        let snapshot;
        try { snapshot = writeStore.snapshot(); }
        catch { return fail(503,'demo_data_unavailable'); }
        const {items,revision}=snapshot;
        return summary ? ok({sampleCount:items.length}) :
          ok({items,...(session.role === 'admin' ? {revision,canEdit:true,persistent:writeStore.persistent===true} : {})});
      }
      let items;
      try { items = await readItems(); }
      catch { return fail(503, 'demo_data_unavailable'); }
      if (sessions.get(key) !== session || session.expiresAt <= now()) return fail(401, 'authentication_required');
      return summary ? ok({ sampleCount: items.length }) : ok({ items });
    }
    return fail(404, 'not_found');
  };
}
