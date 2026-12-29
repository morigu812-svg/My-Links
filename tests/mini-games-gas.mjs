import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs';
import {divisions,captureScore,pendingRecords} from '../virtual/arcade/gas-ranking.mjs';

const code=fs.readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const id='abcabcab-cdef-4567-abcd-abcdefabcdef';
function gas(){
 const records=new Map();
 const context=vm.createContext({
  ContentService:{MimeType:{JSON:'json',JAVASCRIPT:'js'},createTextOutput:body=>({setMimeType:()=>JSON.parse(body)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 });
 vm.runInContext(code,context);
 context.resourceLock_=context.LockService.getScriptLock;
 context.setupMiniGamesRanking_=()=>{};
 context.rankingStore_=board=>{
  if(!records.has(board))records.set(board,{rows:[]});
  return {data:JSON.parse(JSON.stringify(records.get(board))),
    file:{setContent:body=>records.set(board,JSON.parse(body))}};
 };
 return context;
}
test('all 17 public divisions match the sheetless GAS and confirm retried scores once',()=>{
 const api=gas();
 assert.deepEqual(divisions.map(d=>d.key).sort(),Array.from(vm.runInContext('Object.keys(RANKING_BOARDS)',api)).sort());
 const send=(board,score)=>api.doPost({postData:{type:'text/plain',contents:JSON.stringify({action:'submit',id,board,name:'プレイヤー',score})}});
 for(const {key} of divisions){
  assert.equal(send(key,8).saved,true);
  assert.equal(send(key,8).duplicate,true);
  assert.equal(send(key,7).error,'ID_CONFLICT');
  assert.equal(api.doGet({parameter:{mode:'miniRanking',action:'list',board:key}}).entries.length,1);
  assert.equal(api.doGet({parameter:{mode:'miniRanking',action:'receipt',board:key,id}}).entry.score,8);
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

test('personal rank is computed across all players, including below the first 50',()=>{
 const api=gas();
 const send=(record)=>api.doPost({postData:{type:'text/plain',contents:JSON.stringify({action:'submit',board:'2048',...record})}});
 const own='abcabcab-cdef-4567-abcd-abcdefabcdef';
 for(let i=0;i<60;i++){
  assert.equal(send({id:crypto.randomUUID(),playerId:crypto.randomUUID(),name:'同じ名前',score:1000-i}).saved,true);
 }
 assert.equal(send({id:crypto.randomUUID(),playerId:own,name:'同じ名前',score:10}).saved,true);
 assert.equal(send({id:crypto.randomUUID(),playerId:own,name:'改名',score:20}).saved,true);
 const result=api.doGet({parameter:{mode:'miniRanking',action:'list',board:'2048',playerId:own}});
 assert.equal(result.entries.length,50);
 assert.equal(result.self.rank,61);
 assert.equal(result.self.score,20);
 assert.equal(result.self.name,'改名');
 assert.equal('playerId' in result.entries[0],false);
});
test('losses can be recorded without raising the best defeated CPU level',()=>{
 const api=gas(),playerId=crypto.randomUUID();
 const send=score=>api.doPost({postData:{type:'text/plain',contents:JSON.stringify({action:'submit',id:crypto.randomUUID(),playerId,board:'chess',name:'player',score})}});
 assert.equal(send(5).saved,true);assert.equal(send(0).saved,true);
 const result=api.doGet({parameter:{mode:'miniRanking',action:'list',board:'chess',playerId}});
 assert.equal(result.self.score,5);assert.equal(result.entries.length,1);
});

test('one player appears once with their highest score even after renaming',()=>{
 const api=gas(),playerId=crypto.randomUUID();
 for(const [score,name] of [[100,'旧名'],[400,'新名'],[200,'新名']]){
  api.doPost({postData:{type:'text/plain',contents:JSON.stringify({action:'submit',id:crypto.randomUUID(),playerId,board:'2048',name,score})}});
 }
 const result=api.doGet({parameter:{mode:'miniRanking',action:'list',board:'2048',playerId}});
 assert.equal(result.entries.length,1);
 assert.equal(result.entries[0].score,400);
 assert.equal(result.self.rank,1);
});
test('a uniquely identifiable legacy name is merged with that player highest record',()=>{
 const api=gas(),playerId=crypto.randomUUID();
 for(const record of [{name:'同じ人',score:500},{name:'同じ人',score:300,playerId}]){
  api.doPost({postData:{type:'text/plain',contents:JSON.stringify({action:'submit',id:crypto.randomUUID(),board:'2048',...record})}});
 }
 const result=api.doGet({parameter:{mode:'miniRanking',action:'list',board:'2048',playerId}});
 assert.equal(result.entries.length,1);
 assert.equal(result.self.score,500);
});
