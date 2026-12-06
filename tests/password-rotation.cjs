const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../Code.gs'),'utf8');
const extract=name=>{
 const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start,name);return source.slice(start,end);
};
const props=new Map([['LINK_CORE_ADMIN_PASSWORD','admin-old'],['LINK_CORE_VISITOR_PASSWORD','visitor-old']]);
const context={PropertiesService:{getScriptProperties:()=>({getProperty:key=>props.get(key)||null})},
 Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_kind,text)=>[...crypto.createHash('sha256').update(text).digest()]}};
const code='const SESSION_GENERATION_PROPERTY="LINK_CORE_SESSION_GENERATION";'+
 ['credentialGeneration_','sessionGeneration_','visitorSessionGeneration_'].map(extract).join('\n')+
 ';return {sessionGeneration_,visitorSessionGeneration_}';
const api=new Function('context','with(context){'+code+'}')(context);
const admin=api.sessionGeneration_(),visitor=api.visitorSessionGeneration_();
assert.ok(!admin.includes('admin-old')&&!visitor.includes('visitor-old'),'session values never contain passwords');
props.set('LINK_CORE_VISITOR_PASSWORD','visitor-new');
assert.notEqual(api.visitorSessionGeneration_(),visitor,'visitor password rotation revokes old visitor sessions');
assert.equal(api.sessionGeneration_(),admin,'visitor password changes do not invalidate admin sessions');
props.set('LINK_CORE_ADMIN_PASSWORD','admin-new');
assert.notEqual(api.sessionGeneration_(),admin,'admin password rotation revokes old admin sessions');
assert.notEqual(api.visitorSessionGeneration_(),visitor,'admin rotation also revokes dependent visitor sessions');
console.log('PASS credential rotation changes session generations without storing plaintext');
