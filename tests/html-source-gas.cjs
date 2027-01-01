const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const cache=new Map(),requests=[],queue=[];
const context={
  requireAdmin_:token=>{if(token!=='admin')throw Error('no session');},
  deskMemberId_:()=> 'member',
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  CacheService:{getScriptCache:()=>({getAll:keys=>Object.fromEntries(keys.map(k=>[k,cache.get(k)])),putAll:values=>Object.entries(values).forEach(([k,v])=>cache.set(k,v))})},
  UrlFetchApp:{fetch(url,options){
    requests.push(url);
    assert.equal(options.followRedirects,false);
    assert.equal(options.validateHttpsCertificates,true);
    assert.equal(options.method,'get');
    assert.deepEqual(Object.keys(options.headers),['Accept']);
    return queue.shift();
  }},
  Date:{now:()=>100000}
};
const gs=fs.readFileSync('Code.gs','utf8');
vm.runInNewContext(gs.slice(gs.indexOf('function fetchPublicHtml(')),context);
const read=(url='https://example.org/')=>context.fetchPublicHtml(url,'admin');
const response=(status,headers,body='hello')=>({
  getHeaders:()=>headers,getResponseCode:()=>status,getContent:()=>Buffer.from(body),
  getContentText:enc=>enc==='Shift_JIS'?'日本語':body
});
assert.throws(()=>context.fetchPublicHtml('https://example.org/',null),/session/);
for(const url of ['http://example.org','https://localhost','https://127.0.0.1','https://[::1]','https://example.org:8080/',
  'https://user@example.org','https://server.local','https://example.org\\@other.org','https://example.org\n','file:///etc','https://long.org/'+'x'.repeat(2050)]){
  assert.throws(()=>read(url),/HTTPS/);
}
assert.equal(requests.length,0);
queue.push(response(302,{Location:'//www.example.org/dir/a'}),response(301,{location:'next?q=1'}),
  response(200,{'Content-Type':'text/html; charset=UTF-8'},'<script>example()</script>'));
const page=read('https://Example.org/#ignore');
assert.equal(page.base,'https://www.example.org/dir/next');
assert.equal(page.html,'<script>example()</script>');
assert.deepEqual(requests,['https://example.org/','https://www.example.org/dir/a','https://www.example.org/dir/next?q=1']);
queue.push(response(302,{Location:'https://example.internal/'}));
assert.throws(()=>read(),/HTTPS/);
assert.equal(requests.length,4);
queue.push(response(302,{Location:'/'}));
assert.throws(()=>read(),/転送/);
queue.push(response(200,{'content-type':'text/html'},'<meta charset=Shift_JIS>'));
assert.equal(read().html,'日本語');
const largeHtml='x'.repeat(6500000)+'終';
queue.push(response(403,{}),response(200,{'Content-Type':'image/png'}),response(200,{'Content-Type':'text/html','Content-Length':String(Buffer.byteLength(largeHtml))},largeHtml));
assert.throws(()=>read(),/403/);
assert.throws(()=>read(),/HTML形式/);
assert.equal(read().html,largeHtml);
cache.set('LB_HTML_1_member','12');
assert.throws(()=>read(),/1分/);
assert.doesNotMatch(fs.readFileSync('bridge.html','utf8'),/'fetchPublicHtml'/);
console.log('PASS HTML source access, redirects, response types, encoding and quota');

const batches=[];
context.UrlFetchApp.fetchAll=jobs=>{
  batches.push(jobs.map(job=>job.url));
  return jobs.map(job=>{
    assert.equal(job.headers.Accept,'text/css');
    return context.UrlFetchApp.fetch(job.url,job);
  });
};
const css=urls=>context.fetchPublicCss(urls,'admin');
assert.throws(()=>context.fetchPublicCss(['https://example.org/x.css'],null),/session/);
assert.throws(()=>css(['http://localhost/site.css']),/HTTPS/);
assert.throws(()=>css(Array(13).fill('https://example.org/x.css')),/12/);
const largeCss='/*'+'a'.repeat(2200000)+'*/body{color:red}';
queue.push(response(302,{Location:'../assets/main.css'}),response(200,{'content-type':'text/html'}),
  response(200,{'content-type':'text/css','content-length':String(largeCss.length)},largeCss),response(302,{Location:'https://server.local/test'}),
  response(200,{'content-type':'text/css;charset=Shift_JIS'}),response(200,{'content-type':'text/css'},'h1{color:red}'));
const styles=css(['main','html','large','internal','text'].map(k=>'https://example.org/styles/'+k+'.css'));
assert.equal(styles[0].css,'h1{color:red}');
assert.equal(styles[1],null);
assert.equal(styles[2].css,largeCss);
assert.equal(styles[3],null);
assert.equal(styles[4].css,'日本語');
assert.equal(batches.length,2);
assert.equal(batches[1].length,1);
cache.set('LB_CSS_1_member','48');
assert.throws(()=>css(['https://example.org/style.css']),/集中/);
assert.doesNotMatch(fs.readFileSync('bridge.html','utf8'),/'fetchPublicCss'/);
console.log('PASS CSS batching, access, redirects, type, size and quota');

cache.clear();
for(const mime of ['text/css','text/x-python','application/javascript','text/markdown','application/ld+json','application/json','application/xml','application/yaml','image/svg+xml']){
  queue.push(response(200,{'Content-Type':mime+'; charset=UTF-8'},'<script>literal</script>'));
  const doc=read();
  assert.equal(doc.mime,mime);
  assert.equal(doc.html,'<script>literal</script>');
}
queue.push(response(200,{'Content-Type':'text/plain'},'binary\x00data'));
assert.throws(()=>read(),/バイナリ/);
queue.push({...response(200,{'Content-Type':'text/plain'}),getContent:()=>[-1,-2,65,0],getContentText:charset=>charset==='UTF-16LE'?'\uFEFFA':'?'});
assert.equal(read().html,'A');
console.log('PASS document media types, binary rejection and UTF-16');
