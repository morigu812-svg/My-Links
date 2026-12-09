// Run the real API process or Docker image on an isolated loopback port.
// Uses generated throwaway credentials only. Does not contact GAS, Sheets or OCI.
import assert from 'node:assert/strict';
import {createHmac,randomBytes,scryptSync} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {createRehearsalSet} from '../legacy/rehearsal-set.mjs';
import {makeRehearsalFixture} from '../legacy/rehearsal-fixture.mjs';

const mode=process.argv[2]||'--node';
if(!['--node','--docker'].includes(mode))throw Error('Use --node or --docker');
const root=fileURLToPath(new URL('../',import.meta.url));
const tag='linkbase-oracle-smoke:'+randomBytes(6).toString('hex');
const name='linkbase-oracle-smoke-'+randomBytes(6).toString('hex');
const volume=name+'-data';
const origin='https://gas-test.example';
const password=()=>randomBytes(24).toString('base64url');
const hash=p=>{const salt=randomBytes(16);return salt.toString('hex')+':'+scryptSync(p,salt,32).toString('hex');};
const visitorPassword=password(),adminPassword=password(),key=randomBytes(32).toString('hex');
const env={
  NODE_ENV:'production',ALLOWED_ORIGINS:origin,
  DEMO_VISITOR_HASH:hash(visitorPassword),DEMO_ADMIN_HASH:hash(adminPassword),
  DEMO_MUTATIONS:'1',DEMO_COMMUNICATIONS:'1',DEMO_SURVEYS:'1',DEMO_ENTERTAINMENT:'1',
  ORACLE_MIGRATION_CHECK_ENABLED:'1',ORACLE_MIGRATION_ISSUER:'ci-smoke-test',
  ORACLE_MIGRATION_SHARED_KEY:key,
};
const docker=(args,options={})=>execFileSync('docker',args,{timeout:120000,encoding:'utf8',...options});
async function choosePort(){
  const s=createServer();
  await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
  const port=s.address().port;
  await new Promise(resolve=>s.close(resolve));return port;
}
let child,dir,created=false,built=false,volumeCreated=false,base;
async function request(path,{method='GET',body,token,withOrigin=true,headers={}}={}){
  return fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(3000),
    headers:{...(withOrigin?{Origin:origin}:{}),...(token?{Authorization:'Bearer '+token}:{}),
      ...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
    ...(body===undefined?{}:{body:JSON.stringify(body)})});
}
const prefix='/api/v1/linkbase/demo';
async function json(path,options){
  const response=await request(path,options);
  assert.equal(response.status,200,'Unexpected HTTP status for '+path);
  const data=await response.json();assert.equal(data.ok,true);return data;
}
async function ready(){
  for(let i=0;i<50;i++){
    if(child&&(child.exitCode!==null||child.signalCode!==null))throw Error('API process stopped');
    try{const r=await request('/health',{withOrigin:false});if(r.status===200&&
      (await r.json()).service==='link-base-cloud')return;}catch{}
    await delay(200);
  }
  throw Error('API did not become healthy');
}
try{
  dir=mkdtempSync(join(tmpdir(),'linkbase-smoke-'));
  const rehearsalDir=join(dir,'rehearsal');
  createRehearsalSet(rehearsalDir,makeRehearsalFixture());
  if(mode==='--docker'){
    docker(['build','--tag',tag,root],{stdio:'inherit'});built=true;
    const user=docker(['image','inspect','--format','{{.Config.User}}',tag]).trim();
    assert.equal(user,'node','Container must run as unprivileged node user');
    const envPath=join(dir,'env');
    writeFileSync(envPath,Object.entries({...env,DEMO_DATA_DIR:'/app/data'}).map(([k,v])=>k+'='+v).join('\n')+'\n',{mode:0o600});
    docker(['volume','create',volume]);volumeCreated=true;
    docker(['run','--detach','--name',name,'--env-file',envPath,'--read-only',
      '--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','128',
      '--memory','256m','--cpus','1','--mount','type=volume,src='+volume+',dst=/app/data','--publish','127.0.0.1::8080',tag]);
    created=true;
    const published=docker(['port',name,'8080/tcp']).trim();
    assert.match(published,/^127\.0\.0\.1:\d+$/);
    base='http://'+published;
  }else{
    const port=await choosePort();
    child=spawn(process.execPath,[join(root,'server.mjs')],{
      env:{...env,HOST:'127.0.0.1',PORT:String(port),DEMO_REHEARSAL_DIR:rehearsalDir},stdio:['ignore','ignore','ignore']});
    base='http://127.0.0.1:'+port;
  }
  await ready();
  console.log('PASS: actual API startup and health');
  assert.equal((await request(prefix+'/items')).status,401);
  assert.equal((await request('/health',{headers:{Origin:'https://not-approved.example'}})).status,403);
  const preflight=await request(prefix+'/auth/login',{method:'OPTIONS',headers:{
    'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  const login=(role,password)=>json(prefix+'/auth/login',{method:'POST',body:{role,password}});
  const visitor=await login('visitor',visitorPassword),admin=await login('admin',adminPassword);
  assert.equal(visitor.role,'visitor');assert.equal(admin.role,'admin');
  assert.equal(visitor.rehearsalEnabled,undefined);
  assert.equal((await request(prefix+'/admin/rehearsal',{token:visitor.token})).status,403);
  if(mode==='--node'){
    assert.equal(admin.rehearsalEnabled,true);
    assert.equal((await json(prefix+'/admin/rehearsal',{token:admin.token})).report.databases,9);
  }else{
    assert.equal(admin.rehearsalEnabled,undefined);
    assert.equal((await request(prefix+'/admin/rehearsal',{token:admin.token})).status,403);
  }
  const items=await json(prefix+'/items',{token:admin.token});
  assert.equal(items.canEdit,true);
  const body={operation:'create',revision:items.revision,title:'Synthetic smoke item',category:'Test'};
  assert.equal((await request(prefix+'/admin/items',{method:'POST',token:visitor.token,body})).status,403);
  const result=await json(prefix+'/admin/items',{method:'POST',token:admin.token,body});
  assert.equal(result.items.length,items.items.length+1);
  assert.equal((await json(prefix+'/items',{token:visitor.token})).items.length,result.items.length);
  console.log('PASS: auth, CORS, role checks and synthetic data mutation');
  const notice=await json(prefix+'/notices',{method:'POST',token:admin.token,body:{operation:'post',title:'Smoke',text:'Synthetic notice'}});
  assert.equal(notice.notices.length,1);
  assert.equal((await json(prefix+'/notices',{token:visitor.token})).notices.length,1);
  const chat=await json(prefix+'/chat',{method:'POST',token:visitor.token,body:{operation:'post',text:'Synthetic message'}});
  assert.equal(chat.messages.length,1);
  const draft=(await json(prefix+'/surveys',{method:'POST',token:admin.token,body:{operation:'create',title:'Smoke survey',
    questions:[{type:'single',title:'Choose',required:true,options:['A','B']}]}})).surveys[0];
  await json(prefix+'/surveys',{method:'POST',token:admin.token,body:{operation:'publish',id:draft.id}});
  await json(prefix+'/surveys',{method:'POST',token:visitor.token,body:{operation:'answer',id:draft.id,answers:[0]}});
  assert.equal((await json(prefix+'/surveys',{token:admin.token})).surveys[0].responseCount,1);
  const entertainment=await json(prefix+'/entertainment',{token:visitor.token});
  assert.equal(entertainment.games.length,13);assert.equal(entertainment.tracks.length,10);
  assert.ok(entertainment.tracks.every(t=>t.src===null));
  console.log('PASS: notices, chat, survey and entertainment catalog');
  const time=Date.now();
  const payload=JSON.stringify({v:1,aud:'linkbase-oracle-migration-check-v1',iss:env.ORACLE_MIGRATION_ISSUER,
    iat:time,nonce:randomBytes(16).toString('hex'),role:'visitor',expiresAt:time+60000,gate:'ready',linkCount:2,categoryCount:1});
  const signed={payload,signature:createHmac('sha256',key).update(payload,'utf8').digest('hex')};
  const check='/api/v1/linkbase/migration/check';
  assert.equal((await request(check,{method:'POST',body:signed})).status,403);
  assert.equal((await request(check,{method:'POST',body:{...signed,signature:'0'.repeat(64)},withOrigin:false})).status,401);
  assert.equal((await json(check,{method:'POST',body:signed,withOrigin:false})).migrationCheck,true);
  assert.equal((await request(check,{method:'POST',body:signed,withOrigin:false})).status,409);
  await json(prefix+'/auth/logout',{method:'POST',token:visitor.token});
  assert.equal((await request(prefix+'/items',{token:visitor.token})).status,401);
  console.log('PASS: migration proof, replay rejection and logout');
  if(mode==='--docker'){
    assert.equal(result.persistent,true);
    // Recreate the container, rather than retaining its writable layer.
    docker(['rm','--force',name]);created=false;
    docker(['run','--detach','--name',name,'--env-file',join(dir,'env'),'--read-only',
      '--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','128',
      '--memory','256m','--cpus','1','--mount','type=volume,src='+volume+',dst=/app/data','--publish','127.0.0.1::8080',tag]);
    created=true;
    const published=docker(['port',name,'8080/tcp']).trim();
    assert.match(published,/^127\.0\.0\.1:\d+$/);
    base='http://'+published;
    await ready();
    assert.equal((await request(prefix+'/items',{token:admin.token})).status,401);
    const fresh=await login('admin',adminPassword);
    const restored=await json(prefix+'/items',{token:fresh.token});
    assert.equal(restored.persistent,true);
    assert.equal(restored.revision,result.revision);
    assert.deepEqual(restored.items,result.items);
    assert.deepEqual((await json(prefix+'/notices',{token:fresh.token})).notices,notice.notices);
    const restoredSurvey=(await json(prefix+'/surveys',{token:fresh.token})).surveys[0];
    assert.equal(restoredSurvey.id,draft.id);assert.equal(restoredSurvey.status,'open');
    assert.equal(restoredSurvey.responseCount,1);
    assert.deepEqual(restoredSurvey.results,[{answered:1,counts:[1,0]}]);
    assert.deepEqual((await json(prefix+'/chat',{token:fresh.token})).messages,[]);
    assert.equal((await request(prefix+'/admin/items',{method:'POST',token:fresh.token,body})).status,409);
    console.log('PASS: named-volume items/notices/surveys recovery, ephemeral chat and old session invalidation');
    // Separate inspection-only container. Match the non-root CI operator who owns
    // the private fixture, rather than relaxing its permissions. Mount read-only.
    const uid=process.getuid?.(),gid=process.getgid?.();
    assert.ok(Number.isInteger(uid)&&uid>0&&Number.isInteger(gid),'Non-root smoke operator required');
    docker(['rm','--force',name]);created=false;
    docker(['run','--detach','--name',name,'--user',uid+':'+gid,
      '--env-file',join(dir,'env'),'--env','DEMO_DATA_DIR=','--env','DEMO_REHEARSAL_DIR=/app/rehearsal',
      '--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','128',
      '--memory','256m','--cpus','1','--mount','type=bind,src='+rehearsalDir+',dst=/app/rehearsal,readonly',
      '--publish','127.0.0.1::8080',tag]);
    created=true;
    base='http://'+docker(['port',name,'8080/tcp']).trim();
    await ready();
    const inspected=await login('admin',adminPassword);
    assert.equal(inspected.rehearsalEnabled,true);
    assert.equal((await json(prefix+'/admin/rehearsal',{token:inspected.token})).report.databases,9);
    console.log('PASS: non-root Docker read-only rehearsal mount and real worker inspection');
  }
  console.log('SMOKE_OK '+mode);
}finally{
  if(child&&child.exitCode===null&&child.signalCode===null){
    child.kill('SIGTERM');
    await Promise.race([new Promise(resolve=>child.once('exit',resolve)),delay(1500)]);
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
  }
  if(created)docker(['rm','--force',name],{stdio:'ignore'});
  if(volumeCreated)docker(['volume','rm',volume],{stdio:'ignore'});
  if(built)docker(['image','rm',tag],{stdio:'ignore'});
  if(dir)rmSync(dir,{recursive:true,force:true});
}
