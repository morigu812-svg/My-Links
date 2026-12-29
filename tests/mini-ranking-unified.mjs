import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code=fs.readFileSync('Code.gs','utf8');
function iterator(items){
 let index=0;return {hasNext:()=>index<items.length,next:()=>items[index++]};
}
function fixture({duplicate=false,existing=true}={}){
 const properties=new Map(),files=new Map(),writes=[];
 let created=0,locks=0;
 const folder={
  getFilesByName:name=>iterator(files.has(name)?[files.get(name)]:[]),
  createFile(name,contents){
   created++;
   const file={getId:()=>name,setContent:()=>writes.push(name)};
   files.set(name,file);return file;
  }
 };
 const context=vm.createContext({
  console,PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties.get(key),setProperty:(key,value)=>properties.set(key,value)})},
  LockService:{getScriptLock:()=>({acquire(){locks++;},releaseLock(){}})},
  MimeType:{PLAIN_TEXT:'text/plain'},
  DriveApp:{getFoldersByName:()=>iterator(existing?(duplicate?[folder,folder]:[folder]):[]),createFolder:()=>folder}
 });
 vm.runInContext(code,context);
 context.resourceLock_=context.LockService.getScriptLock;
 for(const name of Object.values(vm.runInContext('RANKING_BOARDS',context))){
  files.set(name+'.json',{getId:()=>name+'.json',setContent:()=>writes.push(name)});
 }
 return {context,properties,writes,get created(){return created;},get locks(){return locks;}};
}
test('rankings, bridge and normal LINK BASE requests dispatch independently in one doGet',()=>{
 const {context}=fixture();
 context.miniGamesRankingDoGet_=event=>({ranking:event.parameter.board});
 context.HtmlService={XFrameOptionsMode:{ALLOWALL:'all'},createHtmlOutputFromFile:file=>({setTitle(){return this;},setXFrameOptionsMode(){return {file};}})};
 context.ensureSheet_=()=>{};
 assert.equal(context.doGet({parameter:{mode:'miniRanking',board:'2048'}}).ranking,'2048');
 assert.equal(context.doGet({parameter:{mode:'bridge'}}).file,'bridge');
 assert.equal(context.doGet({parameter:{}}).file,'index');
});
test('unified setup attaches the existing Drive files without overwriting records',()=>{
 const s=fixture();
 s.context.setupMiniGamesRanking_();
 const map=JSON.parse(s.properties.get('MINI_GAMES_RANKING_DRIVE_FILES_V1'));
 assert.equal(Object.keys(map).length,17);
 assert.equal(s.created,0);
 assert.deepEqual(s.writes,[]);
 s.context.setupMiniGamesRanking_();
 assert.equal(s.locks,1,'normal ranking reads do not contend for the main script lock');
});
test('ambiguous old folders fail without creating a replacement ranking',()=>{
 const s=fixture({duplicate:true});
 assert.throws(()=>s.context.setupMiniGamesRanking_(),/AMBIGUOUS_FOLDER/);
 assert.equal(s.created,0);
 assert.equal(s.properties.size,0);
});
test('ranking client uses the main LINK BASE deployment and routes its JSONP reads',()=>{
 const main=fs.readFileSync('index-page.js','utf8');
 const client=fs.readFileSync('virtual/arcade/gas-ranking.mjs','utf8');
 const url=main.match(/const GAS_URL='([^']+)'/)[1];
 assert.ok(client.includes("export const endpoint = '"+url+"'"));
 assert.ok(client.includes("mode:'miniRanking'"));
 assert.equal((code.match(/function doGet\(/g)||[]).length,1);
 assert.equal((code.match(/function doPost\(/g)||[]).length,1);
 assert.ok(!fs.existsSync('docs/mini-games-ranking/Code.gs'));
});
