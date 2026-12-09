import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync,existsSync,lstatSync,chmodSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {normalizeCoreSnapshot,importCoreBackup,inspectCoreStage} from './legacy/core-import.mjs';
import {LINK_FIELDS,readLinkSchema} from './legacy/link-schema.mjs';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS,readAuxiliarySchema} from './legacy/auxiliary-schema.mjs';
const source=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const exporter=readFileSync(new URL('./legacy/CoreSnapshotExport.gs',import.meta.url),'utf8');
const plain=v=>JSON.parse(JSON.stringify(v));
const fields={Links:LINK_FIELDS,OfficialLinks:OFFICIAL_FIELDS,Trash:TRASH_FIELDS,Memos:MEMO_FIELDS};
const headers=name=>fields[name].map(f=>f[0]);
const at='2026-12-09T01:02:03.000Z',later='2026-12-09T02:03:04.000Z';
function fixture(){
  const link={ID:'l1','タイトル':'検証資料','URL':'https://example.invalid/','カテゴリ':'学習','メモ':'メモ\n本文',
    'お気に入り':true,'作成日時':at,'更新日時':later,'利用者に公開':false,'開き方':'external',
    'NEWラベル':true,'非公開フィルター':'["Ａ","a","Ｂ"]','サムネイルURL':'./assets/site-thumbnails/test.webp'};
  const row=(name,v)=>headers(name).map(h=>v[h]??'');
  return {format:'link-base-core-backup',version:1,capturedAt:at,tables:{
    Links:[headers('Links'),row('Links',link),row('Links',{...link,ID:'l2','利用者に公開':'TRUE','非公開フィルター':'invalid'}),
      row('Links',{...link,ID:'l3','非公開フィルター':''}),Array(13).fill('')],
    OfficialLinks:[headers('OfficialLinks'),row('OfficialLinks',{ID:'o1','サイト名':'公式資料','URL':'https://example.invalid/','説明':'説明\n文','アイコン':'📚','作成日時':at,'更新日時':later})],
    Trash:[headers('Trash'),row('Trash',{...link,ID:'t1','削除日時':at}),row('Trash',{...link,ID:'t2','削除日時':later})],
    Memos:[headers('Memos'),row('Memos',{ID:'m1','タイトル':'メモ1','本文':'架空の本文','作成日時':at,'更新日時':at}),row('Memos',{ID:'m2','タイトル':'メモ2','本文':'架空の本文\n二行目','作成日時':at,'更新日時':later})],
  }};
}
function withDir(fn){const dir=mkdtempSync(join(tmpdir(),'core-migration-'));try{return fn(dir);}finally{rmSync(dir,{recursive:true,force:true});}}
function input(dir,snapshot=fixture()){
  const path=join(dir,'private.json');writeFileSync(path,JSON.stringify(snapshot),{mode:0o600});return path;
}
function extract(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+1);assert.ok(i>=0&&j>i);return source.slice(i,j);}
function legacy(snapshot){
  const table=n=>snapshot.tables[n], sheet=n=>({getLastRow:()=>table(n).length,getLastColumn:()=>table(n)[0].length,
    getDataRange:()=>({getValues:()=>table(n)}),getRange:()=>({getValues:()=>table(n).slice(1)})});
  const parser=runInNewContext(
    source.match(/^const HEADERS = \[[\s\S]*?\];/m)[0]+'\n'+
    extract('function toIso_(value)','function publicationFilterKey_(value)')+
    extract('function publicationFilterKey_(value)','function linkVisibleForFilter_(link,filter)')+
    extract('function rowToLink_(row, columns)','const LINKS_CACHE_TTL_SECONDS')+
    extract('function readLinksFromData_(data)','function readLinks_(sheet, columns)')+
    extract('function trashRowToItem_(row, columns)','function restoreTrash(id, adminToken)')+
    extract('function getOfficialLinks(viewerToken)','function saveOfficialLink(input, adminToken)')+
    extract('function getMemos(memoToken, adminToken)','function saveMemo(input, memoToken, adminToken)')+
    '\n({readLinksFromData_,getOfficialLinks,getTrash,getMemos});',{
      Date,requireLinkViewer_:()=>{},isSessionValid_:()=>true,requireAdmin_:()=>{},requireMemo_:()=>{},
      readJsonCache_:()=>null,writeJsonCache_:()=>{},OFFICIAL_CACHE_TTL_SECONDS:300,MEMOS_CACHE_TTL_SECONDS:60,
      ensureOfficialSheet_:()=>sheet('OfficialLinks'),ensureMemosSheet_:()=>sheet('Memos'),ensureTrashSheet_:()=>sheet('Trash'),
      getTrashColumnMap_:()=>Object.fromEntries(table('Trash')[0].map((h,i)=>[h,i+1])),
    });
  return plain({Links:parser.readLinksFromData_(table('Links')).links,OfficialLinks:parser.getOfficialLinks('fixture').links,
    Trash:parser.getTrash('fixture').trash,Memos:parser.getMemos('fixture','fixture').memos});
}
test('core importer reproduces original four normalized readers, including private visibility and invalid filters',()=>{
  const f=fixture(),actual=normalizeCoreSnapshot(f).records;
  assert.deepEqual(actual,legacy(f));
  assert.deepEqual(actual.Links.map(r=>r.excludedFilters),[['a','Ｂ'],null,[]]);
  assert.deepEqual(actual.Links.map(r=>r.visibleToVisitors),[false,true,false]);
  assert.deepEqual(actual.Trash.map(r=>r.id),['t2','t1']);
  assert.deepEqual(actual.Memos.map(r=>r.id),['m2','m1']);
  const reversed=fixture();
  for(const n of Object.keys(fields))reversed.tables[n]=reversed.tables[n].map(row=>row.slice().reverse());
  assert.deepEqual(normalizeCoreSnapshot(reversed).records,actual);
});
test('private on-disk import preserves actual input values across reopen without overwriting any file',()=>withDir(dir=>{
  const src=input(dir),original=readFileSync(src),stage=join(dir,'staging'),f=fixture();
  const r=importCoreBackup(src,stage);
  assert.deepEqual(r.counts,{Links:3,OfficialLinks:1,Trash:2,Memos:2});
  assert.equal(r.invalidExclusionRecords,1);assert.equal(r.active,false);
  assert.deepEqual(inspectCoreStage(stage),r);
  assert.deepEqual(readFileSync(src),original);
  const mapping={Links:['links.sqlite',readLinkSchema],OfficialLinks:['official.sqlite',db=>readAuxiliarySchema(db,'official')],
    Trash:['trash.sqlite',db=>readAuxiliarySchema(db,'trash')],Memos:['memos.sqlite',db=>readAuxiliarySchema(db,'memos')]};
  for(const [name,[file,read]] of Object.entries(mapping)){
    const db=new DatabaseSync(join(stage,file),{readOnly:true});
    try{assert.deepEqual(read(db),legacy(f)[name]);}finally{db.close();}
    assert.equal(lstatSync(join(stage,file)).mode&0o077,0);
  }
  assert.equal(lstatSync(stage).mode&0o077,0);assert.equal(readdirSync(stage).length,5);
  assert.throws(()=>importCoreBackup(src,stage),/EEXIST/);
  assert.deepEqual(inspectCoreStage(stage),r);
  const path=join(stage,'links.sqlite'),content=readFileSync(path);
  content[content.length-1]^=1;writeFileSync(path,content);
  assert.throws(()=>inspectCoreStage(stage),/checksum/);
}));
test('missing optional sheets/columns are distinguished and nonempty data cannot silently disappear',()=>withDir(dir=>{
  const f=fixture();f.tables.Memos=null;f.tables.Trash=null;
  const omit=['非公開フィルター','サムネイルURL'];const keep=f.tables.Links[0].map((h,i)=>omit.includes(h)?-1:i).filter(i=>i>=0);
  f.tables.Links=f.tables.Links.map(row=>keep.map(i=>row[i]));
  const n=normalizeCoreSnapshot(f);
  assert.deepEqual(n.absent,['Trash','Memos']);
  assert.ok(n.records.Links.every(r=>r.excludedFilters.length===0&&r.thumbnailUrl===''));
  const r=importCoreBackup(input(dir,f),join(dir,'stage'));
  assert.deepEqual(r.missingSourceTables,['Trash','Memos']);
  assert.equal(r.counts.Memos,0);
  for(const change of [
    f=>{f.tables.Links[0][0]='unknown';},
    f=>{f.tables.Links[0][1]='ID';},
    f=>{f.tables.Links[1][0]='';},
    f=>{f.tables.Links[1][8]='maybe';},
    f=>{f.tables.Links[1][9]='unexpected';},
    f=>{f.tables.Trash[1][0]='l1';},
    f=>{f.tables.Links=null;},
  ]){
    const bad=fixture();change(bad);assert.throws(()=>normalizeCoreSnapshot(bad));
  }
}));
test('late validation failures, insecure file, and bad JSON leave no accepted stage',()=>withDir(dir=>{
  const src=input(dir),stage=join(dir,'stage');
  const f=fixture();f.tables.Memos[1][2]='a'.repeat(20001);writeFileSync(src,JSON.stringify(f));
  assert.throws(()=>importCoreBackup(src,stage),/Invalid or duplicate/);assert.equal(existsSync(stage),false);
  const dup=fixture();dup.tables.Links[2][0]='l1';writeFileSync(src,JSON.stringify(dup));
  assert.throws(()=>importCoreBackup(src,stage),/Invalid or duplicate/);assert.equal(existsSync(stage),false);
  writeFileSync(src,'{');assert.throws(()=>importCoreBackup(src,stage),/Invalid UTF-8 JSON/);
  writeFileSync(src,JSON.stringify(fixture()));chmodSync(src,0o644);
  assert.throws(()=>importCoreBackup(src,stage),/private/);chmodSync(src,0o600);
  const alias=join(dir,'alias');symlinkSync(src,alias);
  assert.throws(()=>importCoreBackup(alias,stage),/private/);assert.equal(existsSync(stage),false);
}));
test('editor export writes only core and engagement sheets into a verified private file and disables its flag',()=>{
  const f=fixture(),props=new Map([['SOURCE_SPREADSHEET_ID','backup-fixture'],['CORE_MIGRATION_EXPORT_ENABLED','1']]);
  const extras={VisitorFavorites:[['利用者','リンクID'],['visitor-'+'a'.repeat(64),'l1']],LinkViewCounts:[['リンクID','閲覧数','公開'],['l1',42,false]]};
  const calls=[],logs=[];let output='',trashed=false,shared=false,formula=false;
  const file={getSharingAccess:()=>shared?'PUBLIC':'PRIVATE',getEditors:()=>[],getViewers:()=>[],
    setContent:v=>{output=v;calls.push('write');},setTrashed:()=>{trashed=true;}};
  const sourceFile={getSharingAccess:()=>'PRIVATE',getEditors:()=>[],getViewers:()=>[]};
  const run=()=>runInNewContext(exporter+'\nexportCoreMigrationBackup_();',{
    Date,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
    SpreadsheetApp:{openById:id=>{assert.equal(id,'backup-fixture');return {getName:()=> 'LINK BASE Migration Backup',
      getSheetByName:name=>{calls.push(name);const t=f.tables[name]||extras[name];if(!t)return null;
        const rows=t.map((row,i)=>row.map((v,j)=>i>0&&['作成日時','更新日時','削除日時'].includes(t[0][j])&&v?new Date(v):v));
        return {getLastRow:()=>t.length,getLastColumn:()=>t[0].length,getRange:(a=1,b=1,n=rows.length,w=t[0].length)=>{const values=rows.slice(a-1,a-1+n).map(row=>row.slice(b-1,b-1+w));return {
          getValues:()=>values,getDisplayValues:()=>values.map(row=>row.map(String)),getFormulas:()=>formula?[['=1']]:values.map(row=>row.map(()=>''))};}};}};}},
    DriveApp:{Access:{PRIVATE:'PRIVATE'},getFileById:()=>sourceFile,createFile:(name,text,type)=>{assert.equal(text,'');assert.equal(type,'text/plain');calls.push('create');return file;}},
    MimeType:{PLAIN_TEXT:'text/plain'},Utilities:{newBlob:v=>({getBytes:()=>Buffer.from(v)}),getUuid:()=> 'fictional'},
    console:{log:v=>logs.push(v)},
  });
  run();assert.equal(props.get('CORE_MIGRATION_EXPORT_ENABLED'),'0');
  assert.deepEqual(JSON.parse(output).tables,f.tables);
  assert.equal(JSON.parse(output).version,2);
  assert.deepEqual(JSON.parse(output).engagement,{favorites:extras.VisitorFavorites,views:extras.LinkViewCounts,viewsSource:'LinkViewCounts'});
  assert.deepEqual(calls,['Links','OfficialLinks','Trash','Memos','VisitorFavorites','LinkViewCounts','create','write']);assert.equal(logs.length,1);
  assert.ok(!logs[0].includes('架空の本文'));
  assert.throws(run,/Enable export/);
  props.set('CORE_MIGRATION_EXPORT_ENABLED','1');shared=true;output='';
  assert.throws(run,/Core export failed/);assert.equal(trashed,true);assert.equal(output,'');
  formula=true;shared=false;assert.throws(run,/Formula cells/);assert.equal(output,'');
  formula=false;delete extras.LinkViewCounts;delete extras.VisitorFavorites;
  extras.ClickLogs=[['ID','リンクID','ブラウザID'],['private-log-1','l1','private-browser'],['private-log-2','l1','private-browser'],['private-log-3','removed','private-browser']];
  run();
  assert.deepEqual(JSON.parse(output).engagement,{favorites:null,views:[['リンクID','閲覧数','公開'],['l1',2,true],['removed',1,true]],viewsSource:'ClickLogs'});
  assert.ok(!output.includes('private-browser')&&!output.includes('private-log-'));
});
test('CLI imports and inspects in separate Node processes without returning private record content',()=>withDir(dir=>{
  const src=input(dir),stage=join(dir,'stage'),script=fileURLToPath(new URL('./legacy/core-import.mjs',import.meta.url));
  for(const args of [['import',src,stage],['inspect',stage]]){
    const r=spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:10000});
    assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).counts.Links,3);
    assert.ok(!r.stdout.includes('example.invalid'));assert.ok(!r.stdout.includes('架空の本文'));
  }
}));
