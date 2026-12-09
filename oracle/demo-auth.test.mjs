import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { createApiServer, parseOrigins } from './server.mjs';
import { createDemoAuth, demoCredentials } from './demo-auth.mjs';
const prefix = '/api/v1/linkbase/demo';
const origin = 'https://example.com';
const hash = (password, salt) => salt + ':' + scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex');
const credentials = demoCredentials({
  DEMO_VISITOR_HASH: hash('visitor-test', '01'.repeat(16)),
  DEMO_ADMIN_HASH: hash('admin-test', '02'.repeat(16)),
});
async function launch(t, auth) {
  const server = createApiServer({ allowedOrigins: parseOrigins(origin), demoAuth: auth });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return (path, { method = 'GET', token, body, headers = {} } = {}) => fetch(base + prefix + path, {
    method, headers: { Origin: origin, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : {'Content-Type':'application/json'}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
test('demo authentication is disabled by default', async t => {
  const request = await launch(t, null);
  assert.equal((await request('/items')).status, 404);
  assert.equal(demoCredentials({}), null);
  assert.throws(() => demoCredentials({DEMO_VISITOR_HASH:'invalid'}));
});
test('login, role enforcement, expiry and logout', async t => {
  let time = 1000;
  const request = await launch(t, createDemoAuth(credentials, {now: () => time}));
  const login = (role,password) => request('/auth/login',{method:'POST',body:{role,password}});
  assert.equal((await request('/items')).status,401);
  assert.equal((await login('admin','visitor-test')).status,401);
  const visitor = await (await login('visitor','visitor-test')).json();
  assert.equal(visitor.role,'visitor');
  assert.match(visitor.token,/^[a-f0-9]{64}$/);
  const items = await request('/items',{token:visitor.token});
  assert.equal(items.status,200);
  assert.equal((await items.json()).items.length,2);
  assert.equal((await request('/admin/summary',{token:visitor.token})).status,403);
  const admin = await (await login('admin','admin-test')).json();
  assert.equal((await request('/admin/summary',{token:admin.token})).status,200);
  assert.equal((await request('/session',{token:admin.token})).status,200);
  assert.equal((await request('/auth/logout',{method:'POST',token:admin.token})).status,200);
  assert.equal((await request('/session',{token:admin.token})).status,401);
  time += 30 * 60 * 1000;
  assert.equal((await request('/items',{token:visitor.token})).status,401);
});
test('CORS, input bounds and attempt limit', async t => {
  const request = await launch(t, createDemoAuth(credentials));
  const preflight = await request('/auth/login',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-headers'),'content-type');
  assert.equal((await request('/auth/login',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-other'}})).status,403);
  assert.equal((await request('/items',{headers:{Origin:'https://bad.example'}})).status,403);
  assert.equal((await request('/auth/login',{method:'POST'})).status,415);
  assert.equal((await request('/auth/login',{method:'POST',body:{role:'visitor',password:'x'.repeat(3000)}})).status,413);
  for (let i=0;i<18;i++) assert.equal((await request('/auth/login',{method:'POST',body:{role:'invalid'}})).status,401);
  assert.equal((await request('/auth/login',{method:'POST',body:{role:'visitor',password:'visitor-test'}})).status,429);
});

test('Sheets provider runs only after auth, and failures stay closed', async t => {
  let calls = 0, fail = false;
  const readItems = async () => {
    calls++;
    if(fail) throw Error('private upstream error');
    return [{id:'s1',title:'Sheet fixture',category:'test'}];
  };
  const request = await launch(t, createDemoAuth(credentials, {readItems}));
  assert.equal((await request('/items')).status,401);
  assert.equal(calls,0);
  const visitor = await (await request('/auth/login',{method:'POST',body:{role:'visitor',password:'visitor-test'}})).json();
  assert.equal((await request('/admin/summary',{token:visitor.token})).status,403);
  assert.equal(calls,0);
  const data = await (await request('/items',{token:visitor.token})).json();
  assert.equal(data.items[0].title,'Sheet fixture');
  assert.equal(calls,1);
  fail = true;
  const error = await request('/items',{token:visitor.token});
  assert.equal(error.status,503);
  assert.deepEqual(await error.json(),{ok:false,error:'demo_data_unavailable'});
});
