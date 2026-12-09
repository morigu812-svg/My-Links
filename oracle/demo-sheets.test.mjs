import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createDemoSheetsProvider, demoSheetsFromEnv, parseDemoRows } from './demo-sheets.mjs';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const serviceAccount = {
  type: 'service_account',
  client_email: 'demo@example.iam.gserviceaccount.com',
  private_key: privateKey.export({type:'pkcs8',format:'pem'}),
};
const spreadsheetId = 'synthetic_test_id_only_1234567';
const header = ['id','title','category'];
const response = (value, status = 200) => Response.json(value, { status });
test('strict demo sheet schema', () => {
  assert.deepEqual(parseDemoRows({values:[header,['a',' 資料 ','学習'],[]]}),[{id:'a',title:'資料',category:'学習'}]);
  assert.deepEqual(parseDemoRows({values:[header]}),[]);
  for (const values of [
    [], [['id','title','secret']], [header,['a','title']],
    [header,['a','title','cat'],['a','duplicate','cat']],
    [header,['a','x'.repeat(161),'cat']], [header,['a',1,'cat']],
    [header,...Array.from({length:21},(_,i)=>['i'+i,'title','cat'])],
  ]) assert.throws(()=>parseDemoRows({values}));
  assert.equal(demoSheetsFromEnv({}),undefined);
  assert.throws(()=>demoSheetsFromEnv({DEMO_SHEETS_ID:spreadsheetId}));
});
test('fixed OAuth and Sheets requests, cache and request coalescing', async () => {
  let time = 1700000000000;
  const calls = [];
  const provider = createDemoSheetsProvider({spreadsheetId,serviceAccount}, {
    now:()=>time,
    fetchImpl:async (url, init) => {
      calls.push(url);
      assert.equal(init.redirect,'error');
      if (url === 'https://oauth2.googleapis.com/token') {
        assert.equal(init.method,'POST');
        assert.equal(init.body.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');
        const [head,body,sig] = init.body.get('assertion').split('.');
        assert.equal(verify('RSA-SHA256',Buffer.from(head+'.'+body),publicKey,Buffer.from(sig,'base64url')),true);
        assert.deepEqual(JSON.parse(Buffer.from(head,'base64url')), {alg:'RS256',typ:'JWT'});
        assert.deepEqual(JSON.parse(Buffer.from(body,'base64url')), {
          iss:serviceAccount.client_email, scope:'https://www.googleapis.com/auth/spreadsheets.readonly',
          aud:url, iat:Math.floor(time/1000), exp:Math.floor(time/1000)+600
        });
        return response({access_token:'test-token',token_type:'Bearer',expires_in:3600});
      }
      const u = new URL(url);
      assert.equal(u.origin,'https://sheets.googleapis.com');
      assert.equal(decodeURIComponent(u.pathname),'/v4/spreadsheets/'+spreadsheetId+'/values/DemoItems!A1:C21');
      assert.equal(u.searchParams.get('valueRenderOption'),'FORMATTED_VALUE');
      assert.equal(init.method,'GET');
      assert.equal(init.headers.Authorization,'Bearer test-token');
      return response({values:[header,['test','サンプル','学習']]});
    },
  });
  const [first,second] = await Promise.all([provider(),provider()]);
  assert.equal(first,second);
  assert.equal(first.length,1);
  assert.equal(calls.length,2);
  assert.equal(await provider(),first);
  assert.equal(calls.length,2);
  time += 15001;
  await provider();
  assert.equal(calls.length,3);
  time += 3600000;
  await provider();
  assert.equal(calls.length,5);
});
test('upstream errors do not fall back to stale data and 401 invalidates the cached token', async () => {
  let time=1700000000000, tokenCalls=0, fail=false;
  const provider=createDemoSheetsProvider({spreadsheetId,serviceAccount},{
    now:()=>time,
    fetchImpl:async url=>{
      if(url==='https://oauth2.googleapis.com/token'){
        tokenCalls++;
        return response({access_token:'test-token',token_type:'Bearer',expires_in:3600});
      }
      return fail ? response({error:'unauthorized'},401) : response({values:[header,['a','title','cat']]});
    },
  });
  await provider();
  time+=15001;
  fail=true;
  await assert.rejects(provider());
  fail=false;
  await provider();
  assert.equal(tokenCalls,2);
});
