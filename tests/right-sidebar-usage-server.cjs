const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'../Code.gs'),'utf8');
const begin=src.indexOf("const RIGHT_SIDEBAR_USAGE_SHEET_"),end=src.indexOf('/** Aggregates only anonymous totals.',begin);
assert.ok(begin>=0&&end>begin);
const rows=[],cache=new Map();let locked=false,revoked=false;
const cell=(r,c)=>({setValue(v){rows[r-1][c-1]=v},getValue(){return rows[r-1][c-1]}});
const sheet={getLastRow:()=>rows.length,getRange(r,c,n,w){
 if(n===undefined)return cell(r,c);
 return {setValues(v){v.forEach((row,i)=>{rows[r-1+i]??=[];row.forEach((x,j)=>rows[r-1+i][c-1+j]=x)})},createTextFinder:key=>({matchEntireCell(){return this},matchCase(){return this},findNext(){const index=rows.findIndex((row,i)=>i>=r-1&&row[c-1]===key);return index<0?null:{getRow:()=>index+1}}})};
}};
const ss={getSheetByName:()=>rows.length?sheet:null,insertSheet:()=>sheet};
const fixed=Date.parse('2026-12-12T12:00:00+09:00');
class MockDate extends Date{static now(){return fixed}}
const utilities={DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_a,value)=>Array.from(value,c=>c.charCodeAt(0))};
const api=new Function('Date','Utilities','LockService','SpreadsheetApp','PropertiesService','SPREADSHEET_PROPERTY','CacheService','isSessionValid_',src.slice(begin,end)+'\nreturn {recordRightSidebarUsage};')(MockDate,utilities,{getScriptLock:()=>({waitLock(){assert.equal(locked,false);locked=true},releaseLock(){locked=false}})},{openById:()=>ss},{getScriptProperties:()=>({getProperty:()=> 'sheet'})},'id',{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},(role,t)=>!revoked&&((role==='ADMIN'&&t==='admin')||(role==='VISITOR'&&t==='visitor')));
const r={id:'00000000-0000-0000-0000-000000000001',date:'2026-12-12',ms:12000};
assert.throws(()=>api.recordRightSidebarUsage([r],'bad'),/認証/);
assert.throws(()=>api.recordRightSidebarUsage([{...r,ms:86400001}],'visitor'),/形式/);
assert.throws(()=>api.recordRightSidebarUsage([{...r,date:'2026-12-13'}],'visitor'),/形式/);
assert.equal(rows.length,0);
assert.equal(api.recordRightSidebarUsage([r],'visitor').ok,true);
api.recordRightSidebarUsage([r],'visitor');api.recordRightSidebarUsage([{...r,ms:20000}],'visitor');api.recordRightSidebarUsage([r],'visitor');
assert.equal(rows.length,2);assert.equal(rows[1][3],20000);assert.equal(rows[1][2],'VISITOR');
api.recordRightSidebarUsage([r],'admin');assert.equal(rows.length,3);assert.equal(rows[2][2],'ADMIN');assert.equal(rows[2][3],12000);assert.equal(rows[1].length,4);
revoked=true;assert.throws(()=>api.recordRightSidebarUsage([r],'admin'),/認証/);assert.equal(locked,false);
assert.match(src,/rows\(RIGHT_SIDEBAR_USAGE_SHEET_,4/);
console.log('PASS: authenticated, role-separated, validated and idempotent cumulative usage writes');
