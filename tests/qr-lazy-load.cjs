const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
async function run(read) {
  const window = {}, scripts = [], removed = [], timers = new Map();
  let n = 0;
  const document = { currentScript:{src:'https://fixture.test/site/ui-qrcode-loader.js?v=1'}, createElement(){return {remove(){removed.push(this)}}},head:{append(script){scripts.push(script)}}};
  new Function('window','document','URL','setTimeout','clearTimeout',read('ui-qrcode-loader.js'))(window,document,URL,fn=>{timers.set(++n,fn);return n},id=>timers.delete(id));
  assert.equal(scripts.length,0);
  const a=window.LinkBaseLoadQr(), b=window.LinkBaseLoadQr();
  assert.equal(a,b);assert.equal(scripts.length,1);
  assert.equal(scripts[0].src,'https://fixture.test/site/ui-qrcode.js?v=1');
  scripts[0].onerror();await assert.rejects(a);assert.equal(removed.length,1);
  const retry=window.LinkBaseLoadQr();assert.equal(scripts.length,2);
  window.qrcode=function(){};scripts[1].onload();await retry;
  await window.LinkBaseLoadQr();assert.equal(scripts.length,2);assert.equal(timers.size,0);
  delete window.qrcode;
  const timeout=window.LinkBaseLoadQr();[...timers.values()][0]();await assert.rejects(timeout);
  assert.equal(removed.length,2);
  for(const file of ['index.html','admin.html']){
    const html=read(file),share=html.match(/<script id="lc-share-script">([\s\S]*?)<\/script>/);
    assert.ok(share);new Function(share[1]);
    assert.ok(html.includes('./ui-qrcode-loader.js?v=1'));
    assert.ok(!/<script[^>]*src="[^"]*ui-qrcode\.js/.test(html));
    assert.ok(share[1].includes('qrRevision++'),'closing invalidates pending QR');
    assert.ok(share[1].includes('navigator.clipboard'),'copy fallback retained');
  }
}
module.exports=run;
if(require.main===module)run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8')).then(()=>console.log('PASS QR lazy load, retry and timeout')).catch(e=>{console.error(e);process.exitCode=1});
