const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','Code.gs'),'utf8');
const start=src.indexOf('function visitorProfileDetails_('),end=src.indexOf('function storeSession_(',start);
assert.ok(start>=0&&end>start);
const id='browser-123456',other='browser-654321',stamp=new Date('2026-12-14T03:00:00Z');
const data={
 VisitorLoginLogs:[[stamp,id],[stamp,other]],
 ClickLogs:[['1','link','Example','https://example.com',stamp,id,120,stamp],['2','link','Example','https://example.com',stamp,id,'',''],['3','other','Other','https://other.example',stamp,other,999,stamp]],
 LinkReports:[['1',stamp,'https://example.com',id,'']],
 'BAN異議申し立て':[[stamp,id,'Appeal']],
 FilterAccessReports:[[id,'link','filter','school','allowed',stamp,'Example','','1']],
 VisitorTermsConsents:[[id,1,stamp]],
 NoticeReads:[['notice',id,stamp]],
 RightSidebarUsage:[['digest','2026-12-14','VISITOR',123000,id],['digest2','2026-12-14','VISITOR',999999,''],['digest3','2026-12-14','ADMIN',999999,id]]
};
const ss={getSheetByName:name=>{const a=data[name];return a?{getLastRow:()=>a.length+1,getLastColumn:()=>a[0].length,getRange:(start,col,n,width)=>({getValues:()=>a.slice(start-2,start-2+n).map(r=>r.slice(col-1,col-1+width))})}:null;}};
const context={visitorGroup_:id=>[id],visitorAccessSpreadsheet_:()=>ss,CLICK_LOG_SHEET_NAME:'ClickLogs',VISITOR_TERMS_VERSION_:'1.0',visitorDowntimeConfig_:()=>({enabled:true,start:'22:00',end:'07:00'}),downtimeWindow_:()=>({active:false}),visitorWarning_:()=>({message:'warning',issuedAt:stamp.toISOString(),id:'private-id'}),visitorChatProfilesByBrowser_:()=>new Map([[id,{nickname:'name'}]])};
const run=new Function('c','with(c){'+src.slice(start,end)+';return visitorProfileDetails_;}')(context);
const r=run(id,{});
assert.equal(r.histories.logins.total,1);assert.equal(r.histories.clicks.total,2);assert.equal(r.clickActivity.totalSeconds,120);assert.equal(r.clickActivity.measured,1);assert.equal(r.sidebar.totalMs,123000);assert.equal(r.terms.accepted,true);assert.equal(r.uncheckedReports,1);assert.equal(r.filterActivity.allowed,1);assert.equal(r.warning.id,undefined);assert.ok(!JSON.stringify(r).includes(other));assert.ok(!JSON.stringify(r).includes('digest'));
data.VisitorLoginLogs=Array.from({length:65},()=>[stamp,id]);
const page=run(id,{profileHistory:'logins',offset:50});
assert.equal(page.histories.logins.items.length,15);assert.equal(page.histories.logins.nextOffset,null);assert.deepEqual(Object.keys(page.histories),['logins']);
assert.throws(()=>run('invalid',{}));assert.throws(()=>run(id,{profileHistory:'unknown'}));
assert.ok(src.includes("requireAdmin_(adminToken,null,'directory');\n  return deskProfile_(visitorDirectoryData_(options),adminToken);\n}\nfunction visitorDirectoryData_(options) {\n  if(options && Object.prototype.hasOwnProperty.call(options,'profileBrowserId'))"));
console.log('PASS: scoped visitor profile details, bounded history, unknown time, legacy consent, and anonymous data exclusion');
