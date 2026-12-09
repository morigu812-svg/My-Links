import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS,initializeAuxiliarySchema,insertAuxiliaryRecords,readAuxiliarySchema} from './legacy/auxiliary-schema.mjs';

const source=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const plain=v=>JSON.parse(JSON.stringify(v));
const extract=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a+1);
  assert.ok(a>=0&&b>a,'Original source anchor missing');
  return source.slice(a,b);
};
const fromSource=name=>{
  const match=source.match(new RegExp('^const '+name+' = (\\[[\\s\\S]*?\\]);','m'));
  assert.ok(match,'Missing original header list');
  return plain(runInNewContext(match[1]));
};
const officialHeaders=fromSource('OFFICIAL_HEADERS'),trashHeaders=fromSource('TRASH_HEADERS'),memoHeaders=fromSource('MEMOS_HEADERS');
const row=(headers,values)=>headers.map(h=>values[h]??'');
const date=value=>new Date(value);
const d1=date('2026-12-08T01:00:00Z'),d2=date('2026-12-09T02:00:00Z'),d3=date('2026-12-10T03:00:00Z');
const adminToken='synthetic-admin',memoToken='synthetic-memo';

const officialRows=[
  row(officialHeaders,{'ID':'official-01','サイト名':'公式資料・テスト','URL':'https://official.example/','説明':'説明\n2行目','アイコン':'📚','種別':'','作成日時':d1,'更新日時':d2}),
  row(officialHeaders,{'ID':'official-02','サイト名':'別の資料','URL':'https://other.example/','説明':'','アイコン':'','種別':'fixture','作成日時':'legacy timestamp','更新日時':''}),
];
const trashValues={'ID':'trash-01','タイトル':'削除済みサンプル','URL':'https://deleted.example/','カテゴリ':'テスト','メモ':'メモ\n本文','お気に入り':true,
  '作成日時':d1,'更新日時':d2,'利用者に公開':false,'開き方':'external','NEWラベル':true,
  '削除日時':d3,'非公開フィルター':'["テスト A"]','サムネイルURL':'./assets/site-thumbnails/fixture.webp'};
const trashRows=[
  row(trashHeaders,trashValues),
  row(trashHeaders,{...trashValues,'ID':'trash-02','非公開フィルター':'invalid-json','利用者に公開':'true','削除日時':'legacy deletion date'}),
  row(trashHeaders,{...trashValues,'ID':'trash-03','非公開フィルター':'','利用者に公開':'unknown','削除日時':''}),
];
const memoRows=[
  row(memoHeaders,{'ID':'memo-01','タイトル':'架空のメモ','本文':'一行目\n二行目 📝','作成日時':d1,'更新日時':d2}),
  row(memoHeaders,{'ID':'memo-02','タイトル':'長い架空メモ','本文':'あ'.repeat(20000),'作成日時':d1,'更新日時':d3}),
];
function makeSourceFixture(){
  const calls=[];
  const sheet=(name,headers,rows)=>({
    getDataRange:()=>({getValues:()=>{calls.push('read:'+name);return [headers,...rows];}}),
    getLastRow:()=>rows.length+1,
    getLastColumn:()=>headers.length,
    getRange:(a,b,c,d)=>{
      assert.deepEqual([a,b,c,d],[2,1,rows.length,headers.length]);
      return {getValues:()=>{calls.push('read:'+name);return rows;}};
    },
  });
  const context={
    Date,
    OFFICIAL_CACHE_TTL_SECONDS:300,MEMOS_CACHE_TTL_SECONDS:60,
    requireLinkViewer_:t=>{assert.equal(t,adminToken);calls.push('viewer-gate');},
    isSessionValid_:(role,t)=>role==='ADMIN'&&t===adminToken,
    requireAdmin_:t=>{assert.equal(t,adminToken);calls.push('admin-gate');},
    requireMemo_:(m,a)=>{assert.equal(m,memoToken);assert.equal(a,adminToken);calls.push('memo-gate');},
    readJsonCache_:()=>null,writeJsonCache_:()=>{},
    ensureOfficialSheet_:()=>sheet('official',officialHeaders,officialRows),
    ensureMemosSheet_:()=>sheet('memos',memoHeaders,memoRows),
    ensureTrashSheet_:()=>sheet('trash',trashHeaders,trashRows),
    getTrashColumnMap_:()=>Object.fromEntries(trashHeaders.map((h,i)=>[h,i+1])),
  };
  const core=runInNewContext(
    extract('function toIso_(value)','function publicationFilterKey_(value)')+
    extract('function publicationFilterKey_(value)','function linkVisibleForFilter_(link,filter)')+
    extract('function trashRowToItem_(row, columns)','function restoreTrash(id, adminToken)')+
    extract('function getOfficialLinks(viewerToken)','function saveOfficialLink(input, adminToken)')+
    extract('function getMemos(memoToken, adminToken)','function saveMemo(input, memoToken, adminToken)')+
    '\n({getOfficialLinks,getTrash,getMemos});',context);
  return {core,calls};
}
function fixtures(){
  const {core,calls}=makeSourceFixture();
  const records={official:plain(core.getOfficialLinks(adminToken).links),
    trash:plain(core.getTrash(adminToken).trash),memos:plain(core.getMemos(memoToken,adminToken).memos)};
  assert.deepEqual(calls,['viewer-gate','read:official','admin-gate','read:trash','memo-gate','read:memos']);
  return records;
}
const definitions={official:OFFICIAL_FIELDS,trash:TRASH_FIELDS,memos:MEMO_FIELDS};
const names={official:'legacy_official_records',trash:'legacy_trash_records',memos:'legacy_memo_records'};
const original={official:officialHeaders,trash:trashHeaders,memos:memoHeaders};

