import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const gs=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const bridge=readFileSync(new URL('../bridge.html',import.meta.url),'utf8');
const helper=readFileSync(new URL('./legacy/ExistingDataCheck.gs',import.meta.url),'utf8');
function fn(name){
  const a=gs.indexOf('function '+name+'('),b=gs.indexOf('\n}',a)+2;
  assert.ok(a>=0&&b>a,'Missing original function '+name);
  return gs.slice(a,b);
}
const constants=['SPREADSHEET_PROPERTY','SHEET_NAME','HEADERS','OFFICIAL_SHEET_NAME','OFFICIAL_HEADERS','TRASH_SHEET_NAME','TRASH_HEADERS','MEMOS_SHEET_NAME','MEMOS_HEADERS','VISITOR_FAVORITES_SHEET','LINKS_CACHE_TTL_SECONDS'].map(n=>{
  const match=gs.match(new RegExp('^const '+n+'\\s*=\\s*(\\[[\\s\\S]*?\\]|[^\\n;]+);','m'));
  assert.ok(match,n);return match[0];
}).join('\n');
const schemas=runInNewContext(constants+'\n({Links:HEADERS,OfficialLinks:OFFICIAL_HEADERS,Trash:TRASH_HEADERS,Memos:MEMOS_HEADERS,VisitorFavorites:["利用者","リンクID"],LinkViewCounts:["リンクID","閲覧数","公開"]})');
const plain=v=>JSON.parse(JSON.stringify(v));
function preflight({flags={},missing='',broken='',duplicate='',reorder='',failure=false,configured=true}={}){
  const reads=[];
  const context={
    PropertiesService:{getScriptProperties:()=>({getProperty(name){return name==='DAILY_CORE_SPREADSHEET_ID'?(configured?'private-fixture-id':null):(flags[name]??null);},setProperty(){throw Error('unexpected write');}})},
    SpreadsheetApp:{openById(id){assert.equal(id,'private-fixture-id');if(failure)throw Error('private provider detail');return {getSheetByName(name){
      if(name===missing)return null;
      const row=Array.from(schemas[name]);if(name===broken)row.pop();if(name===duplicate)row.push(row[0]);if(name===reorder)row.reverse();
      return {getLastColumn:()=>row.length,getRange(r,c,h,w){assert.deepEqual([r,c,h,w],[1,1,1,row.length]);reads.push(name);return {getDisplayValues:()=>[row],setValue(){throw Error('unexpected write');}};}};
    },insertSheet(){throw Error('unexpected write');}};}},
    UrlFetchApp:{fetch(){throw Error('unexpected network');}},
  };
  const report=plain(runInNewContext(constants+'\n'+helper+'\ncheckExistingDataConfiguration_()',context));
  return {report,reads};
}
test('existing data preflight uses original header definitions and reads only the six header rows',()=>{
  const {report,reads}=preflight();
  assert.equal(report.ok,true);
  assert.equal(report.liveApplicationVerified,false);
  assert.equal(report.sheets.reduce((n,s)=>n+s.matching,0),45);
  assert.equal(reads.length,6);
  assert.ok(!JSON.stringify(report).includes('private-fixture-id'));
  assert.ok(!bridge.includes("'checkExistingDataConfiguration_'"));
});
test('missing or ambiguous columns and wrong positional layouts block readiness',()=>{
  for(const config of [{missing:'Memos'},{broken:'Links'},{duplicate:'Links'},{reorder:'LinkViewCounts'}])assert.equal(preflight(config).report.ok,false);
});
test('storage migration flags, missing configuration and provider errors fail without disclosing data',()=>{
  for(const name of ['ORACLE_CORE_ENABLED','ORACLE_CORE_ENGAGEMENT_ENABLED','ORACLE_MIGRATION_CHECK_ENABLED']){
    const {report,reads}=preflight({flags:{[name]:'1'}});
    assert.equal(report.flagsReady,false);assert.equal(report.ok,false);assert.equal(reads.length,0);
  }
  assert.equal(preflight({configured:false}).report.ok,false);
  const failed=preflight({failure:true}).report;assert.equal(failed.ok,false);assert.ok(!JSON.stringify(failed).includes('private provider detail'));
});
test('the real legacy link reader uses Sheets, not the Oracle RPC, when the data-migration flags are disabled',()=>{
  let read=0,cacheWrites=0;
  const header=Array.from(schemas.Links);
  const row=(id,visible,excluded)=>header.map(h=>({'ID':id,'タイトル':id,'URL':'https://example.invalid/','カテゴリ':'資料','利用者に公開':visible,'非公開フィルター':excluded}[h]??''));
  const source=[header,row('public',true,'[]'),row('private',false,'[]'),row('excluded',true,'["FixtureFilter"]'),row('invalid',true,'broken')];
  const context={
    PropertiesService:{getScriptProperties:()=>({getProperty:n=>n==='DAILY_CORE_SPREADSHEET_ID'?'private-fixture-id':'0'})},
    SpreadsheetApp:{openById(id){assert.equal(id,'private-fixture-id');return {getSheetByName(name){assert.equal(name,'Links');return {getDataRange:()=>({getValues(){read++;return source;}})};}};}},
    oracleCoreRpc_(){throw Error('existing-data mode must not contact Oracle');},
    readChunkedJsonCache_:()=>null,writeChunkedJsonCache_:()=>cacheWrites++,
    visitorProfileComplete_:()=>true,visitorProfileRequired_:()=>false,visitorReplyGate_:()=>false,
    toIso_:()=>'',requireAdmin_(){throw Error('unexpected Oracle branch');},
  };
  const names=['oracleCoreEnabled_','oracleCoreEngagementEnabled_','readLinksForDisplay_','readLinksFromData_','rowToLink_','parseExcludedFilters_','normalizeExcludedFilters_','publicationFilterKey_','linkVisibleForFilter_','getLinksForToken_'];
  const api=runInNewContext(constants+'\n'+names.map(fn).join('\n')+'\n({oracleCoreEnabled_,oracleCoreEngagementEnabled_,getLinksForToken_})',context);
  assert.equal(api.oracleCoreEnabled_(),false);assert.equal(api.oracleCoreEngagementEnabled_(),false);
  const visible=plain(api.getLinksForToken_('fixture-visitor',false,null,{filter:'FixtureFilter'}));
  assert.deepEqual(visible.links.map(l=>l.id),['public']);
  const admin=plain(api.getLinksForToken_('fixture-admin',true));
  assert.equal(admin.links.length,4);
  assert.equal(read,2);assert.equal(cacheWrites,2);
});
