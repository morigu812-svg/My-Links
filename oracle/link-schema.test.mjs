import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {LINK_FIELDS,initializeLinkSchema,insertRehearsalRecords,readLinkSchema} from './legacy/link-schema.mjs';

const source=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
function extract(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i+1);
  assert.ok(i>=0&&j>i,'Original source anchor missing');
  return source.slice(i,j);
}
const parser=runInNewContext(
  source.match(/^const HEADERS = \[[\s\S]*?\];/m)[0]+'\n'+
  extract('function toIso_(value)','function publicationFilterKey_(value)')+
  extract('function publicationFilterKey_(value)','function linkVisibleForFilter_(link,filter)')+
  extract('function rowToLink_(row, columns)','const LINKS_CACHE_TTL_SECONDS')+
  '\n({headers:HEADERS,parse:rowToLink_,date:s=>new Date(s)});'
);
const headers=Array.from(parser.headers);
const cols=Object.fromEntries(headers.map((header,i)=>[header,i+1]));
function fixture(overrides={}){
  const values={
    ID:'fixture-001','タイトル':'架空の資料 🗒️','URL':'https://lesson.example/item',
    'カテゴリ':'学習','メモ':'メモ\n2行目・日本語','お気に入り':true,
    '作成日時':parser.date('2026-12-09T01:00:00Z'),'更新日時':'2026-12-09T01:15:00.000Z',
    '利用者に公開':false,'開き方':'external','NEWラベル':true,
    '非公開フィルター':'["テスト設定"]','サムネイルURL':'./assets/site-thumbnails/fixture.webp',
    ...overrides,
  };
  return JSON.parse(JSON.stringify(parser.parse(headers.map(h=>values[h]),cols)));
}
function database(run){
  const db=new DatabaseSync(':memory:');
  try{initializeLinkSchema(db);return run(db);}finally{db.close();}
}
test('all 13 columns match original header and normalized record keys',()=>{
  assert.equal(LINK_FIELDS.length,13);
  assert.deepEqual(LINK_FIELDS.map(f=>f[0]),headers);
  assert.deepEqual(LINK_FIELDS.map(f=>f[1]).sort(),Object.keys(fixture()).sort());
  database(db=>{
    assert.deepEqual(db.prepare("PRAGMA table_info('legacy_link_records')").all().map(r=>r.name),['position',...LINK_FIELDS.map(f=>f[2])]);
    assert.deepEqual(readLinkSchema(db),[]);
  });
});
test('on-disk round trip preserves every normalized field, source order and invalid-state distinction',()=>{
  const dir=mkdtempSync(join(tmpdir(),'link-schema-rehearsal-'));
  const path=join(dir,'fixture.sqlite');let db;
  const records=[
    fixture(),
    fixture({ID:'fixture-002','利用者に公開':'true','お気に入り':false,'NEWラベル':false,
      '非公開フィルター':'','開き方':'internal','サムネイルURL':'https://image.example/item.png','カテゴリ':'','メモ':''}),
    fixture({ID:'fixture-003','利用者に公開':'TRUE','非公開フィルター':'not-json','作成日時':'legacy time string','更新日時':''}),
    fixture({ID:'fixture-004','利用者に公開':'unknown','非公開フィルター':'["テスト A","テスト B"]','メモ':'あ'.repeat(10000)}),
  ];
  try{
    assert.equal(records[0].visibleToVisitors,false);
    assert.deepEqual(records[1].excludedFilters,[]);
    assert.equal(records[2].excludedFilters,null);
    assert.equal(records[3].visibleToVisitors,false);
    db=new DatabaseSync(path);initializeLinkSchema(db);
    assert.deepEqual(insertRehearsalRecords(db,records),{count:4,fields:13});
    db.close();db=new DatabaseSync(path);
    assert.deepEqual(readLinkSchema(db),records);
    assert.deepEqual(db.prepare('SELECT visible_to_visitors,excluded_filters FROM legacy_link_records ORDER BY position').all().map(r=>[r.visible_to_visitors,r.excluded_filters]),[
      [0,'["テスト設定"]'],[1,'[]'],[1,null],[0,'["テスト A","テスト B"]'],
    ]);
    assert.throws(()=>insertRehearsalRecords(db,[fixture({ID:'new-fixture'})]),/empty/);
    assert.deepEqual(readLinkSchema(db),records);
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('invalid, duplicate or oversized batches never leave a partial import',()=>database(db=>{
  const record=fixture(),other=fixture({ID:'fixture-002'});
  const invalid=[
    {...other,id:record.id},
    {...other,title:' '},
    {...other,memo:'a'.repeat(10001)},
    {...other,excludedFilters:'[]'},
    {...other,excludedFilters:[null]},
    {...other,visibleToVisitors:'false'},
    {...other,openMode:'other'},
    {...other,thumbnailUrl:undefined},
    {...other,title:'a\0b'},
    {...other,title:'\ud800'},
    {...other,unexpected:'unmapped'},
  ];
  for(const second of invalid){
    assert.throws(()=>insertRehearsalRecords(db,[record,second]),/Invalid or duplicate/);
    assert.deepEqual(readLinkSchema(db),[]);
  }
  assert.throws(()=>insertRehearsalRecords(db,Array(1001).fill(record)),/count/);
  assert.deepEqual(insertRehearsalRecords(db,[record,other]),{count:2,fields:13});
  assert.deepEqual(readLinkSchema(db),[record,other]);
}));
test('database constraints and read validation reject invalid stored flags and record order',()=>database(db=>{
  const record=fixture();insertRehearsalRecords(db,[record]);
  assert.throws(()=>db.exec('UPDATE legacy_link_records SET visible_to_visitors=2'));
  assert.throws(()=>db.exec("UPDATE legacy_link_records SET excluded_filters='false'"));
  assert.throws(()=>db.exec("UPDATE legacy_link_records SET open_mode='other'"));
  db.exec("UPDATE legacy_link_records SET excluded_filters='[null]'");
  assert.throws(()=>readLinkSchema(db),/Invalid or duplicate/);
  db.exec("UPDATE legacy_link_records SET excluded_filters=NULL,position=3");
  assert.throws(()=>readLinkSchema(db),/order/);
}));
test('legacy prototype refuses unrelated database and does not replace existing schema',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated (value TEXT); INSERT INTO unrelated VALUES ('keep');");
    assert.throws(()=>initializeLinkSchema(db),/empty database/);
    assert.throws(()=>readLinkSchema(db),/version/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'keep');
  }finally{db.close();}
});
