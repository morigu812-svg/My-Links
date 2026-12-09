import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,existsSync,rmSync,copyFileSync,chmodSync,symlinkSync,lstatSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createRehearsalSet,inspectRehearsalSet,backupRehearsalSet,restoreRehearsalSet} from './legacy/rehearsal-set.mjs';
import {makeRehearsalFixture} from './legacy/rehearsal-fixture.mjs';

const root=()=>mkdtempSync(join(tmpdir(),'oracle-rehearsal-set-'));
const manifestName='rehearsal-set.json';
const readManifest=dir=>JSON.parse(readFileSync(join(dir,manifestName),'utf8'));
const expectedCounts={links:1,official:1,trash:1,memos:1,favorites:1,viewCounts:1,commonScores:1,worldPlayers:1,
  worldScores:1,miniSaveFields:2,miniTransferCodes:0,worldSaves:3};
const withRoot=run=>{const dir=root();try{return run(dir);}finally{rmSync(dir,{recursive:true,force:true});}};
const source=(dir,name='source')=>{const path=join(dir,name);createRehearsalSet(path,makeRehearsalFixture());return path;};
function fileDigests(dir){
  return Object.fromEntries(readdirSync(dir).sort().map(name=>[name,createHash('sha256').update(readFileSync(join(dir,name))).digest('hex')]));
}
test('combined fixture creates and verifies nine independent existing schemas with count-only output',()=>withRoot(dir=>{
  const path=join(dir,'set'),created=createRehearsalSet(path,makeRehearsalFixture());
  assert.equal(created.databases,9);
  assert.deepEqual(created.counts,expectedCounts);
  assert.deepEqual(inspectRehearsalSet(path),created);
  assert.equal(readManifest(path).files.length,9);
  assert.equal(readdirSync(path).length,10);
  assert.ok(!JSON.stringify(created).includes('架空のリンク'));
  assert.ok(!JSON.stringify(created).includes('example.invalid'));
  assert.ok(!JSON.stringify(created).includes('visitor-'));
  assert.equal(lstatSync(path).mode&0o077,0);
  for(const name of readdirSync(path))assert.equal(lstatSync(join(path,name)).mode&0o077,0);
  const appIds=new Set();
  for(const file of readManifest(path).files){
    const db=new DatabaseSync(join(path,file.name),{readOnly:true});
    try{
      appIds.add(db.prepare('PRAGMA application_id').get().application_id);
      assert.equal(db.prepare('PRAGMA user_version').get().user_version,1);
    }finally{db.close();}
  }
  assert.equal(appIds.size,9);
  const before=fileDigests(path);
  assert.throws(()=>createRehearsalSet(path,makeRehearsalFixture()),/EEXIST/);
  assert.deepEqual(fileDigests(path),before);
}));
test('complete offline backup and restore preserve every database byte and never replace existing targets',()=>withRoot(dir=>{
  const original=source(dir),backup=join(dir,'backup'),restored=join(dir,'restored');
  const before=fileDigests(original),summary=inspectRehearsalSet(original);
  assert.deepEqual(backupRehearsalSet(original,backup),summary);
  assert.deepEqual(restoreRehearsalSet(backup,restored),summary);
  assert.deepEqual(fileDigests(backup),before);
  assert.deepEqual(fileDigests(restored),before);
  assert.throws(()=>backupRehearsalSet(original,backup),/EEXIST/);
  assert.throws(()=>restoreRehearsalSet(backup,restored),/EEXIST/);
  assert.throws(()=>backupRehearsalSet(original,join(original,'nested')),/separate/);
  assert.deepEqual(fileDigests(original),before);
  assert.deepEqual(fileDigests(restored),before);
}));
test('cross-database reference errors and late fixture errors cannot produce a validated set',()=>withRoot(dir=>{
  const f=makeRehearsalFixture(),dest=join(dir,'bad');
  const mismatch={...f,engagement:{linkIds:['other-fixture'],favorites:[],views:[]}};
  assert.throws(()=>createRehearsalSet(dest,mismatch),/reference mismatch/);
  assert.equal(existsSync(dest),false);
  const overlapping={...f,trash:[{...f.trash[0],id:f.links[0].id}]};
  assert.throws(()=>createRehearsalSet(dest,overlapping),/both active links and trash/);
  assert.equal(existsSync(dest),false);
  assert.throws(()=>createRehearsalSet(dest,{...f,worldSaves:{...f.worldSaves,version:2}}),/Invalid world archive/);
  assert.equal(existsSync(dest),false);
  const incomplete={...f};delete incomplete.memos;
  assert.throws(()=>createRehearsalSet(dest,incomplete),/Complete fictional/);
  assert.equal(existsSync(dest),false);
}));
test('even a correctly rehashed but mismatched independent database fails the cross-set check',()=>withRoot(dir=>{
  const original=source(dir),different=makeRehearsalFixture(),second=join(dir,'other');
  different.links[0].id='different-fixture-link';
  different.engagement={linkIds:['different-fixture-link'],favorites:[],views:[]};
  createRehearsalSet(second,different);
  const name='rehearsal-engagement.sqlite';
  copyFileSync(join(second,name),join(original,name));
  const manifest=readManifest(original),bytes=readFileSync(join(original,name));
  const entry=manifest.files.find(f=>f.name===name);
  entry.size=bytes.length;entry.sha256=createHash('sha256').update(bytes).digest('hex');
  writeFileSync(join(original,manifestName),JSON.stringify(manifest));
  assert.throws(()=>inspectRehearsalSet(original),/reference mismatch/);
  const failed=join(dir,'failed');
  assert.throws(()=>backupRehearsalSet(original,failed),/reference mismatch/);
  assert.equal(existsSync(failed),false);
}));
test('missing, corrupted, foreign, insecure and symlinked files and sidecars are rejected',()=>withRoot(dir=>{
  const original=source(dir),name='rehearsal-links.sqlite',path=join(original,name),backup=join(dir,'backup');
  const data=readFileSync(path);
  const bad=Buffer.from(data);bad[bad.length-1]^=1;writeFileSync(path,bad);
  assert.throws(()=>backupRehearsalSet(original,backup),/checksum/);
  assert.equal(existsSync(backup),false);
  writeFileSync(path,data);
  const extra=join(original,name+'-journal');
  writeFileSync(extra,'fictional');assert.throws(()=>inspectRehearsalSet(original),/unexpected/);rmSync(extra);
  chmodSync(path,0o644);assert.throws(()=>inspectRehearsalSet(original),/private/);chmodSync(path,0o600);
  rmSync(path);assert.throws(()=>inspectRehearsalSet(original),/unexpected/);
  const elsewhere=join(dir,'copy.sqlite');writeFileSync(elsewhere,data,{mode:0o600});
  symlinkSync(elsewhere,path);assert.throws(()=>inspectRehearsalSet(original),/private/);
  rmSync(path);writeFileSync(path,data,{mode:0o600});
  const alias=join(dir,'alias');symlinkSync(original,alias);assert.throws(()=>inspectRehearsalSet(alias));
  const parent=join(dir,'new-parent');mkdirSync(parent,{mode:0o700});
  const aliasParent=join(dir,'alias-parent');symlinkSync(parent,aliasParent);
  assert.throws(()=>backupRehearsalSet(original,join(aliasParent,'set')),/Symlink/);
  assert.equal(existsSync(join(parent,'set')),false);
  assert.deepEqual(inspectRehearsalSet(original).counts,expectedCounts);
}));
test('CLI runs create, inspect, backup and restore in separate actual Node processes',()=>withRoot(dir=>{
  const script=fileURLToPath(new URL('./legacy/rehearsal-cli.mjs',import.meta.url));
  const run=(...args)=>spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:10000});
  const original=join(dir,'source'),backup=join(dir,'backup'),restored=join(dir,'restored');
  for(const args of [['create',original],['inspect',original],['backup',original,backup],['restore',backup,restored]]){
    const result=run(...args);
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).counts,expectedCounts);
  }
  assert.equal(run('restore',backup,restored).status,1);
  assert.equal(run('create','relative').status,1);
  assert.equal(run('invalid').status,1);
  assert.deepEqual(fileDigests(original),fileDigests(restored));
}));
