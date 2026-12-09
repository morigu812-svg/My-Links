import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createDemoStore} from './demo-auth.mjs';

const audit=readFileSync(new URL('./legacy/OracleSchemaAudit.gs',import.meta.url),'utf8');
const legacy=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
const testId='fixture-only-spreadsheet-id-001';
const token='12345678-1234-1234-1234-123456789abc'.repeat(2);
const core=runInNewContext(audit+'\n({specs:oracleMigrationSchemaSpecs_(),headers:oracleAuditHeaders_});');
const specs=plain(core.specs);

function headersFromSource(name){
  const match=legacy.match(new RegExp('^const '+name+' = (\\[[\\s\\S]*?\\]);','m'));
  assert.ok(match,'Missing source header '+name);
  return plain(runInNewContext(match[1]));
}
test('schema inventory is pinned to original backend headers and explicitly blocks data loss',()=>{
  const mapping={Links:'HEADERS',Trash:'TRASH_HEADERS',OfficialLinks:'OFFICIAL_HEADERS',Memos:'MEMOS_HEADERS',
    ChatMessages:'CHAT_HEADERS',ClickLogs:'CLICK_LOG_HEADERS'};
  for(const [name,constant] of Object.entries(mapping)){
    const spec=specs.find(s=>s.name===name);
    const expected=headersFromSource(constant).concat(name==='ChatMessages'?headersFromSource('CHAT_IMAGE_HEADERS'):[]);
    assert.deepEqual([...spec.required,...spec.optional].sort(),expected.sort());
  }
  assert.ok(legacy.includes("setValues([['お知らせID','ブラウザID','既読日時']])"));
  assert.ok(legacy.includes("appendRow(['リンクID','閲覧数','公開'])"));
  const current=Object.keys(createDemoStore().snapshot().items[0]).sort();
  assert.deepEqual(current,['category','id','title']);
  const links=specs.find(s=>s.name==='Links');
  const result=plain(core.headers(links,headersFromSource('HEADERS'),2));
  assert.equal(result.schemaStatus,'headers_match');
  assert.equal(result.migrationStatus,'blocked');
  assert.equal(result.unmappedFields.length,10);
  assert.deepEqual(result.demoComparableFields,['ID','タイトル','カテゴリ']);
  for(const name of ['URL','利用者に公開','非公開フィルター','サムネイルURL','メモ'])assert.ok(result.unmappedFields.includes(name));
});

test('diagnostics report missing, duplicate, extra and optional columns without exposing their values',()=>{
  const spec=specs[0];
  const header=spec.required.filter(h=>h!=='URL').concat(['ID','', 'private-unknown-header','private-unknown-header']);
  const result=plain(core.headers(spec,header,21));
  assert.equal(result.schemaStatus,'review');
  assert.equal(result.migrationStatus,'blocked');
  assert.deepEqual(result.missingRequired,['URL']);
  assert.deepEqual(result.missingOptional,['非公開フィルター','サムネイルURL']);
  assert.deepEqual(result.duplicateKnown,['ID']);
  assert.equal(result.unknownHeaderCount,2);
  assert.equal(result.duplicateUnknownCount,1);
  assert.equal(result.blankHeaderCount,1);
  assert.ok(result.warnings.includes('demo_capacity_exceeded'));
  assert.ok(!JSON.stringify(result).includes('private-unknown-header'));
  assert.throws(()=>core.headers(spec,Array(513).fill('a'),0));
  assert.throws(()=>core.headers(spec,['ID'],-1));
});

function fixture({enabled=true,role='ADMIN',id=testId,configured=testId,revoked=false}={}){
  const calls=[],props={ORACLE_SCHEMA_AUDIT_ENABLED:enabled?'1':'0',
    ORACLE_SCHEMA_AUDIT_TEST_SHEET_ID:configured,FIXTURE_SHEET_PROPERTY:id};
  let checks=0;
  const context={
    SPREADSHEET_PROPERTY:'FIXTURE_SHEET_PROPERTY',
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>props[key]})},
    isSessionValid_:(r,t)=>{checks++;return r==='ADMIN'&&role==='ADMIN'&&t===token&&!(revoked&&checks>1);},
    SpreadsheetApp:{openById:sheetId=>{
      assert.equal(sheetId,testId);calls.push('open');
      return {getSheetByName:name=>{
        calls.push('sheet:'+name);
        if(name==='Trash')return null;
        const spec=specs.find(s=>s.name===name);
        assert.ok(spec);
        const header=[...spec.required,...spec.optional];
        if(name==='Links')header.push('fictional-private-unknown');
        return {getLastRow:()=>name==='Memos'?0:3,getLastColumn:()=>name==='ClickLogs'?513:header.length,
          getRange:(row,col,rows,cols)=>{
            assert.deepEqual([row,col,rows,cols],[1,1,1,header.length]);
            calls.push('headers:'+name);
            return {getDisplayValues:()=>[header]};
          }};
      }};
    }},
  };
  return {call:runInNewContext(audit+'\noracleAuditMigrationSchema;',context),calls,get checks(){return checks;}};
}
test('GAS audit reads only fixed header ranges in an explicitly configured test copy',()=>{
  const f=fixture(),result=plain(f.call(token));
  assert.equal(result.ok,true);assert.equal(result.migrationReady,false);
  assert.equal(result.mode,'header_only_test_inventory');assert.equal(f.checks,2);
  assert.equal(result.sheets.length,8);
  assert.ok(result.sheets.every(s=>s.migrationStatus==='blocked'));
  assert.equal(result.sheets.find(s=>s.name==='Links').physicalDataRows,2);
  assert.equal(result.sheets.find(s=>s.name==='Trash').schemaStatus,'missing');
  assert.equal(result.sheets.find(s=>s.name==='ClickLogs').schemaStatus,'unsupported_dimensions');
  assert.equal(result.sheets.find(s=>s.name==='Memos').physicalDataRows,0);
  assert.ok(!f.calls.includes('headers:ClickLogs'));assert.ok(!f.calls.includes('headers:Memos'));
  assert.ok(result.unverifiedDomains.includes('survey_content'));
  const serialized=JSON.stringify(result);
  for(const value of [testId,token,'fictional-private-unknown'])assert.ok(!serialized.includes(value));
});

test('GAS audit rejects disabled, visitor, audit-only, mismatched sheet and revoked sessions',()=>{
  for(const options of [{enabled:false},{role:'VISITOR'},{role:'AUDIT'},{configured:''},{id:'another-fixture-sheet-000000'}]){
    const f=fixture(options);assert.throws(()=>f.call(token));assert.deepEqual(f.calls,[]);
  }
  const invalid=fixture();assert.throws(()=>invalid.call('fake'));assert.deepEqual(invalid.calls,[]);
  const revoked=fixture({revoked:true});assert.throws(()=>revoked.call(token));assert.equal(revoked.checks,2);
});
