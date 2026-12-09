import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { createDemoCommunications } from './demo-communications.mjs';
import { createDemoSurveys } from './demo-surveys.mjs';
import { createDemoEntertainment } from './demo-entertainment.mjs';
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

test('authenticated notices and chat, admin moderation and post bounds',async t=>{
  let time=1700000000000;
  const communications=createDemoCommunications({now:()=>time});
  const request=await launch(t,createDemoAuth(credentials,{now:()=>time,communications}));
  const login=async(role,password)=>(await(await request('/auth/login',{method:'POST',body:{role,password}})).json());
  const visitor=await login('visitor','visitor-test'),admin=await login('admin','admin-test');
  const post=(path,token,body)=>request(path,{method:'POST',token,body});
  const get=(path,token)=>request(path,{token});
  const notice={operation:'post',title:'テスト',text:'検証用のお知らせ'};
  assert.equal(visitor.communicationsEnabled,true);
  assert.equal((await get('/notices')).status,401);
  assert.equal((await post('/notices',visitor.token,notice)).status,403);
  const published=await(await post('/notices',admin.token,notice)).json();
  assert.equal(published.notices.length,1);
  assert.equal((await(await get('/notices',visitor.token)).json()).notices[0].title,notice.title);
  const msg={operation:'post',text:'テストメッセージ'};
  assert.equal((await post('/chat',visitor.token,{...msg,role:'admin'})).status,400);
  assert.equal((await post('/chat',visitor.token,{...msg,text:'x'.repeat(401)})).status,400);
  const sent=await(await post('/chat',visitor.token,msg)).json();
  assert.equal(sent.messages[0].role,'visitor');
  assert.equal(sent.messages[0].text,msg.text);
  assert.equal((await post('/chat',visitor.token,msg)).status,429);
  assert.equal((await(await get('/chat',admin.token)).json()).messages.length,1);
  const deletion={operation:'delete',id:sent.messages[0].id};
  assert.equal((await post('/chat',visitor.token,deletion)).status,403);
  assert.equal((await(await post('/chat',admin.token,deletion)).json()).messages.length,0);
  time+=2000;
  assert.equal((await post('/chat',visitor.token,msg)).status,200);
  assert.equal((await post('/notices',admin.token,{operation:'delete',id:published.notices[0].id})).status,200);
  assert.equal((await(await get('/notices',visitor.token)).json()).notices.length,0);
  const preflight=await request('/chat',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization, content-type'}});
  assert.equal(preflight.status,204);
  assert.equal((await request('/notices',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-other'}})).status,403);
  time+=30*60*1000;
  assert.equal((await get('/chat',visitor.token)).status,401);
});
test('communication feature disabled by default and independent of read-only Sheets',async t=>{
  assert.throws(()=>createDemoAuth(credentials,{communications:createDemoCommunications(),readItems:async()=>[]}));
  const request=await launch(t,createDemoAuth(credentials));
  const session=await(await request('/auth/login',{method:'POST',body:{role:'admin',password:'admin-test'}})).json();
  assert.equal(session.communicationsEnabled,undefined);
  assert.equal((await request('/chat',{token:session.token})).status,403);
  assert.equal((await request('/notices',{method:'POST',token:session.token,body:{operation:'post',title:'a',text:'b'}})).status,403);
});
test('bounded communication history and independent store',()=>{
  let time=1700000000000;
  const store=createDemoCommunications({now:()=>time});
  const visitor={role:'visitor'},admin={role:'admin'};
  for(let i=0;i<101;i++){time+=2000;assert.equal(store.mutate('chat',visitor,{operation:'post',text:'sample '+i}).status,200);}
  assert.equal(store.snapshot('chat').messages.length,100);
  assert.equal(store.snapshot('chat').messages[0].text,'sample 1');
  for(let i=0;i<20;i++){time+=2000;assert.equal(store.mutate('notices',admin,{operation:'post',title:'sample',text:'notice '+i}).status,200);}
  time+=2000;
  assert.equal(store.mutate('notices',admin,{operation:'post',title:'sample',text:'overflow'}).status,409);
  assert.equal(createDemoCommunications().snapshot('chat').messages.length,0);
});

test('private chat opt-in, participant isolation, scoped replies, reactions and logout cleanup',async t=>{
  let time=1700000000000;
  const communications=createDemoCommunications({now:()=>time});
  const request=await launch(t,createDemoAuth(credentials,{now:()=>time,communications}));
  const login=async(role,password)=>(await(await request('/auth/login',{method:'POST',body:{role,password}})).json()).token;
  const a=await login('visitor','visitor-test'),b=await login('visitor','visitor-test'),c=await login('admin','admin-test');
  const get=token=>request('/direct',{token});
  const post=(token,body)=>request('/direct',{method:'POST',token,body});
  assert.equal((await get()).status,401);
  assert.equal((await(await get(a)).json()).self,null);
  assert.equal((await post(a,{operation:'post',peer:'a'.repeat(32),text:'test'})).status,403);
  const A=(await(await post(a,{operation:'join'})).json()).self;
  const B=(await(await post(b,{operation:'join'})).json()).self;
  assert.notEqual(A,B);
  assert.deepEqual((await(await get(c)).json()).peers,[]);
  time+=2000;
  const sent=await(await post(a,{operation:'post',peer:B,text:'private fixture'})).json();
  const m=sent.messages[0];
  assert.equal(m.from,A);assert.equal(m.to,B);
  assert.equal((await(await get(b)).json()).messages[0].text,'private fixture');
  assert.deepEqual((await(await get(c)).json()).messages,[]);
  const C=(await(await post(c,{operation:'join'})).json()).self;
  assert.deepEqual((await(await get(c)).json()).messages,[]);
  time+=2000;
  assert.equal((await post(c,{operation:'post',peer:A,replyTo:m.id,text:'not allowed'})).status,404);
  assert.equal((await post(c,{operation:'react',id:m.id,emoji:'👍'})).status,404);
  assert.equal((await post(c,{operation:'delete',id:m.id})).status,404);
  assert.equal((await post(b,{operation:'delete',id:m.id})).status,403);
  const reacted=await(await post(b,{operation:'react',id:m.id,emoji:'👍'})).json();
  assert.deepEqual(reacted.messages[0].reactions,[{emoji:'👍',count:1}]);
  assert.equal(reacted.messages[0].myReaction,'👍');
  assert.equal((await(await get(a)).json()).messages[0].myReaction,'');
  time+=2000;
  const replied=await(await post(b,{operation:'post',peer:A,replyTo:m.id,text:'reply fixture'})).json();
  assert.equal(replied.messages[1].replyTo,m.id);
  assert.equal((await post(a,{operation:'post',peer:C,replyTo:m.id,text:'cross thread'})).status,404);
  assert.equal((await request('/auth/logout',{method:'POST',token:a})).status,200);
  assert.deepEqual((await(await get(b)).json()).messages,[]);
  assert.ok(!(await(await get(b)).json()).peers.some(p=>p.id===A));
  assert.equal((await get(a)).status,401);
  assert.equal((await post(b,{operation:'leave'})).status,200);
  assert.equal((await(await get(b)).json()).self,null);
  time+=30*60*1000;
  assert.equal((await get(c)).status,401);
});
test('group replies and reaction toggle do not expose actor identifiers',()=>{
  let time=1700000000000;
  const store=createDemoCommunications({now:()=>time});
  const a={role:'visitor'},b={role:'admin'};
  const first=store.mutate('chat',a,{operation:'post',text:'sample'}).messages[0];
  assert.equal(store.mutate('chat',b,{operation:'react',id:first.id,emoji:'invalid'}).status,400);
  assert.equal(store.mutate('chat',b,{operation:'post',text:'reply',replyTo:'0'.repeat(32)}).status,404);
  assert.equal(store.mutate('chat',b,{operation:'react',id:first.id,emoji:'❤️'}).status,200);
  assert.equal(store.snapshot('chat',a).messages[0].myReaction,'');
  time+=2000;
  assert.equal(store.mutate('chat',b,{operation:'react',id:first.id,emoji:'❤️'}).status,200);
  assert.equal(store.snapshot('chat',a).messages[0].reactions,undefined);
  time+=2000;
  const reply=store.mutate('chat',b,{operation:'post',text:'sample reply',replyTo:first.id}).messages[1];
  assert.equal(reply.replyTo,first.id);
  assert.equal(reply.from,undefined);
});

const surveyQuestions=[
  {type:'single',title:'好きな色',required:true,options:['青','緑']},
  {type:'multiple',title:'選択',required:true,options:['A','B','C']},
  {type:'text',title:'コメント',required:false,options:[]},
];
test('survey draft, publication, answer validation, private aggregates and closing',async t=>{
  let time=1700000000000;
  const surveys=createDemoSurveys({now:()=>time});
  const request=await launch(t,createDemoAuth(credentials,{now:()=>time,surveys}));
  const login=async(role,password)=>(await(await request('/auth/login',{method:'POST',body:{role,password}})).json());
  const visitor=await login('visitor','visitor-test'),admin=await login('admin','admin-test');
  const get=token=>request('/surveys',{token});
  const post=(token,body)=>request('/surveys',{method:'POST',token,body});
  const create={operation:'create',title:'検証アンケート',questions:surveyQuestions};
  assert.equal(visitor.surveysEnabled,true);
  assert.equal((await get()).status,401);
  assert.equal((await post(visitor.token,create)).status,403);
  assert.equal((await post(admin.token,{...create,questions:[{...surveyQuestions[0],options:['a','a']}]})).status,400);
  const draft=(await(await post(admin.token,create)).json()).surveys[0];
  assert.equal(draft.status,'draft');
  assert.deepEqual((await(await get(visitor.token)).json()).surveys,[]);
  const answer={operation:'answer',id:draft.id,answers:[0,[0,2],'テスト回答']};
  assert.equal((await post(visitor.token,answer)).status,404);
  assert.equal((await post(admin.token,{operation:'publish',id:draft.id})).status,200);
  const open=(await(await get(visitor.token)).json()).surveys[0];
  assert.equal(open.status,'open');
  assert.equal(open.results,undefined);assert.equal(open.responseCount,undefined);
  assert.equal((await post(admin.token,answer)).status,403);
  assert.equal((await post(visitor.token,{...answer,answers:[null,[1],null]})).status,400);
  assert.equal((await post(visitor.token,{...answer,answers:[0,[1,1],null]})).status,400);
  assert.equal((await post(visitor.token,{...answer,answers:[2,[1],null]})).status,400);
  assert.equal((await post(visitor.token,{...answer,answers:[0,[],null]})).status,400);
  const submitted=(await(await post(visitor.token,answer)).json()).surveys[0];
  assert.equal(submitted.answered,true);
  assert.equal(submitted.results,undefined);
  assert.equal((await post(visitor.token,answer)).status,409);
  const second=await login('visitor','visitor-test');
  assert.equal((await post(second.token,{...answer,answers:[1,[1,2],null]})).status,200);
  const stats=(await(await get(admin.token)).json()).surveys[0];
  assert.equal(stats.responseCount,2);
  assert.deepEqual(stats.results,[{answered:2,counts:[1,1]},{answered:2,counts:[1,1,2]},{answered:1,texts:['テスト回答']}]);
  assert.equal((await post(admin.token,{operation:'delete',id:draft.id})).status,409);
  assert.equal((await post(visitor.token,{operation:'close',id:draft.id})).status,403);
  assert.equal((await post(admin.token,{operation:'close',id:draft.id})).status,200);
  const third=await login('visitor','visitor-test');
  assert.equal((await post(third.token,answer)).status,409);
  const other=(await(await post(admin.token,create)).json()).surveys[1];
  assert.equal((await post(admin.token,{operation:'delete',id:other.id})).status,200);
  const preflight=await request('/surveys',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization, content-type'}});
  assert.equal(preflight.status,204);
  assert.equal((await request('/surveys',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-other'}})).status,403);
  assert.equal((await post(admin.token,{...create,title:'x'.repeat(8200)})).status,413);
  time+=30*60*1000;
  assert.equal((await get(visitor.token)).status,401);
});
test('survey opt-in, schema and independent memory bounds',async t=>{
  assert.throws(()=>createDemoAuth(credentials,{surveys:createDemoSurveys(),readItems:async()=>[]}));
  const request=await launch(t,createDemoAuth(credentials));
  const session=await(await request('/auth/login',{method:'POST',body:{role:'admin',password:'admin-test'}})).json();
  assert.equal(session.surveysEnabled,undefined);
  assert.equal((await request('/surveys',{token:session.token})).status,403);
  const store=createDemoSurveys(),admin={role:'admin'};
  const base={operation:'create',title:'sample',questions:surveyQuestions};
  assert.equal(store.mutate(admin,{...base,questions:[]}).status,400);
  assert.equal(store.mutate(admin,{...base,questions:[{...surveyQuestions[2],options:['a']}]}).status,400);
  for(let i=0;i<20;i++)assert.equal(store.mutate(admin,base).status,200);
  assert.equal(store.mutate(admin,base).status,409);
  const id=store.snapshot(admin).surveys[0].id;
  assert.equal(store.mutate(admin,{operation:'publish',id}).status,200);
  for(let i=0;i<100;i++)assert.equal(store.mutate({role:'visitor'},{operation:'answer',id,answers:[0,[1],null]}).status,200);
  assert.equal(store.mutate({role:'visitor'},{operation:'answer',id,answers:[0,[1],null]}).status,409);
  assert.equal(createDemoSurveys().snapshot(admin).surveys.length,0);
});

test('entertainment catalog requires authenticated opt-in and is read-only',async t=>{
  const request=await launch(t,createDemoAuth(credentials,{entertainment:createDemoEntertainment()}));
  assert.equal((await request('/entertainment')).status,401);
  const visitor=await(await request('/auth/login',{method:'POST',body:{role:'visitor',password:'visitor-test'}})).json();
  assert.equal(visitor.entertainmentEnabled,true);
  const data=await(await request('/entertainment',{token:visitor.token})).json();
  assert.equal(data.games.length,13);assert.equal(data.tracks.length,10);
  assert.ok(data.tracks.every(t=>t.src===null));
  assert.equal((await request('/entertainment',{method:'POST',token:visitor.token,body:{url:'https://example.com'}})).status,405);
  assert.equal((await request('/entertainment?url=https://example.com',{token:visitor.token})).status,404);
  await request('/auth/logout',{method:'POST',token:visitor.token});
  assert.equal((await request('/entertainment',{token:visitor.token})).status,401);
  const disabled=await launch(t,createDemoAuth(credentials));
  const other=await(await disabled('/auth/login',{method:'POST',body:{role:'visitor',password:'visitor-test'}})).json();
  assert.equal(other.entertainmentEnabled,undefined);
  assert.equal((await disabled('/entertainment',{token:other.token})).status,403);
});
