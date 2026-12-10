import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,writeFileSync,lstatSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LINK_FIELDS} from './legacy/link-schema.mjs';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS} from './legacy/auxiliary-schema.mjs';
import {prepareCoreDataRehearsal,verifyCoreDataRehearsal} from './deploy/core-data-rehearsal.mjs';

const at='2026-12-09T00:00:00.000Z';
function fixture(){
  const table=(fields,...rows)=>[fields.map(f=>f[0]),...rows.map(row=>fields.map(f=>row[f[0]]??''))];
  const link={ID:'private-fixture-id','タイトル':'Private fixture title','URL':'https://example.invalid/private','カテゴリ':'資料','メモ':'private fixture note',
    'お気に入り':false,'作成日時':at,'更新日時':at,'利用者に公開':true,'開き方':'internal','NEWラベル':false,'非公開フィルター':'[]','サムネイルURL':''};
  return {format:'link-base-core-backup',version:2,capturedAt:at,tables:{
    Links:table(LINK_FIELDS,link),OfficialLinks:table(OFFICIAL_FIELDS),Trash:table(TRASH_FIELDS),Memos:table(MEMO_FIELDS),
  },engagement:{favorites:[['利用者','リンクID'],['visitor-'+'a'.repeat(64),link.ID]],
    views:[['リンクID','閲覧数','公開'],[link.ID,42,false]],viewsSource:'LinkViewCounts'}};
}
function run(fn){
  const dir=mkdtempSync(join(tmpdir(),'linkbase-core-data-'));
  const src=join(dir,'input.json'),dest=join(dir,'prepared');
  try{const value=fixture();writeFileSync(src,JSON.stringify(value),{mode:0o600});fn({dir,src,dest,value});}
  finally{rmSync(dir,{recursive:true,force:true});}
}
test('real private snapshot rehearsal preserves records, private view counts and favorites across backup/restore',()=>run(({src,dest})=>{
  const initial=readFileSync(src);
  const summary=prepareCoreDataRehearsal(src,dest);
  assert.equal(summary.counts.Links,1);
  assert.equal(summary.favoriteCount,1);
  assert.equal(summary.viewCount,1);
  assert.equal(summary.fullRecordComparison,true);
  assert.equal(summary.recoveryRoundTripVerified,true);
  assert.equal(summary.liveDataActivated,false);
  assert.equal(summary.reviewRequired,false);
  assert.ok(readFileSync(src).equals(initial));
  assert.deepEqual(verifyCoreDataRehearsal(dest),summary);
  const report=readFileSync(join(dest,'summary.json'),'utf8');
  for(const secret of ['private-fixture-id','Private fixture title','example.invalid','private fixture note','visitor-','datasetId','SHARED_KEY'])assert.ok(!report.includes(secret));
  for(const f of ['core.sqlite','restore-check.sqlite','summary.json'])assert.equal(lstatSync(join(dest,f)).mode&0o077,0);
  assert.throws(()=>prepareCoreDataRehearsal(src,dest),/EEXIST/);
  assert.deepEqual(verifyCoreDataRehearsal(dest),summary);
}));
test('same-count record tampering is detected, including hidden view count changes',()=>run(({src,dest})=>{
  prepareCoreDataRehearsal(src,dest);
  const db=new DatabaseSync(join(dest,'core.sqlite'));
  try{
    db.exec("UPDATE core_views SET public=1");
  }finally{db.close();}
  assert.throws(()=>verifyCoreDataRehearsal(dest),/Engagement data mismatch/);
}));
test('older snapshot is rejected; missing optional sources are explicitly flagged',()=>run(({src,dest,value})=>{
  const {engagement,...old}=value;
  writeFileSync(src,JSON.stringify({...old,version:1}));
  assert.throws(()=>prepareCoreDataRehearsal(src,dest),/Version-2/);
  assert.equal(existsSync(dest),false);
  value.tables.Memos=null;value.engagement.favorites=null;
  writeFileSync(src,JSON.stringify(value));
  const summary=prepareCoreDataRehearsal(src,dest);
  assert.deepEqual(summary.missingSourceTables,['Memos']);
  assert.equal(summary.favoritesPresent,false);
  assert.equal(summary.reviewRequired,true);
  assert.equal(summary.liveDataActivated,false);
}));
test('source schema failure does not create or overwrite an output',()=>run(({src,dest,value})=>{
  value.tables.Links[0]=['unexpected'];
  writeFileSync(src,JSON.stringify(value));
  assert.throws(()=>prepareCoreDataRehearsal(src,dest),/Unsupported headers/);
  assert.equal(existsSync(dest),false);
}));
