const vm=require('node:vm'), fs=require('node:fs'), assert=require('node:assert/strict');
const src=file=>fs.readFileSync('assets/formats/'+file,'utf8');
const languages=new Set();
for(let i=0;i<=4;i++){
  const env={self:{},console};
  vm.createContext(env);
  vm.runInContext(src('syntax0.js'),env);
  if(i)vm.runInContext(src('syntax'+i+'.js'),env);
  const {hljs,index}=env.self;
  for(const lang of hljs.listLanguages()){
    if(index[lang]!==i)continue;
    assert.ok(hljs.highlight('hello 123', {language:lang}).value);
    languages.add(lang);
  }
}
assert.equal(languages.size,192);
console.log('PASS',languages.size,'syntax grammars');
