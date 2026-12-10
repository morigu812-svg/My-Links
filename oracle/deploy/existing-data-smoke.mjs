// No live data or external service access.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,lstatSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {prepareExistingDataRelease,verifyExistingDataRelease} from './prepare-existing-data.mjs';
const root=mkdtempSync(join(tmpdir(),'linkbase-existing-data-')),dest=join(root,'prepared');
try{
  const report=prepareExistingDataRelease(dest);
  assert.equal(report.deployed,false);
  assert.equal(report.liveApplicationVerified,false);
  assert.equal(report.originalBackendPackaged,true);
  assert.deepEqual(report.expectedMigrationFlags,{ORACLE_CORE_ENABLED:'0',ORACLE_CORE_ENGAGEMENT_ENABLED:'0',ORACLE_MIGRATION_CHECK_ENABLED:'0'});
  assert.deepEqual(verifyExistingDataRelease(dest),report);
  assert.ok(readFileSync(join(dest,'release','gas','Code.gs')).equals(readFileSync(new URL('../../Code.gs',import.meta.url))));
  assert.ok(readFileSync(join(dest,'release','gas','bridge.html')).equals(readFileSync(new URL('../../bridge.html',import.meta.url))));
  for(const file of ['Code.gs','ExistingDataCheck.gs','expected-disabled-flags.json','oracle','core.sqlite','gas-properties.json','oracle.env']){
    assert.equal(existsSync(join(dest,'release','public',file)),false);
  }
  for(const file of ['core.sqlite','stage','oracle.env','gas-properties.json','backup'])assert.equal(existsSync(join(dest,file)),false);
  for(const file of ['ExistingDataCheck.gs','summary.json','expected-disabled-flags.json'])assert.equal(lstatSync(join(dest,file)).mode&0o077,0);
  assert.throws(()=>prepareExistingDataRelease(dest),/EEXIST/);
  const flagPath=join(dest,'expected-disabled-flags.json'),original=readFileSync(flagPath);
  writeFileSync(flagPath,JSON.stringify({...report.expectedMigrationFlags,ORACLE_CORE_ENABLED:'1'}));
  assert.throws(()=>verifyExistingDataRelease(dest),/Expected flags mismatch/);
  writeFileSync(flagPath,original);
  const helperPath=join(dest,'ExistingDataCheck.gs'),helper=readFileSync(helperPath);
  writeFileSync(helperPath,Buffer.concat([helper,Buffer.from('\n// changed')]));
  assert.throws(()=>verifyExistingDataRelease(dest),/Preflight source mismatch/);
  writeFileSync(helperPath,helper);
  assert.deepEqual(verifyExistingDataRelease(dest),report);
  console.log('EXISTING_DATA_SOURCE_RELEASE_OK');
}finally{rmSync(root,{recursive:true,force:true});}
