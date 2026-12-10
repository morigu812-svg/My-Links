import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('./gas/web/'+name,import.meta.url),'utf8');
const index=read('Index.html'),diagnostics=read('Diagnostics.html'),loader=read('Code.gs');
const marker='<!-- LINK BASE Cloud test UI -->';

test('GAS does not embed or redirect to the existing main deployment',()=>{
  assert.ok(index.includes(marker));
  assert.doesNotMatch(index,/<iframe|onrender\.com|srcdoc=|location\.(?:href|replace|assign)/i);
  assert.match(index,/GASとOracle API/);
});

function runLoader(event,{status=200,invalid=false}={}){
  const requests=[];
  const context={
    UrlFetchApp:{fetch(url,options){
      requests.push({url,options});
      return {getResponseCode:()=>status,getContentText:()=>invalid?'invalid html':url.endsWith('/Diagnostics.html')?diagnostics:index};
    }},
    HtmlService:{createHtmlOutput(html){
      return {html,setTitle(title){this.title=title;return this;},addMetaTag(key,value){this[key]=value;return this;}};
    }},
    console:{error(){}},
    event,
  };
  const result=runInNewContext(loader+'\n;doGet(event);',context);
  return {requests,result};
}
test('GAS loader serves only the intended GitHub HTML files',()=>{
  for(const [event,page] of [[undefined,'Index.html'],[{parameter:{view:'diagnostics'}},'Diagnostics.html'],[{parameter:{view:'../Code.gs'}},'Index.html']]){
    const {requests,result}=runLoader(event);
    assert.equal(requests.length,1);
    assert.equal(requests[0].url,'https://raw.githubusercontent.com/morigu812-svg/My-Links/'+encodeURIComponent('オラクル')+'/oracle/gas/web/'+page);
    assert.equal(requests[0].options.followRedirects,false);
    assert.ok(result.html.includes(marker));
    assert.equal(result.viewport,'width=device-width, initial-scale=1');
  }
});
test('GAS loader displays an error rather than serving failed or malformed responses',()=>{
  for(const options of [{status:503},{status:302},{invalid:true}]){
    const {result}=runLoader(undefined,options);
    assert.match(result.html,/画面の取得に失敗/);
    assert.ok(!result.html.includes(marker));
  }
});
