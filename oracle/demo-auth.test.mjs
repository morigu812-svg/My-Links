import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { createApiServer, parseOrigins } from './server.mjs';
import { createDemoAuth, createDemoStore, demoCredentials } from './demo-auth.mjs';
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

test('demo mutations require admin, explicit writable store and correct revision', async t => {
  const store = createDemoStore();
  const request = await launch(t, createDemoAuth(credentials, {writeStore:store}));
  const login = async (role,password) => (await (await request('/auth/login',{method:'POST',body:{role,password}})).json()).token;
  const visitor = await login('visitor','visitor-test');
  const admin = await login('admin','admin-test');
  const body = {operation:'create',revision:0,title:'検証用資料',category:'学習'};
  const mutate = (token,body) => request('/admin/items',{method:'POST',token,body});
  assert.equal((await mutate(undefined,body)).status,401);
  assert.equal((await mutate(visitor,body)).status,403);
  const visitorBefore = await (await request('/items',{token:visitor})).json();
  assert.equal(visitorBefore.canEdit,undefined);
  assert.equal(visitorBefore.revision,undefined);
  const before = await (await request('/items',{token:admin})).json();
  assert.equal(before.canEdit,true);
  assert.equal(before.revision,0);
  assert.equal((await mutate(admin,{...body,extra:'x'})).status,400);
  const created = await (await mutate(admin,body)).json();
  assert.equal(created.revision,1);
  assert.equal(created.items.length,3);
  const item = created.items.find(x=>x.title==='検証用資料');
  assert.ok(item);
  assert.equal((await mutate(admin,body)).status,409);
  assert.equal((await mutate(admin,{operation:'update',revision:1,id:'missing',title:'x',category:'y'})).status,404);
  const updated = await (await mutate(admin,{operation:'update',revision:1,id:item.id,title:'修正済み',category:'連絡'})).json();
  assert.equal(updated.revision,2);
  assert.equal(updated.items.find(x=>x.id===item.id).title,'修正済み');
  const visible = await (await request('/items',{token:visitor})).json();
  assert.equal(visible.items.find(x=>x.id===item.id).category,'連絡');
  const deleted = await (await mutate(admin,{operation:'delete',revision:2,id:item.id})).json();
  assert.equal(deleted.revision,3);
  assert.equal(deleted.items.length,2);
  assert.equal((await (await request('/admin/summary',{token:admin})).json()).sampleCount,2);
  const preflight = await request('/admin/items',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization, content-type'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-headers'),'authorization, content-type');
  assert.equal((await request('/admin/items',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,x-unapproved'}})).status,403);
  await request('/auth/logout',{method:'POST',token:admin});
  assert.equal((await mutate(admin,{...body,revision:3})).status,401);
});
test('read-only modes never permit writes and cannot be combined with writable store',async t=>{
  const readItems=async()=>[{id:'test',title:'Fixture',category:'Test'}];
  assert.throws(()=>createDemoAuth(credentials,{readItems,writeStore:createDemoStore()}));
  const request=await launch(t,createDemoAuth(credentials,{readItems}));
  const admin=(await (await request('/auth/login',{method:'POST',body:{role:'admin',password:'admin-test'}})).json()).token;
  const data=await (await request('/items',{token:admin})).json();
  assert.equal(data.canEdit,undefined);
  assert.equal((await request('/admin/items',{method:'POST',token:admin,body:{operation:'create',revision:0,title:'x',category:'y'}})).status,403);
});
test('demo store enforces schema, capacity and isolated state',()=>{
  const store=createDemoStore();
  const base={operation:'create',revision:0,title:'a',category:'b'};
  assert.equal(store.mutate({...base,title:'  '}).status,400);
  assert.equal(store.mutate({...base,title:'x'.repeat(161)}).status,400);
  assert.equal(store.mutate({...base,category:'x'.repeat(65)}).status,400);
  assert.equal(store.mutate({...base,revision:NaN}).status,400);
  assert.equal(store.mutate({...base,title:'x\n y'}).status,400);
  for(let i=0;i<18;i++) assert.equal(store.mutate({...base,revision:i}).status,200);
  assert.equal(store.snapshot().items.length,20);
  assert.equal(store.mutate({...base,revision:18}).status,409);
  assert.equal(store.snapshot().revision,18);
  assert.equal(createDemoStore().snapshot().items.length,2);
});
