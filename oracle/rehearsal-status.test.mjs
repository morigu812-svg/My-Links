import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApiServer,parseOrigins} from './server.mjs';
import {demoCredentials,createDemoAuth} from './demo-auth.mjs';
import {createRehearsalStatus,normalizeRehearsalReport} from './rehearsal-status.mjs';
import {createRehearsalSet} from './legacy/rehearsal-set.mjs';
import {makeRehearsalFixture} from './legacy/rehearsal-fixture.mjs';

const origin='https://fixture.example',prefix='/api/v1/linkbase/demo';
const hash=p=>{const salt=Buffer.alloc(16,1);return salt.toString('hex')+':'+scryptSync(p,salt,32).toString('hex');};
const credentials=demoCredentials({DEMO_ADMIN_HASH:hash('fixture-admin'),DEMO_VISITOR_HASH:hash('fixture-visitor')});
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'rehearsal-status-')),directory=join(root,'set');
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const report=createRehearsalSet(directory,makeRehearsalFixture());
  return {directory,report};
}
async function launch(t,options){
  const server=createApiServer({allowedOrigins:parseOrigins(origin),demoAuth:createDemoAuth(credentials,options)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const request=(path,{method='GET',token,body,headers={}}={})=>fetch(base+prefix+path,{
    method,headers:{Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{}),...headers},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  const login=async role=>(await request('/auth/login',{method:'POST',body:{role,password:'fixture-'+role}})).json();
  return {request,login};
}
test('rehearsal status validates real SQLite files in a worker and coalesces concurrent inspections',async t=>{
  const {directory,report}=fixture(t),provider=createRehearsalStatus(directory);
  const values=await Promise.all(Array.from({length:8},()=>provider()));
  const expected=values[0];
  assert.deepEqual(expected,normalizeRehearsalReport({...report,checkedAt:expected.checkedAt}));
  for(const value of values)assert.deepEqual(value,expected);
  const cached=await provider();assert.deepEqual(cached,expected);
  assert.throws(()=>createRehearsalStatus('relative'));
  assert.throws(()=>normalizeRehearsalReport({...expected,counts:{...expected.counts,path:'private'}}));
  assert.throws(()=>normalizeRehearsalReport({...expected,databases:10}));
  assert.throws(()=>normalizeRehearsalReport({...expected,checkedAt:'invalid'}));
  const path=join(directory,'rehearsal-links.sqlite');
  const bytes=readFileSync(path);bytes[bytes.length-1]^=1;writeFileSync(path,bytes);
  // A fresh provider must reject a corrupt set and never fall back to an old report.
  await assert.rejects(createRehearsalStatus(directory)(),/unavailable/);
  await assert.rejects(createRehearsalStatus(join(directory,'missing'))(),/unavailable/);
});
test('real HTTP report is opt-in, fixed-route, GET-only, authenticated and administrator-only',async t=>{
  const {directory,report}=fixture(t);
  let calls=0;const provider=createRehearsalStatus(directory);
  const {request,login}=await launch(t,{readRehearsal:()=>{calls++;return provider();}});
  const path='/admin/rehearsal';
  assert.equal((await request(path)).status,401);
  const visitor=await login('visitor'),admin=await login('admin');
  assert.equal(visitor.rehearsalEnabled,undefined);assert.equal(admin.rehearsalEnabled,true);
  assert.equal((await request(path,{token:visitor.token})).status,403);
  assert.equal((await request(path,{token:admin.token,headers:{Origin:'https://wrong.example'}})).status,403);
  assert.equal((await request(path+'?directory=anything',{token:admin.token})).status,404);
  assert.equal((await request(path,{method:'POST',token:admin.token,body:{}})).status,405);
  assert.equal(calls,0);
  assert.equal((await request(path,{method:'OPTIONS',headers:{'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}})).status,204);
  const result=await request(path,{token:admin.token});
  assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'no-store');
  const body=await result.json();
  assert.deepEqual(body.report.counts,report.counts);assert.equal(body.report.databases,9);
  assert.ok(!JSON.stringify(body).includes(directory));assert.ok(!JSON.stringify(body).includes('example.invalid'));
  assert.equal(calls,1);
  const disabled=await launch(t,{});
  const noReport=await disabled.login('admin');
  assert.equal(noReport.rehearsalEnabled,undefined);
  assert.equal((await disabled.request(path,{token:noReport.token})).status,403);
  assert.throws(()=>createDemoAuth(credentials,{readItems:async()=>[],readRehearsal:provider}));
});
test('rehearsal provider failure is generic and pending report is denied after logout or expiry',async t=>{
  const {directory}=fixture(t);
  const report=await createRehearsalStatus(directory)();
  let finish,entered,clock=1000;
  let started=new Promise(resolve=>{entered=resolve;});
  let error=false;
  const {request,login}=await launch(t,{now:()=>clock,readRehearsal:()=>{
    if(error)throw Error('private file name and path');
    entered();
    return new Promise(resolve=>{finish=resolve;});
  }});
  const path='/admin/rehearsal';
  let admin=await login('admin');
  let response=request(path,{token:admin.token});
  await started;
  await request('/auth/logout',{method:'POST',token:admin.token});
  finish(report);assert.equal((await response).status,401);
  admin=await login('admin');started=new Promise(resolve=>{entered=resolve;});
  response=request(path,{token:admin.token});await started;
  clock+=30*60*1000;finish(report);assert.equal((await response).status,401);
  admin=await login('admin');error=true;
  const failed=await request(path,{token:admin.token});
  assert.equal(failed.status,503);assert.deepEqual(await failed.json(),{ok:false,error:'demo_data_unavailable'});
});
