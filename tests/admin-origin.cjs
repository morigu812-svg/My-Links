const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {adminRedirect}=require('../scripts/build-public.cjs');
const origin='https://link-base2.onrender.com';
for(const file of ['admin.html','admin-audit.html']){
 const guard=fs.readFileSync(file,'utf8').split('<script id="admin-origin">')[1].split('</script>')[0];
 for(const name of ['my-links-phdf','my-links-fzej','my-links-test',...Array.from({length:6},(_,i)=>'link-base'+(i+1))]){
  const hostname=name+'.onrender.com',url='https://'+hostname,redirect=adminRedirect(hostname,file);
  let next;
  vm.runInNewContext(guard,{location:{hostname,origin:url,search:'?secret=test',hash:'#private',replace:value=>next=value},document:{documentElement:{}}});
  if(url===origin){assert.equal(redirect,null);assert.equal(next,undefined)}
  else{assert.equal(next,origin+'/'+file);assert.ok(redirect.includes('0;url='+next));assert.ok(!redirect.includes('<form'))}
 }
}
assert.ok(fs.readFileSync('index.html','utf8').includes('href="'+origin+'/admin.html"'));
