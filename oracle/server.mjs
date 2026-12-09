import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createDemoAuth, createDemoStore, demoCredentials, demoMethods } from './demo-auth.mjs';
import { createDemoCommunications, validateDemoNotices } from './demo-communications.mjs';
import { createDemoSurveys, validateDemoSurveys } from './demo-surveys.mjs';
import { createDemoEntertainment } from './demo-entertainment.mjs';
import { demoSheetsFromEnv } from './demo-sheets.mjs';
import { migrationCheckFromEnv, migrationCheckPath } from './migration-check.mjs';

const coreRpcPath='/api/v1/linkbase/core/rpc';

const routes = new Map([
  ['/health', { ok: true, service: 'link-base-cloud' }],
  ['/api/v1/linkbase/health', { ok: true, service: 'linkbase' }],
  // Public synthetic data: does not read production links or user records.
  ['/api/v1/linkbase/preview', {
    ok: true, service: 'linkbase', demo: true,
    items: [
      { id: 'sample-1', title: 'サンプル資料', category: '学習' },
      { id: 'sample-2', title: 'サンプルお知らせ', category: 'お知らせ' },
    ],
  }],
]);
const methods = new Set(['GET', 'HEAD']);

export function parseOrigins(value = '') {
  return new Set(value.split(',').map(v => v.trim()).filter(Boolean).map(v => {
    const url = new URL(v);
    if (url.protocol !== 'https:' || v !== url.origin) {
      throw new Error('ALLOWED_ORIGINS must contain exact HTTPS origins');
    }
    return url.origin;
  }));
}

