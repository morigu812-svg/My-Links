import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { createPersistentDemoStore } from './demo-persistence.mjs';

const dbName='linkbase-demo-items.sqlite';
const create=revision=>({operation:'create',revision,title:'検証用資料',category:'テスト'});
const temporary=()=>mkdtempSync(join(tmpdir(),'linkbase-persist-'));

test('durable CRUD, revisions, concurrent connections and failed writes',()=>{
  const dir=temporary();let first,second;
  try{
    first=createPersistentDemoStore(dir);
    assert.equal(first.persistent,true);
    assert.equal(first.snapshot().revision,0);
    const initial=first.snapshot().items.length;
    const result=first.mutate(create(0));
    assert.equal(result.status,200);
    const item=result.items.at(-1);
    assert.equal(result.revision,1);
    second=createPersistentDemoStore(dir);
    assert.deepEqual(second.snapshot(),first.snapshot());
    assert.equal(second.mutate(create(0)).status,409);
    const edited=second.mutate({operation:'update',revision:1,id:item.id,title:'更新済み',category:'テスト'});
    assert.equal(edited.status,200);
    assert.equal(first.snapshot().items.at(-1).title,'更新済み');
    assert.equal(first.snapshot().revision,2);
    const other=new DatabaseSync(join(dir,dbName));
    try{
      other.exec('BEGIN IMMEDIATE');
      assert.equal(first.mutate(create(2)).status,503);
      assert.equal(first.snapshot().revision,2);
      other.exec('ROLLBACK');
    }finally{other.close();}
    first.close();first=null;second.close();second=null;
    first=createPersistentDemoStore(dir);
    assert.equal(first.snapshot().items.at(-1).title,'更新済み');
    assert.equal(first.snapshot().revision,2);
    assert.equal(first.mutate({operation:'delete',revision:2,id:item.id}).status,200);
    first.close();first=null;
    second=createPersistentDemoStore(dir);
    assert.equal(second.snapshot().items.length,initial);
    assert.equal(second.snapshot().revision,3);
    assert.equal(second.mutate(create(2)).status,409);
  }finally{first?.close();second?.close();rmSync(dir,{recursive:true,force:true});}
});

test('corrupt, unrelated, invalid and insecure files are not silently replaced',()=>{
  const dir=temporary();
  try{
    const corrupt=join(dir,'corrupt');mkdirSync(corrupt,{mode:0o700});
    const path=join(corrupt,dbName);
    const sentinel='not a database';
    writeFileSync(path,sentinel,{mode:0o600});
    assert.throws(()=>createPersistentDemoStore(corrupt));
    assert.equal(readFileSync(path,'utf8'),sentinel);
    const foreign=join(dir,'foreign');mkdirSync(foreign,{mode:0o700});
    const foreignPath=join(foreign,dbName);
    writeFileSync(foreignPath,'',{mode:0o600});
    const db=new DatabaseSync(foreignPath);
    db.exec("CREATE TABLE unrelated (value TEXT); INSERT INTO unrelated VALUES ('keep');");db.close();
    assert.throws(()=>createPersistentDemoStore(foreign));
    const check=new DatabaseSync(foreignPath);
    try{assert.equal(check.prepare('SELECT value FROM unrelated').get().value,'keep');}finally{check.close();}
    const invalid=join(dir,'invalid');
    createPersistentDemoStore(invalid).close();
    const bad=new DatabaseSync(join(invalid,dbName));
    bad.exec("UPDATE demo_items_state SET items='[]',revision=1; DELETE FROM demo_items_state;");bad.close();
    assert.throws(()=>createPersistentDemoStore(invalid));
    const loose=join(dir,'loose');mkdirSync(loose,{mode:0o700});chmodSync(loose,0o755);
    assert.throws(()=>createPersistentDemoStore(loose));
    const symlink=join(dir,'symlink');mkdirSync(symlink,{mode:0o700});
    symlinkSync(path,join(symlink,dbName));
    assert.throws(()=>createPersistentDemoStore(symlink));
    assert.equal(readFileSync(path,'utf8'),sentinel);
    assert.throws(()=>createPersistentDemoStore('relative/path'));
  }finally{rmSync(dir,{recursive:true,force:true});}
});

const password=()=>randomBytes(24).toString('base64url');
const hash=p=>{const salt=randomBytes(16);return salt.toString('hex')+':'+scryptSync(p,salt,32).toString('hex');};
const script=fileURLToPath(new URL('./server.mjs',import.meta.url));
async function port(){
  const s=createServer();await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
  const result=s.address().port;await new Promise(resolve=>s.close(resolve));return result;
}
async function stop(child){
  if(!child||child.exitCode!==null||child.signalCode!==null)return;
  const exit=once(child,'exit');child.kill('SIGTERM');
  const timer=setTimeout(()=>child.kill('SIGKILL'),3000);
  try{await exit;}finally{clearTimeout(timer);}
}
test('actual server restart restores item records and revokes old sessions', {timeout:25000},async()=>{
  const dir=temporary();let child;
  const admin=password(),visitor=password();
  const env={NODE_ENV:'production',HOST:'127.0.0.1',DEMO_MUTATIONS:'1',DEMO_DATA_DIR:dir,
    DEMO_ADMIN_HASH:hash(admin),DEMO_VISITOR_HASH:hash(visitor)};
  let base;
  async function start(){
    const p=await port();base='http://127.0.0.1:'+p;
    child=spawn(process.execPath,[script],{env:{...env,PORT:String(p)},stdio:'ignore'});
    for(let i=0;i<50;i++){
      if(child.exitCode!==null||child.signalCode!==null)throw Error('Server exited');
      try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
      await delay(100);
    }
    throw Error('Server failed to start');
  }
  async function request(path,{token,body}={}){
    return fetch(base+'/api/v1/linkbase/demo'+path,{method:body?'POST':'GET',
      headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(3000)});
  }
  async function json(path,options){const response=await request(path,options);assert.equal(response.status,200);return response.json();}
  const login=(role,pw)=>json('/auth/login',{body:{role,password:pw}});
  try{
    await start();
    const old=(await login('admin',admin)).token;
    const record=await json('/admin/items',{token:old,body:create(0)});
    assert.equal(record.persistent,true);assert.equal(record.revision,1);
    await stop(child);child=null;
    await start();
    assert.equal((await request('/items',{token:old})).status,401);
    const fresh=(await login('admin',admin)).token;
    const recovered=await json('/items',{token:fresh});
    assert.equal(recovered.persistent,true);assert.equal(recovered.revision,1);
    assert.deepEqual(recovered.items,record.items);
    assert.equal((await request('/admin/items',{token:fresh,body:create(0)})).status,409);
    const v=(await login('visitor',visitor)).token;
    const seen=await json('/items',{token:v});
    assert.deepEqual(seen.items,record.items);
    assert.equal(seen.revision,undefined);assert.equal(seen.persistent,undefined);
    assert.equal((await request('/admin/items',{token:v,body:create(1)})).status,403);
  }finally{await stop(child);rmSync(dir,{recursive:true,force:true});}
});
