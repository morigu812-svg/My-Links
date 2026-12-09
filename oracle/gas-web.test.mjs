import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('./gas/web/'+name,import.meta.url),'utf8');
const index=read('Index.html'),diagnostics=read('Diagnostics.html'),loader=read('Code.gs');
const marker='<!-- LINK BASE Cloud test UI -->';

test('GAS preview retains the three isolated luxury-mode screens',()=>{
  const prefix='const docs=',suffix=";const frame=document.getElementById('preview')";
  const start=index.indexOf(prefix),end=index.indexOf(suffix,start);
  assert.ok(start>=0&&end>start);
  const docs=JSON.parse(index.slice(start+prefix.length,end));
  assert.deepEqual(Object.keys(docs).sort(),['admin','login','visitor']);
  for(const [name,html] of Object.entries(docs)){
    assert.match(html,/data-lb-display="luxury"/);
    assert.match(html,/data-lb-wallpaper="ocean"/);
    assert.match(html,/body class="lb-glass-active"/);
    assert.match(html,/data:image\/svg\+xml,/);
    assert.match(html,/connect-src 'none'/);
    assert.match(html,/form-action 'none'/);
    assert.doesNotMatch(html,/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/);
    assert.doesNotMatch(html,/<(?:a|form)\b[^>]*(?:href|action)\s*=/i);
    for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(script,{filename:name+'.js'});
  }
  assert.match(index,/sandbox="allow-scripts"/);
  assert.ok(index.includes(marker));
  for(const [,script] of index.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(script);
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