test('auxiliary fields match all 27 legacy headers and source-returned normalized keys',()=>{
  const records=fixtures();
  assert.equal(OFFICIAL_FIELDS.length+TRASH_FIELDS.length+MEMO_FIELDS.length,27);
  for(const [kind,fields] of Object.entries(definitions)){
    assert.deepEqual(fields.map(f=>f[0]),original[kind]);
    assert.deepEqual(fields.map(f=>f[1]).sort(),Object.keys(records[kind][0]).sort());
  }
  assert.equal(records.official[0].kind,'custom');
  assert.deepEqual(records.trash.map(r=>r.id),['trash-03','trash-02','trash-01']);
  assert.deepEqual(records.trash.map(r=>r.excludedFilters),[[],null,['テスト A']]);
  assert.deepEqual(records.trash.map(r=>r.visibleToVisitors),[false,true,false]);
  assert.deepEqual(records.memos.map(r=>r.id),['memo-02','memo-01']);
  assert.equal(records.memos[0].body.length,20000);
});

test('three isolated SQLite schemas preserve every field after closing and reopening',()=>{
  const dir=mkdtempSync(join(tmpdir(),'aux-schema-rehearsal-'));
  const records=fixtures();let db;
  try{
    for(const [kind,fields] of Object.entries(definitions)){
      const path=join(dir,kind+'.sqlite');
      db=new DatabaseSync(path);initializeAuxiliarySchema(db,kind);
      assert.deepEqual(readAuxiliarySchema(db,kind),[]);
      assert.deepEqual(db.prepare('PRAGMA table_info('+names[kind]+')').all().map(r=>r.name),['position',...fields.map(f=>f[2])]);
      assert.deepEqual(insertAuxiliaryRecords(db,kind,records[kind]),{count:records[kind].length,fields:fields.length});
      db.close();db=new DatabaseSync(path);
      assert.deepEqual(readAuxiliarySchema(db,kind),records[kind]);
      assert.throws(()=>insertAuxiliaryRecords(db,kind,[records[kind][0]]),/empty/);
      assert.deepEqual(readAuxiliarySchema(db,kind),records[kind]);
      assert.throws(()=>initializeAuxiliarySchema(db,kind),/empty database/);
      for(const other of Object.keys(definitions).filter(k=>k!==kind)){
        assert.throws(()=>readAuxiliarySchema(db,other),/version/);
      }
      db.close();db=null;
    }
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});

test('invalid or duplicate batches are rejected without partially storing another record',()=>{
  const records=fixtures();
  for(const kind of Object.keys(definitions)){
    const db=new DatabaseSync(':memory:');
    try{
      initializeAuxiliarySchema(db,kind);
      const first=records[kind][0],second=records[kind][1];
      const invalid=[
        {...second,id:first.id}, {...second,id:''}, {...second,id:'\ud800'},
        {...second,extra:'unknown'}, {...second,createdAt:42},
        ...(kind==='official'?[{...second,name:''},{...second,description:'x'.repeat(1001)}]:[]),
        ...(kind==='trash'?[{...second,deletedAt:null},{...second,excludedFilters:'[]'},{...second,visibleToVisitors:1}]:[]),
        ...(kind==='memos'?[{...second,body:''},{...second,body:'あ'.repeat(20001)}]:[]),
      ];
      for(const value of invalid){
        assert.throws(()=>insertAuxiliaryRecords(db,kind,[first,value]),/Invalid or duplicate/);
        assert.deepEqual(readAuxiliarySchema(db,kind),[]);
      }
      assert.throws(()=>insertAuxiliaryRecords(db,kind,Array(1001).fill(first)),/count/);
      assert.throws(()=>insertAuxiliaryRecords(db,kind,[first,,second]),/Invalid or duplicate/);
      assert.equal(insertAuxiliaryRecords(db,kind,[first,second]).count,2);
    }finally{db.close();}
  }
});

test('database schema drift and invalid stored values fail closed',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    initializeAuxiliarySchema(db,'trash');
    insertAuxiliaryRecords(db,'trash',fixtures().trash);
    assert.throws(()=>db.exec('UPDATE legacy_trash_records SET visible_to_visitors=2'));
    assert.throws(()=>db.exec("UPDATE legacy_trash_records SET excluded_filters='false'"));
    db.exec("UPDATE legacy_trash_records SET excluded_filters='[null]' WHERE position=0");
    assert.throws(()=>readAuxiliarySchema(db,'trash'),/Invalid or duplicate/);
    db.exec("UPDATE legacy_trash_records SET excluded_filters=NULL WHERE position=0");
    db.exec('ALTER TABLE legacy_trash_records ADD COLUMN unexpected TEXT');
    assert.throws(()=>readAuxiliarySchema(db,'trash'),/schema/);
  }finally{db.close();}
});
test('auxiliary rehearsal refuses foreign databases and unknown kinds',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES('preserve');");
    assert.throws(()=>initializeAuxiliarySchema(db,'memos'),/empty database/);
    assert.throws(()=>initializeAuxiliarySchema(db,'unknown'),/Unknown/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'preserve');
  }finally{db.close();}
});
