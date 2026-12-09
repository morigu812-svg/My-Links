import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createApiServer,parseOrigins} from './server.mjs';
import {createMigrationCheck,migrationCheckFromEnv,migrationCheckPath} from './migration-check.mjs';

const issuer='isolated-test-fixture',key='a1'.repeat(32),time=1700000000000;
const token='12345678-1234-1234-1234-123456789abc'.repeat(2);
const proof=(overrides={})=>({v:1,aud:'linkbase-oracle-migration-check-v1',iss:issuer,iat:time,nonce:'b'.repeat(32),role:'visitor',expiresAt:time+60000,gate:'ready',linkCount:2,categoryCount:1,...overrides});
function sign(value,secret=key){
  const payload=JSON.stringify(value);
  return {payload,signature:createHmac('sha256',secret).update(payload,'utf8').digest('hex')};
}
async function launch(t,handler){
  const server=createApiServer({allowedOrigins:parseOrigins('https://example.com'),migrationCheck:handler});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  return (envelope,options={})=>fetch(base+migrationCheckPath,{
    method:'POST',headers:{'Content-Type':'application/json',...options.headers},
    ...(envelope===undefined?{}:{body:JSON.stringify(envelope)}),...Object.fromEntries(Object.entries(options).filter(([k])=>k!=='headers')),
  });
}
test('signed migration check requires explicit enablement, valid server proof and fresh nonce',async t=>{
  assert.equal(migrationCheckFromEnv({}),null);
  assert.throws(()=>migrationCheckFromEnv({ORACLE_MIGRATION_CHECK_ENABLED:'1'}));
  const disabled=await launch(t,null);
  assert.equal((await disabled(sign(proof()))).status,404);
  const request=await launch(t,createMigrationCheck({issuer,key,now:()=>time}));
  assert.equal((await request(undefined,{method:'GET'})).status,405);
  assert.equal((await request(undefined,{method:'OPTIONS',headers:{Origin:'https://example.com'}})).status,403);
  assert.equal((await request(sign(proof()),{headers:{Origin:'https://example.com'}})).status,403);
  assert.equal((await request(sign(proof(),'b2'.repeat(32)))).status,401);
  const altered=sign(proof());altered.payload=JSON.stringify(proof({role:'admin'}));
  assert.equal((await request(altered)).status,401);
  const accepted=await request(sign(proof()));
  assert.equal(accepted.status,200);
  assert.deepEqual(await accepted.json(),{ok:true,service:'linkbase',migrationCheck:true,role:'visitor',expiresAt:time+60000,gate:'ready',linkCount:2,categoryCount:1});
  assert.equal((await request(sign(proof()))).status,409);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),iat:time-30001})))).status,401);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),iat:time+30001})))).status,401);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),expiresAt:time})))).status,401);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),iss:'other-deployment'})))).status,400);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),aud:'wrong'})))).status,400);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),role:'audit'})))).status,400);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),gate:'terms'})))).status,400);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),role:'admin',gate:'profile',linkCount:0,categoryCount:0})))).status,400);
  assert.equal((await request(sign(proof({nonce:'c'.repeat(32),gate:'terms',linkCount:0,categoryCount:0})))).status,200);
  assert.equal((await request(sign(proof({nonce:'d'.repeat(32),token})))).status,400);
  assert.equal((await request({payload:'a'.repeat(4200),signature:'a'.repeat(64)})).status,413);
});
const gasSource=readFileSync(new URL('./legacy/OracleSessionCheck.gs',import.meta.url),'utf8');
function fixture({role='VISITOR',gate='ready',enabled=true,revoked=false,invalidResponse=false}={}){
  const props={ORACLE_MIGRATION_CHECK_ENABLED:enabled?'1':'0',ORACLE_MIGRATION_API_ORIGIN:'https://oracle.example',ORACLE_MIGRATION_ISSUER:issuer,ORACLE_MIGRATION_SHARED_KEY:key};
  let requests=[],checks=[],linkCalls=0;
  const context={
    Date:{now:()=>time},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},
    Utilities:{getUuid:()=> 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',Charset:{UTF_8:'UTF-8'},
      computeHmacSha256Signature:(payload,secret)=>[...createHmac('sha256',secret).update(payload,'utf8').digest()].map(b=>b>127?b-256:b)},
    isSessionValid_:(r,t)=>{checks.push(r);return t===token&&r===role&&!(revoked&&linkCalls>0);},
    cachedSessionDeadline_:(r,t)=>{assert.equal(r,role);assert.equal(t,token);return time+60000;},
    getLinks:(...args)=>{
      assert.deepEqual(args,[token]);linkCalls++;
      return gate==='ready'?{links:[{url:'https://not-transmitted.example',title:'private sample'},{id:'sample'}],categories:['test']}:
        {links:[],categories:[],[gate+'Required']:true};
    },
    UrlFetchApp:{fetch:(url,options)=>{
      requests.push({url,options});
      assert.equal(url,'https://oracle.example'+migrationCheckPath);
      assert.equal(options.followRedirects,false);assert.equal(options.validateHttpsCertificates,true);
      const envelope=JSON.parse(options.payload),p=JSON.parse(envelope.payload);
      assert.deepEqual(envelope,sign(p));
      assert.ok(!options.payload.includes(token));assert.ok(!options.payload.includes('not-transmitted'));assert.ok(!options.payload.includes(key));
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,service:'linkbase',migrationCheck:true,
        role:p.role,expiresAt:p.expiresAt,gate:p.gate,linkCount:invalidResponse?999:p.linkCount,categoryCount:p.categoryCount})};
    }},
  };
  return {check:runInNewContext(gasSource+'\noracleCheckMigrationSession;',context),requests,checks,get linkCalls(){return linkCalls;}};
}
test('GAS migration companion preserves authoritative role, existing gates and expiry',()=>{
  for(const gate of ['ready','terms','profile','reply']){
    const f=fixture({gate});
    const data=f.check(token);
    assert.equal(data.role,'visitor');assert.equal(data.gate,gate);
    assert.equal(data.linkCount,gate==='ready'?2:0);
    assert.deepEqual(f.checks,['ADMIN','VISITOR','VISITOR']);
    assert.equal(f.linkCalls,1);assert.equal(f.requests.length,1);
  }
  const admin=fixture({role:'ADMIN'});
  assert.equal(admin.check(token).role,'admin');assert.deepEqual(admin.checks,['ADMIN','ADMIN']);
  const audit=fixture({role:'AUDIT'});
  assert.throws(()=>audit.check(token));assert.equal(audit.linkCalls,0);assert.equal(audit.requests.length,0);
  const invalid=fixture();assert.throws(()=>invalid.check('fake-token'));assert.equal(invalid.requests.length,0);
  const disabled=fixture({enabled:false});assert.throws(()=>disabled.check(token));assert.equal(disabled.checks.length,0);
  const revoked=fixture({revoked:true});assert.throws(()=>revoked.check(token));assert.equal(revoked.requests.length,0);
  const wrong=fixture({invalidResponse:true});assert.throws(()=>wrong.check(token));
});
test('existing session deadline rule is retained, not replaced by demo TTL',()=>{
  const source=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
  const start=source.indexOf('function sessionLocalMillis_(now)');
  const end=source.indexOf('function nightSessionPossible_(now)',start);
  assert.ok(start>=0&&end>start);
  const ttl=source.match(/^const SESSION_TTL_SECONDS = (.*);$/m);
  assert.ok(ttl);
  const deadline=runInNewContext('const SESSION_TTL_SECONDS = '+ttl[1]+';\n'+source.slice(start,end)+'\nsessionDeadline_;');
  const at=s=>Date.parse(s+'+09:00');
  assert.equal(deadline(at('2026-12-09T10:00:00')),at('2026-12-09T10:30:00'));
  assert.equal(deadline(at('2026-12-09T19:00:00')),at('2026-12-10T07:00:00'));
  assert.equal(deadline(at('2026-12-09T06:00:00')),at('2026-12-09T07:00:00'));
  assert.equal(deadline(at('2026-12-09T17:40:00')),at('2026-12-10T07:00:00'));
});
