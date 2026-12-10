// CI-only end-to-end cutover preparation using entirely fictional data.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,lstatSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LINK_FIELDS} from '../legacy/link-schema.mjs';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS} from '../legacy/auxiliary-schema.mjs';
import {prepareCutover,verifyPreparedCutover} from './prepare-cutover.mjs';
import {verifyRelease} from './release.mjs';
import {inspectCoreDatabase} from '../core-store.mjs';

const dir=mkdtempSync(join(tmpdir(),'linkbase-cutover-'));
try{
  const at='2026-12-09T00:00:00.000Z';
  const link={ID:'fixture-1','タイトル':'検証資料','URL':'https://example.invalid/','カテゴリ':'検証','メモ':'架空データ',
    'お気に入り':false,'作成日時':at,'更新日時':at,'利用者に公開':true,'開き方':'internal','NEWラベル':false,
    '非公開フィルター':'[]','サムネイルURL':''};
  const table=(fields,...rows)=>[fields.map(f=>f[0]),...rows.map(row=>fields.map(f=>row[f[0]]??''))];
  const snapshot={format:'link-base-core-backup',version:2,capturedAt:at,tables:{
    Links:table(LINK_FIELDS,link),OfficialLinks:table(OFFICIAL_FIELDS),Trash:table(TRASH_FIELDS),Memos:table(MEMO_FIELDS),
  },engagement:{
    favorites:[['利用者','リンクID'],['visitor-'+'a'.repeat(64),'fixture-1']],
    views:[['リンクID','閲覧数','公開'],['fixture-1',42,false]],viewsSource:'LinkViewCounts',
  }};
  const source=join(dir,'input.json'),dest=join(dir,'prepared');
  writeFileSync(source,JSON.stringify(snapshot),{mode:0o600});
  const origin='https://fixture.example.invalid';
  const summary=prepareCutover(source,dest,origin);
  assert.equal(summary.activated,false);
  assert.equal(summary.backupAndRestoreVerified,true);
  assert.equal(summary.releaseVerified,true);
  assert.equal(summary.engagement.ready,true);
  assert.equal(summary.counts.Links,1);
  assert.equal(summary.bridgeSourceAllowsOrigin,false);
  assert.deepEqual(inspectCoreDatabase(join(dest,'core.sqlite')),inspectCoreDatabase(join(dest,'restore-check.sqlite')));
  const gas=JSON.parse(readFileSync(join(dest,'gas-properties.json'),'utf8'));
  const env=readFileSync(join(dest,'oracle.env'),'utf8');
  assert.equal(gas.ORACLE_CORE_ENABLED,'0');
  assert.equal(gas.ORACLE_CORE_ENGAGEMENT_ENABLED,'0');
  assert.equal(gas.ORACLE_CORE_API_ORIGIN,origin);
  assert.match(gas.ORACLE_CORE_SHARED_KEY,/^[a-f0-9]{64}$/);
  assert.ok(env.includes('ORACLE_CORE_ENABLED="0"'));
  assert.ok(env.includes(gas.ORACLE_CORE_SHARED_KEY));
  assert.ok(!JSON.stringify(summary).includes(gas.ORACLE_CORE_SHARED_KEY));
  for(const file of ['oracle.env','gas-properties.json','core.sqlite','restore-check.sqlite'])
    assert.equal(lstatSync(join(dest,file)).mode&0o077,0);
  assert.equal(verifyRelease(join(dest,'release')).activated,false);
  for(const file of ['Code.gs','oracle','release.json','oracle.env','core.sqlite'])
    assert.equal(existsSync(join(dest,'release','public',file)),false);
  assert.throws(()=>prepareCutover(source,dest,origin),/EEXIST/);
  const report=verifyPreparedCutover(dest);
  assert.equal(report.ok,true);
  assert.equal(report.activated,false);
  assert.ok(!JSON.stringify(report).includes(gas.ORACLE_CORE_SHARED_KEY));
  // The same object keys in another insertion order are still identical data.
  const summaryPath=join(dest,'summary.json'),originalSummary=readFileSync(summaryPath,'utf8');
  const stored=JSON.parse(originalSummary);
  const reordered={...stored,counts:Object.fromEntries(Object.entries(stored.counts).reverse())};
  writeFileSync(summaryPath,JSON.stringify(reordered));
  assert.equal(verifyPreparedCutover(dest).ok,true);
  // Actual differences must still be rejected, including types and engagement counts.
  for(const invalid of [
    {...stored,counts:{...stored.counts,Links:stored.counts.Links+1}},
    {...stored,counts:{...stored.counts,Links:String(stored.counts.Links)}},
    {...stored,counts:{...stored.counts,Unexpected:0}},
    {...stored,engagement:{...stored.engagement,favoriteCount:stored.engagement.favoriteCount+1}},
  ]){
    writeFileSync(summaryPath,JSON.stringify(invalid));
    assert.throws(()=>verifyPreparedCutover(dest),/Cutover data report mismatch/);
  }
  writeFileSync(summaryPath,originalSummary);
  const gasPath=join(dest,'gas-properties.json');
  writeFileSync(gasPath,JSON.stringify({...gas,ORACLE_CORE_ENABLED:'1'}));
  assert.throws(()=>verifyPreparedCutover(dest),/GAS configuration mismatch/);
  writeFileSync(gasPath,JSON.stringify(gas));
  const envPath=join(dest,'oracle.env');
  writeFileSync(envPath,env.replace(gas.ORACLE_CORE_SHARED_KEY,'0'.repeat(64)));
  assert.throws(()=>verifyPreparedCutover(dest),/Oracle configuration mismatch/);
  writeFileSync(envPath,env);
  const primary=join(dest,'core.sqlite'),original=readFileSync(primary);
  const corrupted=Buffer.from(original);
  corrupted[corrupted.length-1]^=1;
  writeFileSync(primary,corrupted);
  assert.throws(()=>verifyPreparedCutover(dest),/checksum mismatch/);
  writeFileSync(primary,original);
  assert.equal(verifyPreparedCutover(dest).ok,true);
  console.log('CUTOVER_PREPARATION_OK');
}catch(error){console.error('Cutover smoke test failed:',error.message);process.exitCode=1;}
finally{rmSync(dir,{recursive:true,force:true});}
