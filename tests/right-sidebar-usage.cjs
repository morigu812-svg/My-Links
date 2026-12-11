const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../right-sidebar-usage.js'),'utf8');
async function run(){
 const events={},docEvents={},intervals=new Map(),timeouts=new Map(),calls=[];
 let wall=Date.parse('2026-12-11T23:59:50+09:00'),mono=0,id=0,token='visitor',seq=0,fail=false;
 const doc={hidden:false,addEventListener:(n,f)=>docEvents[n]=f};
 const win={addEventListener:(n,f)=>events[n]=f,setInterval:f=>{intervals.set(++id,f);return id},clearInterval:n=>intervals.delete(n),setTimeout:f=>{timeouts.set(++id,f);return id},clearTimeout:n=>timeouts.delete(n)};
 new Function('window',src)(win);
 const tracker=win.createRightSidebarUsage({getToken:()=>token,send:async(records,auth)=>{calls.push({records,auth});return {ok:!fail}},now:()=>wall,clock:()=>mono,uuid:()=>('00000000-0000-0000-0000-'+String(++seq).padStart(12,'0')),doc,win});
 const advance=ms=>{wall+=ms;mono+=ms;};
 tracker.setOpen(true);assert.equal(intervals.size,1);advance(20000);
 doc.hidden=true;docEvents.visibilitychange();await tracker.flush();
 assert.equal(intervals.size,0);assert.equal(calls.length,1);assert.ok(calls[0].records.every(r=>r.perVisitor===true));assert.deepEqual(calls[0].records.map(r=>[r.date,r.ms]),[['2026-12-11',10000],['2026-12-12',10000]]);
 advance(30000);doc.hidden=false;docEvents.visibilitychange();advance(5000);tracker.setOpen(false);await tracker.flush();
 assert.equal(calls[calls.length-1].records[0].ms,15000);
 assert.equal(calls[calls.length-1].records[0].id,calls[0].records[1].id);
 const n=calls.length;advance(30000);await tracker.flush();assert.equal(calls.length,n);
 fail=true;tracker.setOpen(true);advance(6000);tracker.setOpen(false);await tracker.flush();
 const failed=calls[calls.length-1].records[0];assert.equal(failed.ms,21000);assert.equal(timeouts.size,1);
 fail=false;await tracker.flush();assert.deepEqual(calls[calls.length-1].records[0],failed);
 token='admin';tracker.setOpen(true);advance(3000);tracker.setOpen(false);await tracker.flush();assert.equal(calls[calls.length-1].auth,'admin');assert.equal(calls[calls.length-1].records[0].ms,3000);assert.ok(calls[calls.length-1].records[0].id!==failed.id);
 tracker.setOpen(true);advance(300000);events.pagehide();await tracker.flush();assert.equal(calls[calls.length-1].records[0].ms,123000);assert.equal(intervals.size,0);
 console.log('PASS: visible-time accounting, midnight split, pause, cumulative retry, token isolation and suspension cap');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
