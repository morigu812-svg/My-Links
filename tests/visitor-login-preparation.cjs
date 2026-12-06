const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('index-page.js', 'utf8');
const start = source.indexOf('function prepareVisitorLogin()');
const end = source.indexOf('\n}', start) + 2;
const prepareSource = source.slice(start, end);

for (const failure of ['empty', 'rejected']) {
 test('login preparation recovers after ' + failure + ' identity lookup', async () => {
  let attempts = 0;
  const prepare = new Function('getNoticeBrowserId', 'visitorIdentitySecret', 'waitForBridge',
   'let visitorLoginPreparation;\n' + prepareSource + '\nreturn prepareVisitorLogin;'
  )(
   () => 'browser-test',
   async () => {
    attempts++;
    if (attempts === 1) {
     if (failure === 'rejected') throw Error('temporary failure');
     return '';
    }
    return 'valid-secret';
   },
   async () => {}
  );
  if (failure === 'rejected') await assert.rejects(prepare(), /temporary failure/);
  else assert.equal((await prepare()).secret, '');
  assert.equal((await prepare()).secret, 'valid-secret');
  await prepare();
  assert.equal(attempts, 2);
 });
}
