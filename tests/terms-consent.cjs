const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../index-page.js'),'utf8');
const serverSource=fs.readFileSync(path.join(__dirname,'../Code.gs'),'utf8');
const start=source.indexOf("const VISITOR_TERMS_VERSION='1.0';");
const end=source.indexOf('\nasync function finishVisitorLogin(',start);
assert.ok(start>=0&&end>start,'find the production terms handler');

function element(){return {
 hidden:false,disabled:false,open:false,scrollTop:0,textContent:'',listeners:{},
 addEventListener(type,listener){(this.listeners[type]??=[]).push(listener)},
 async click(){for(const listener of this.listeners.click||[])await listener({preventDefault(){}})},
 focus(){},showModal(){this.open=true},close(){this.open=false;for(const listener of this.listeners.close||[])listener({})},
};}
function setup(rpc){
 const elements=Object.fromEntries(['lbVisitorTerms','lbVisitorTermsTitle','lbtsIntro','lbtsInstruction','lbtsAccept','lbtsDecline','lbtsReadClose','lbtsStatus','lbtsScroll','lbTermsReadLogin','lbTermsReadSidebar'].map(id=>[id,element()]));
 const context=vm.createContext({$:id=>elements[id],visitorToken:'visitor-token',call:rpc});
 vm.runInContext(source.slice(start,end)+'\nglobalThis.testTerms={ensureVisitorTerms,gate:()=>visitorTermsGate,accepted:()=>visitorTermsAccepted};',context);
 return {ui:elements,...context.testTerms};
}

(async()=>{
 const requests=[];
 let settle;
 const env=setup((method,version,token)=>{requests.push({method,version,token});return new Promise((resolve,reject)=>{settle={resolve,reject}})});
 const {ui,ensureVisitorTerms}=env;
 const pending=ensureVisitorTerms({version:'1.0',required:true,accepted:false},'visitor-token');
 assert.equal(ui.lbVisitorTerms.open,true,'required consent opens the dialog');
 assert.equal(ui.lbtsAccept.disabled,false);
 const first=ui.lbtsAccept.click();
 assert.equal(ui.lbtsAccept.disabled,true,'duplicate submits are blocked while saving');
 assert.equal(ui.lbtsStatus.textContent,'同意を保存中…');
 assert.deepEqual(requests,[{method:'acceptVisitorTerms',version:'1.0',token:'visitor-token'}]);
 settle.reject(new Error('保存に失敗しました'));await first;
 assert.equal(ui.lbtsStatus.textContent,'保存に失敗しました');
 assert.equal(ui.lbtsAccept.disabled,false,'failed save is retryable');
 assert.equal(ui.lbVisitorTerms.open,true,'failed save does not dismiss terms');
 assert.ok(env.gate(),'failed save does not grant access');
 const retry=ui.lbtsAccept.click();
 settle.resolve({version:'1.0',accepted:true,required:false});await retry;
 assert.equal(await pending,true,'saved consent unblocks login');
 assert.equal(ui.lbVisitorTerms.open,false);
 assert.equal(env.accepted(),true);
 assert.equal(requests.length,2);

 const declined=setup(()=>{throw new Error('decline must not call GAS')});
 const awaitingDecline=declined.ensureVisitorTerms({version:'1.0',required:true,accepted:false},'visitor-token');
 await declined.ui.lbtsDecline.click();
 assert.equal(await awaitingDecline,false);
 assert.equal(declined.accepted(),false);
 await assert.rejects(()=>declined.ensureVisitorTerms({version:'2.0',required:true},'visitor-token'),/再読み込み/);
 assert.equal(await declined.ensureVisitorTerms({version:'1.0',required:false,accepted:true},'visitor-token'),true);
 const serverStart=serverSource.indexOf("const VISITOR_TERMS_VERSION_='1.0';");
 const serverEnd=serverSource.indexOf('\n/**\n * A random 256-bit',serverStart);
 assert.ok(serverStart>=0&&serverEnd>serverStart,'find the production GAS consent handler');
 const browserId='browser_12345678',cache=new Map(),sheets=new Map();
 const makeSheet=rows=>({rows,
  getLastRow(){return this.rows.length},getMaxRows(){return 100},insertRowsAfter(){},appendRow(row){this.rows.push(row)},
  getRange(row,col,count=1,width=1){return {
   getValues:()=>this.rows.slice(row-1,row-1+count).map(item=>item.slice(col-1,col-1+width)),
   setNumberFormat(){return this},setValues:values=>values.forEach((item,index)=>{rows[row-1+index]??=[];item.forEach((value,offset)=>rows[row-1+index][col-1+offset]=value)}),
   createTextFinder:term=>({matchEntireCell(){return this},matchCase(){return this},findAll:()=>rows.slice(row-1,row-1+count).flatMap((item,index)=>item[col-1]===term?[{getRow:()=>row+index}]:[])}),
  }}});
 sheets.set('VisitorLoginLogs',makeSheet([['日時','ブラウザID'],[new Date(Date.now()-7*86400000),browserId]]));
 const spreadsheet={getSheetByName:name=>sheets.get(name)||null,insertSheet:name=>{const sheet=makeSheet([]);sheets.set(name,sheet);return sheet}};
 const cacheApi={get:key=>cache.get(key),put:(key,value)=>cache.set(key,value)};
 const server=vm.createContext({CacheService:{getScriptCache:()=>cacheApi},visitorAccessSpreadsheet_:()=>spreadsheet,
  visitorProfileBrowser_:(browser,token)=>{if(token!=='visitor-token'||browser&&browser!==browserId)throw Error('invalid session');return browserId},
  SpreadsheetApp:{openById:()=>spreadsheet,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'fixture-sheet'})},
  SPREADSHEET_PROPERTY:'DAILY_CORE_SPREADSHEET_ID',LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Date});
 vm.runInContext(serverSource.slice(serverStart,serverEnd)+'\nglobalThis.termsApi={status:visitorTermsStatusForBrowser_,accept:acceptVisitorTerms};',server);
 assert.equal(server.termsApi.status(browserId).required,true);
 const saved=server.termsApi.accept('1.0','visitor-token');
 assert.equal(saved.accepted,true);
 assert.equal(server.termsApi.status(browserId,true).required,false,'fresh read finds the persisted consent');
 assert.equal(sheets.get('VisitorTermsConsents').rows.length,2,'one header and one consent row');
 server.termsApi.accept('1.0','visitor-token');
 assert.equal(sheets.get('VisitorTermsConsents').rows.length,2,'retry does not duplicate consent');
 assert.throws(()=>server.termsApi.accept('2.0','visitor-token'),/最新の利用規約/);
 assert.throws(()=>server.termsApi.accept('1.0','wrong-token'),/invalid session/);
 console.log('PASS visitor terms: visible gate, save retry, decline, GAS persistence and session checks');
})().catch(error=>{console.error(error);process.exitCode=1});
