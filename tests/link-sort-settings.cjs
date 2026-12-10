const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const source=read('Code.gs');
const begin=source.indexOf('const LINK_SORT_MODES_ ='),end=source.indexOf('function setLinkViewVisibility(',begin);
const auth=source.match(/function requireAdminAudit_\(token\)\{[^\n]+\}/)[0];
const stored=new Map();
let locked=false,writes=0,active=true,revokeOnLock=false;
const PropertiesService={getScriptProperties:()=>({getProperty:key=>stored.get(key)||null,setProperty:(key,value)=>{stored.set(key,value);writes++}})};
const LockService={getScriptLock:()=>({waitLock(){assert.equal(locked,false);locked=true;if(revokeOnLock)active=false},releaseLock(){locked=false}})};
const valid=(role,token)=>role==='AUDIT'?token==='audit'&&active:role==='ADMIN'?token==='admin':role==='VISITOR'&&token==='visitor';
const api=new Function('PropertiesService','LockService','isSessionValid_','requireLinkViewer_','getLinksForToken_','linkViewsSnapshot_',auth+'\n'+source.slice(begin,end)+'\nreturn {getLinkSortSettings,saveLinkSortSettings,getLinkViewCounts};')
(PropertiesService,LockService,valid,token=>{if(!valid('ADMIN',token)&&!valid('VISITOR',token))throw Error('viewer required')},()=>({links:[{id:'a',title:'A'},{id:'b',title:'B'}]}),()=>({entries:[{id:'a',count:55,public:false},{id:'b',count:7,public:true}]}));
assert.equal(api.getLinkSortSettings('audit').sortMode,'popular');
for(const token of ['admin','visitor','',null]){
 assert.throws(()=>api.getLinkSortSettings(token),/監査用ログイン/);
 assert.throws(()=>api.saveLinkSortSettings('least',token),/監査用ログイン/);
}
assert.equal(writes,0);
assert.throws(()=>api.saveLinkSortSettings('invalid','audit'),/不正/);
assert.equal(writes,0);
for(const mode of ['least','newest','oldest','title','popular']){
 assert.equal(api.saveLinkSortSettings(mode,'audit').sortMode,mode);
 assert.equal(api.getLinkViewCounts('admin').sortMode,mode);
 assert.equal(api.getLinkViewCounts('visitor').sortMode,mode);
}
assert.equal(api.getLinkViewCounts('admin').links[0].count,55);
assert.equal('count' in api.getLinkViewCounts('visitor').links[0],false);
revokeOnLock=true;
assert.throws(()=>api.saveLinkSortSettings('title','audit'),/監査用ログイン/);
assert.equal(locked,false);
assert.equal(writes,5);
assert.equal(api.getLinkViewCounts('visitor').sortMode,'popular');
stored.set('LINK_CORE_LINK_SORT_MODE','broken');assert.equal(api.getLinkViewCounts('visitor').sortMode,'popular');
assert.match(read('bridge.html'),/'getLinkSortSettings',\s*'saveLinkSortSettings'/);
assert.match(read('admin-audit.html'),/id="auditLinkSortSettings"[^>]*hidden/);
for(const p of ['index.html','admin.html'])assert.equal(read(p).includes('auditLinkSortSettings'),false);
console.log('PASS: audit-only settings, revoked-session race, validation, shared mode, hidden count privacy and default fallback');