export function createApiServer({ allowedOrigins = new Set(), demoAuth = null, migrationCheck = null, coreRpc = null } = {}) {
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const reply = (status, value) => {
      const body = JSON.stringify(value);
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body) });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.url === coreRpcPath) {
      if (!coreRpc) return reply(404,{ok:false,error:'not_found'});
      if (req.headers.origin!==undefined) return reply(403,{ok:false,error:'server_only'});
      if(req.method!=='POST'){
        res.setHeader('Allow','POST');
        return reply(405,{ok:false,error:'method_not_allowed'});
      }
      coreRpc(req).then(([status,value])=>reply(status,value)).catch(()=>{
        if(!res.headersSent&&!res.destroyed)reply(500,{ok:false,error:'internal_error'});
      });
      return;
    }
    if (req.url === migrationCheckPath) {
      if (!migrationCheck) return reply(404,{ok:false,error:'not_found'});
      if (req.headers.origin!==undefined) return reply(403,{ok:false,error:'server_only'});
      if(req.method!=='POST'){
        res.setHeader('Allow','POST');
        return reply(405,{ok:false,error:'method_not_allowed'});
      }
      migrationCheck(req).then(([status,value])=>reply(status,value)).catch(()=>{
        if(!res.headersSent&&!res.destroyed)reply(500,{ok:false,error:'internal_error'});
      });
      return;
    }
    const origin = req.headers.origin;
    if (origin !== undefined) {
      if (typeof origin !== 'string' || !allowedOrigins.has(origin)) {
        return reply(403, { ok: false, error: 'origin_not_allowed' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
    // Only fixed application routes: never relay requests to arbitrary URLs.
    if (!req.url || !req.url.startsWith('/') || req.url.startsWith('//')) {
      return reply(400, { ok: false, error: 'invalid_request' });
    }
    const result = routes.get(req.url);
    const demo = demoAuth && demoMethods.get(req.url);
    if (!result && !demo) return reply(404, { ok: false, error: 'not_found' });
    const permitted = demo || methods;
    if (req.method === 'OPTIONS') {
      const requested = req.headers['access-control-request-method'];
      const headers = (req.headers['access-control-request-headers'] || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
      const permittedHeaders = demo ? new Set(req.url.endsWith('/auth/login') ? ['content-type'] : ['/api/v1/linkbase/demo/admin/items','/api/v1/linkbase/demo/notices','/api/v1/linkbase/demo/chat','/api/v1/linkbase/demo/direct','/api/v1/linkbase/demo/surveys'].includes(req.url) ? ['authorization','content-type'] : ['authorization']) : new Set();
      if (!origin || !permitted.has(requested) || headers.some(h => !permittedHeaders.has(h))) {
        return reply(403, { ok: false, error: 'preflight_not_allowed' });
      }
      res.writeHead(204, {
        'Access-Control-Allow-Methods': [...permitted].join(', '),
        ...(headers.length ? {'Access-Control-Allow-Headers': headers.join(', ')} : {}),
        'Access-Control-Max-Age': '300',
        'Vary': 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
      });
      return res.end();
    }
    if (!permitted.has(req.method)) {
      res.setHeader('Allow', [...permitted, 'OPTIONS'].join(', '));
      return reply(405, { ok: false, error: 'method_not_allowed' });
    }
    if (demo) {
      demoAuth(req).then(([status, value]) => reply(status, value)).catch(() => {
        if (!res.headersSent && !res.destroyed) reply(500, { ok: false, error: 'internal_error' });
      });
      return;
    }
    return reply(200, result);
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 5000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT');
  }
  const host = process.env.HOST || '127.0.0.1';
  const credentials = demoCredentials(process.env);
  const readItems = demoSheetsFromEnv(process.env);
  if (readItems && !credentials) throw Error('Demo authentication must be enabled for Sheets data');
  const writable = process.env.DEMO_MUTATIONS === '1';
  if (writable && (!credentials || readItems)) throw Error('Writable demo requires demo credentials and no Sheets connection');
  const dataDir = process.env.DEMO_DATA_DIR || '';
  if (dataDir && !writable) throw Error('Demo persistence requires writable demo mode');
  const persistence = dataDir ? await import('./demo-persistence.mjs') : null;
  const writeStore = dataDir
    ? persistence.createPersistentDemoStore(dataDir)
    : writable ? createDemoStore() : null;
  const enableCommunications = process.env.DEMO_COMMUNICATIONS === '1';
  if (enableCommunications && (!credentials || readItems)) throw Error('Demo communications require demo credentials and no Sheets connection');
  const noticeStore = dataDir && enableCommunications ? persistence.createPersistentCollection(dataDir,'notices',validateDemoNotices) : null;
  const communications = enableCommunications ? createDemoCommunications({noticeStore}) : null;
  const enableSurveys = process.env.DEMO_SURVEYS === '1';
  if (enableSurveys && (!credentials || readItems)) throw Error('Demo surveys require demo credentials and no Sheets connection');
  const surveyStore = dataDir && enableSurveys ? persistence.createPersistentCollection(dataDir,'surveys',validateDemoSurveys) : null;
  const surveys = enableSurveys ? createDemoSurveys({store:surveyStore}) : null;
  const enableEntertainment = process.env.DEMO_ENTERTAINMENT === '1';
  if (enableEntertainment && !credentials) throw Error('Demo entertainment requires demo credentials');
  const entertainment = enableEntertainment ? createDemoEntertainment({
    gameOrigin:process.env.DEMO_GAME_ORIGIN||'',mediaOrigin:process.env.DEMO_MEDIA_ORIGIN||'',
  }) : null;
  const rehearsalDir = process.env.DEMO_REHEARSAL_DIR || '';
  if (rehearsalDir && (!credentials || readItems)) throw Error('Rehearsal inspection requires isolated demo credentials and no Sheets connection');
  const readRehearsal = rehearsalDir
    ? (await import('./rehearsal-status.mjs')).createRehearsalStatus(rehearsalDir)
    : null;
  const core = process.env.ORACLE_CORE_ENABLED==='1'
    ? (await import('./core-rpc.mjs')).coreRpcFromEnv(process.env) : null;
  const server = createApiServer({
    coreRpc:core?.handler||null,
    allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS),
    migrationCheck: migrationCheckFromEnv(process.env),
    demoAuth: createDemoAuth(credentials, { readItems, writeStore, communications, surveys, entertainment, readRehearsal }),
  });
  server.listen(port, host, () => console.log('LINK BASE Cloud API listening'));
  const shutdown = () => server.close(() => { writeStore?.close?.(); noticeStore?.close(); surveyStore?.close(); core?.close(); process.exit(0); });
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
