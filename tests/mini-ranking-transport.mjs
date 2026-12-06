import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {games} from '../virtual/arcade/catalog.mjs';

const source=fs.readFileSync('virtual/arcade/gas-ranking.mjs','utf8')
 .replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
function fixture({postFails=false,receiptFailures=0,removed=false}={}){
 const record={id:'abcabcab-cdef-4567-abcd-abcdefabcdef',board:'2048',score:2048,playerId:'defdefde-cdef-4567-abcd-abcdefabcdef'};
 const key='lb-gas-ranking-record.v1:'+record.id;
 const memory=new Map(removed?[]:[[key,JSON.stringify(record)]]);
 const calls=[],timeouts=[];
 const context={
  games,AbortController,
  localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
  setTimeout:(fn,ms)=>{timeouts.push(ms);if(ms<5000)queueMicrotask(fn);return timeouts.length;},clearTimeout(){},
  fetch:async(url,options)=>{calls.push(JSON.parse(options.body));if(postFails)throw Error('Load failed');return {};},
  read:async params=>{
   if(receiptFailures-->0)throw Error('temporary read failure');
   return {id:params.id,found:true,entry:{name:'Player',score:record.score}};
  }
 };
 const api=new Function('context','with(context){'+source+';readGas=params=>context.read(params);return {submitScore};}')(context);
 return {api,record,key,memory,calls,timeouts};
}
test('a successful receipt confirms a submission even if the POST redirect fails',async()=>{
 const s=fixture({postFails:true});
 await s.api.submitScore(s.record,'Player');
 assert.equal(s.calls.length,1);
 assert.equal(s.memory.has(s.key),false);
 assert.ok(s.timeouts.includes(30000),'allow enough time for cold Apps Script responses');
});
test('a temporary receipt read failure is retried without resubmitting the score',async()=>{
 const s=fixture({receiptFailures:1});
 await s.api.submitScore(s.record,'Player');
 assert.equal(s.calls.length,1);
 assert.equal(s.memory.has(s.key),false);
});
test('a record confirmed by another tab is acknowledged without submitting again',async()=>{
 const s=fixture({removed:true});
 await s.api.submitScore(s.record,'Player');
 assert.equal(s.calls.length,0);
});
test('unconfirmed scores stay on the device for automatic retry',async()=>{
 const s=fixture({postFails:true,receiptFailures:5});
 await assert.rejects(s.api.submitScore(s.record,'Player'),/temporary read failure/);
 assert.equal(s.memory.has(s.key),true);
});
