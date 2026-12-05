import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs';
import {divisions,captureScore,pendingRecords} from '../virtual/arcade/gas-ranking.mjs';

const code=fs.readFileSync(new URL('../docs/mini-games-ranking/Code.gs',import.meta.url),'utf8');
const id='abcabcab-cdef-4567-abcd-abcdefabcdef';
function gas(){
 const records=new Map();
 const context=vm.createContext({
  ContentService:{MimeType:{JSON:'json',JAVASCRIPT:'js'},createTextOutput:body=>({setMimeType:()=>JSON.parse(body)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  SpreadsheetApp:{flush(){}}
 });
 vm.runInContext(code,context);
 context.rankingSheet_=board=>{
  if(!records.has(board))records.set(board,[]);
  const rows=records.get(board);
  return {getLastRow:()=>rows.length+1,appendRow:row=>rows.push(row),
   getRange:(start,col,len)=>({getValues:()=>rows.slice(start-2,start-2+len),createTextFinder:key=>({
    matchEntireCell(){return this;},matchCase(){return this;},useRegularExpression(){return this;},
    findNext(){const i=rows.findIndex(r=>r[0]===key);return i<0?null:{getRow:()=>i+2};}
   })})};
 };
 return context;
}
test('all 17 public divisions match the spreadsheet and confirm retried scores once',()=>{
 const api=gas();
 assert.deepEqual(divisions.map(d=>d.key).sort(),Array.from(vm.runInContext('Object.keys(RANKING_BOARDS)',api)).sort());
 const send=(board,score)=>api.doPost({postData:{type:'text/plain',contents:JSON.stringify({action:'submit',id,board,name:'プレイヤー',score})}});
 for(const {key} of divisions){
  assert.equal(send(key,8).saved,true);
  assert.equal(send(key,8).duplicate,true);
  assert.equal(send(key,7).error,'ID_CONFLICT');
  assert.equal(api.doGet({parameter:{action:'list',board:key}}).entries.length,1);
  assert.equal(api.doGet({parameter:{action:'receipt',board:key,id}}).entry.score,8);
 }
 assert.equal(send('chess',21).ok,false);
});
test('only won board games qualify, the best unsent score survives a reload and a pending retry is preserved',()=>{
 const storage=new Map();
 globalThis.localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 try{
  const run={token:id,game:'chess',mode:'level-7'};
  captureScore(run,0);assert.equal(storage.size,0);
  captureScore(run,1);assert.equal(pendingRecords('chess')[0].score,7);
  captureScore({...run,mode:'level-1',token:crypto.randomUUID()},1);assert.equal(storage.size,1);
  const [key,value]=[...storage][0];storage.set(key,JSON.stringify({...JSON.parse(value),name:'テスト'}));
  captureScore({...run,mode:'level-12',token:crypto.randomUUID()},1);assert.deepEqual(pendingRecords('chess').map(r=>r.score),[12,7]);
 }finally{delete globalThis.localStorage;}
});
