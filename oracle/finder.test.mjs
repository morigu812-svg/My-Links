import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./gas/FinderClient.html', import.meta.url),'utf8');
const code = source.match(/<script>([\s\S]*?)<\/script>/)[1];
const load = () => runInNewContext(code+'\nFinderCore;', {
  URL, AbortController, setTimeout, clearTimeout, fetch, Date,
});
const plain = value => JSON.parse(JSON.stringify(value));
const token = 'a'.repeat(64);
const fixture = {ok:true,service:'linkbase',demo:true,items:[
  {id:'1',title:'ＡＢＣ資料',category:'学習'},
  {id:'2',title:'お知らせ',category:'連絡'}
]};
test('Finder categories, normalization, search and favorites',()=>{
  const core=load();
  const items=core.normalizeItems(fixture);
  assert.equal(core.categories(items).length,2);
  assert.deepEqual(plain(core.filterItems(items,{query:'abc'})),[fixture.items[0]]);
  assert.deepEqual(plain(core.filterItems(items,{category:'連絡'})),[fixture.items[1]]);
  assert.deepEqual(plain(core.filterItems(items,{favoritesOnly:true,favorites:new Set(['2'])})),[fixture.items[1]]);
  assert.throws(()=>core.normalizeItems({...fixture,items:[fixture.items[0],fixture.items[0]]}));
  assert.throws(()=>core.normalizeItems({...fixture,demo:false}));
});
test('Finder authenticates, calls only fixed endpoints, expires sessions',async()=>{
  const core=load(), calls=[];
  let now=1000;
  const client=core.createClient('https://example.com',{
    now:()=>now,
    fetchImpl:async (url,init)=>{
      calls.push({url,method:init.method,headers:init.headers,body:init.body});
      assert.equal(init.redirect,'error');
      assert.equal(init.credentials,'omit');
      if(url.endsWith('/auth/login')) return Response.json({ok:true,service:'linkbase',demo:true,role:'visitor',token,expiresAt:2000});
      if(url.endsWith('/items')) return Response.json(fixture);
      throw Error('Unexpected URL');
    }
  });
  await assert.rejects(client.load());
  assert.equal(calls.length,0);
  assert.equal((await client.login('visitor','test-only')).role,'visitor');
  assert.equal((await client.load()).items.length,2);
  assert.deepEqual(calls.map(c=>c.url),['https://example.com/api/v1/linkbase/demo/auth/login','https://example.com/api/v1/linkbase/demo/items']);
  assert.equal(calls[1].headers.Authorization,'Bearer '+token);
  now=2000;
  assert.equal(client.session(),null);
  await assert.rejects(client.load());
  assert.equal(calls.length,2);
});
test('Admin data and logout, invalid origins, revoked sessions',async()=>{
  const core=load();let revoked=false, calls=[];
  const client=core.createClient('https://example.com',{
    now:()=>1000,
    fetchImpl:async (url,init)=>{
      calls.push(url);
      if(url.endsWith('/auth/login')) return Response.json({ok:true,service:'linkbase',demo:true,role:'admin',token,expiresAt:2000});
      if(url.endsWith('/auth/logout')) return Response.json({ok:true,service:'linkbase',demo:true});
      if(revoked)return Response.json({ok:false},{status:401});
      if(url.endsWith('/admin/summary'))return Response.json({ok:true,service:'linkbase',demo:true,sampleCount:2});
      return Response.json(fixture);
    }
  });
  await client.login('admin','test-only');
  assert.equal((await client.load()).sampleCount,2);
  await client.logout();
  assert.equal(client.session(),null);
  assert.ok(calls.some(u=>u.endsWith('/auth/logout')));
  await client.login('admin','test-only');revoked=true;
  await assert.rejects(client.load());
  assert.equal(client.session(),null);
  let outbound=false;
  const bad=core.createClient('http://example.com',{fetchImpl:async()=>{outbound=true;}});
  await assert.rejects(bad.login('visitor','test-only'));
  assert.equal(outbound,false);
});
test('GAS dispatcher selects only named templates',()=>{
  const source=readFileSync(new URL('./gas/Code.gs',import.meta.url),'utf8');
  const context={PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'https://example.com'})},
    HtmlService:{createTemplateFromFile:name=>({evaluate(){return {setTitle(){return this},addMetaTag(){return name}}}})}};
  const get=runInNewContext(source+'\ndoGet;',context);
  assert.equal(get(), 'Finder');
  assert.equal(get({parameter:{view:'diagnostics'}}),'Index');
  assert.equal(get({parameter:{view:'../other'}}),'Finder');
});

test('Finder admin mutation contract, conflicts and role checks',async()=>{
  const core=load();let role='admin',writes=0,conflict=false,revoked=false;
  const client=core.createClient('https://example.com',{
    now:()=>1000,
    fetchImpl:async (url,init)=>{
      if(url.endsWith('/auth/login'))return Response.json({ok:true,service:'linkbase',demo:true,role,token,expiresAt:2000});
      if(url.endsWith('/auth/logout'))return Response.json({ok:true,service:'linkbase',demo:true});
      if(url.endsWith('/admin/items')){
        writes++;
        assert.equal(init.method,'POST');
        assert.equal(init.headers.Authorization,'Bearer '+token);
        assert.equal(init.headers['Content-Type'],'application/json');
        assert.deepEqual(JSON.parse(init.body),{operation:'create',revision:0,title:'資料',category:'学習'});
        if(revoked)return Response.json({ok:false},{status:401});
        if(conflict)return Response.json({ok:false},{status:409});
        return Response.json({...fixture,revision:1,canEdit:true,items:[...fixture.items,{id:'3',title:'資料',category:'学習'}]});
      }
      if(url.endsWith('/admin/summary'))return Response.json({ok:true,service:'linkbase',demo:true,sampleCount:2});
      return Response.json({...fixture,canEdit:true,revision:0});
    },
  });
  const input={revision:0,title:'資料',category:'学習'};
  await client.login('admin','test-only');
  const initial=await client.load();
  assert.equal(initial.canEdit,true);
  assert.equal(initial.revision,0);
  const result=await client.mutate('create',input);
  assert.equal(result.revision,1);
  assert.equal(result.sampleCount,3);
  conflict=true;
  await assert.rejects(client.mutate('create',input),error=>error.status===409);
  assert.equal(writes,2);
  assert.equal(client.session().role,'admin');
  revoked=true;
  await assert.rejects(client.mutate('create',input),error=>error.status===401);
  assert.equal(client.session(),null);
  role='visitor';await client.login('visitor','test-only');
  assert.equal((await client.load()).canEdit,false);
  await assert.rejects(client.mutate('create',input),error=>error.status===403);
  assert.equal(writes,3);
});

test('Finder communication capability, API contract and response validation',async()=>{
  const core=load();let calls=[],role='visitor',enabled=true,invalid=false,revoked=false;
  const entry={id:'b'.repeat(32),text:'test',createdAt:'2026-01-01T00:00:00.000Z',role:'visitor'};
  const client=core.createClient('https://example.com',{
    now:()=>1000,
    fetchImpl:async(url,init)=>{
      calls.push({url,method:init.method,body:init.body,headers:init.headers});
      if(url.endsWith('/auth/login'))return Response.json({ok:true,service:'linkbase',demo:true,role,token,expiresAt:2000,communicationsEnabled:enabled});
      if(url.endsWith('/auth/logout'))return Response.json({ok:true,service:'linkbase',demo:true});
      if(revoked)return Response.json({ok:false},{status:401});
      if(url.endsWith('/chat'))return Response.json({ok:true,service:'linkbase',demo:true,messages:invalid?[{...entry,role:'super'}]:[entry]});
      if(url.endsWith('/notices'))return Response.json({ok:true,service:'linkbase',demo:true,notices:[{id:entry.id,title:'Notice',text:entry.text,createdAt:entry.createdAt}]});
      throw Error('Unexpected URL');
    }
  });
  await client.login('visitor','test-only');
  assert.equal(client.session().communicationsEnabled,true);
  assert.deepEqual(plain(await client.communicate('chat')),[entry]);
  assert.equal(calls.at(-1).method,'GET');
  assert.equal(calls.at(-1).headers.Authorization,'Bearer '+token);
  await client.communicate('chat',{operation:'post',text:'test'});
  assert.equal(calls.at(-1).method,'POST');
  assert.deepEqual(JSON.parse(calls.at(-1).body),{operation:'post',text:'test'});
  const before=calls.length;
  await assert.rejects(client.communicate('notices',{operation:'post',title:'a',text:'b'}),e=>e.status===403);
  await assert.rejects(client.communicate('chat',{operation:'delete',id:entry.id}),e=>e.status===403);
  assert.equal(calls.length,before);
  invalid=true;
  await assert.rejects(client.communicate('chat'));
  invalid=false;
  await client.logout();
  role='admin';
  await client.login('admin','test-only');
  assert.equal((await client.communicate('notices',{operation:'post',title:'Notice',text:'test'}))[0].title,'Notice');
  revoked=true;
  await assert.rejects(client.communicate('chat'),e=>e.status===401);
  assert.equal(client.session(),null);
  revoked=false;enabled=false;
  await client.login('admin','test-only');
  const count=calls.length;
  await assert.rejects(client.communicate('chat'),e=>e.status===403);
  assert.equal(calls.length,count);
});
test('Finder main inline script parses and communication controls are present',()=>{
  const html=readFileSync(new URL('./gas/Finder.html',import.meta.url),'utf8');
  const main=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  // Syntax check only, not a browser execution test.
  new Function(main);
  for(const id of ['commsView','commsNav','noticesNav','chatNav','commsList','commsForm','confirmCommsDelete']){
    assert.equal(html.split('id="'+id+'"').length,2);
  }
});

test('Finder direct chat response scope and fixed route',async()=>{
  const core=load(),a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32);
  const message={id:'d'.repeat(32),from:a,to:b,role:'visitor',createdAt:'2026-01-01T00:00:00.000Z',text:'fixture'};
  let invalid=false,last;
  const client=core.createClient('https://example.com',{now:()=>1000,fetchImpl:async(url,init)=>{
    last={url,init};
    if(url.endsWith('/auth/login'))return Response.json({ok:true,service:'linkbase',demo:true,role:'visitor',token,expiresAt:2000,communicationsEnabled:true});
    return Response.json({ok:true,service:'linkbase',demo:true,self:a,peers:[{id:b,role:'visitor'}],messages:[invalid?{...message,from:c}:message]});
  }});
  await client.login('visitor','test-only');
  const data=await client.communicate('direct');
  assert.equal(data.self,a);assert.equal(data.peers[0].id,b);
  assert.deepEqual(plain(data.messages),[message]);
  await client.communicate('direct',{operation:'post',peer:b,text:'fixture',replyTo:message.id});
  assert.equal(last.url,'https://example.com/api/v1/linkbase/demo/direct');
  assert.equal(last.init.method,'POST');
  assert.equal(JSON.parse(last.init.body).peer,b);
  invalid=true;await assert.rejects(client.communicate('direct'));
});

test('survey client validates responses, fixed routes and role boundaries',async()=>{
  const core=load(),id='a'.repeat(32);
  let role='visitor', enabled=true, invalid=false,calls=[];
  const fixture={id,title:'Sample',status:'open',createdAt:'2026-01-01T00:00:00.000Z',answered:false,questions:[{type:'single',title:'Pick',required:true,options:['a','b']}]};
  const client=core.createClient('https://example.com',{now:()=>1000,fetchImpl:async(url,init)=>{
    calls.push({url,init});
    if(url.endsWith('/auth/login'))return Response.json({ok:true,service:'linkbase',demo:true,role,token,expiresAt:2000,surveysEnabled:enabled});
    if(url.endsWith('/auth/logout'))return Response.json({ok:true,service:'linkbase',demo:true});
    const item={...fixture,...(role==='admin'||invalid?{responseCount:1,results:[{answered:1,counts:[1,0]}]}:{})};
    return Response.json({ok:true,service:'linkbase',demo:true,surveys:[item]});
  }});
  await client.login('visitor','test-only');
  assert.equal(client.session().surveysEnabled,true);
  assert.equal((await client.survey())[0].title,'Sample');
  const count=calls.length;
  await assert.rejects(client.survey({operation:'publish',id}),e=>e.status===403);
  assert.equal(calls.length,count);
  await client.survey({operation:'answer',id,answers:[0]});
  assert.equal(calls.at(-1).url,'https://example.com/api/v1/linkbase/demo/surveys');
  assert.equal(calls.at(-1).init.method,'POST');
  assert.deepEqual(JSON.parse(calls.at(-1).init.body),{operation:'answer',id,answers:[0]});
  invalid=true;await assert.rejects(client.survey());invalid=false;
  await client.logout();role='admin';await client.login('admin','test-only');
  assert.deepEqual(plain((await client.survey())[0].results),[{answered:1,counts:[1,0]}]);
  await assert.rejects(client.survey({operation:'answer',id,answers:[0]}),e=>e.status===403);
  await client.survey({operation:'close',id});
  await client.logout();enabled=false;await client.login('admin','test-only');
  const n=calls.length;
  await assert.rejects(client.survey(),e=>e.status===403);
  assert.equal(calls.length,n);
});
test('Finder survey controls and main script syntax',()=>{
  const html=readFileSync(new URL('./gas/Finder.html',import.meta.url),'utf8');
  new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  for(const id of ['surveyNav','surveyView','surveyCreate','surveyQuestions','surveyList','surveyConfirm','surveyInteractive'])assert.equal(html.split('id="'+id+'"').length,2);
});

test('Finder entertainment client accepts only catalog routes and manual assets',async()=>{
  const {createDemoEntertainment}=await import('./demo-entertainment.mjs');
  const catalog=createDemoEntertainment({gameOrigin:'https://games.example',mediaOrigin:'https://media.example'}).snapshot();
  const core=load();let enabled=true,invalid=false,last;
  const client=core.createClient('https://example.com',{now:()=>1000,fetchImpl:async(url,init)=>{
    last={url,init};
    if(url.endsWith('/auth/login'))return Response.json({ok:true,service:'linkbase',demo:true,role:'visitor',token,expiresAt:2000,entertainmentEnabled:enabled});
    if(url.endsWith('/auth/logout'))return Response.json({ok:true,service:'linkbase',demo:true});
    const tracks=invalid?[{...catalog.tracks[0],src:'https://media.example/unapproved.mp3'},...catalog.tracks.slice(1)]:catalog.tracks;
    return Response.json({ok:true,service:'linkbase',demo:true,...catalog,tracks});
  }});
  await client.login('visitor','test-only');
  assert.equal(client.session().entertainmentEnabled,true);
  const data=await client.entertainment();
  assert.equal(data.games.length,13);assert.equal(data.tracks.length,10);
  assert.equal(last.url,'https://example.com/api/v1/linkbase/demo/entertainment');
  assert.equal(last.init.method,'GET');
  assert.equal(last.init.headers.Authorization,'Bearer '+token);
  invalid=true;await assert.rejects(client.entertainment());
  await client.logout();enabled=false;await client.login('visitor','test-only');
  await assert.rejects(client.entertainment(),e=>e.status===403);
});

test('Finder rehearsal status is administrator-only, validates counts and rejects revoked sessions',async()=>{
  const core=load();let role='visitor',enabled=true,invalid=false,revoked=false;
  const calls=[];
  const report={format:'link-base-offline-rehearsal',version:1,createdAt:'2026-12-09T01:00:00.000Z',checkedAt:'2026-12-09T01:01:00.000Z',databases:9,
    counts:{links:1,official:1,trash:1,memos:1,favorites:1,viewCounts:1,commonScores:1,worldPlayers:1,worldScores:1,miniSaveFields:2,miniTransferCodes:0,worldSaves:3}};
  const base={ok:true,demo:true,service:'linkbase'};
  const client=core.createClient('https://example.com',{now:()=>1000,fetchImpl:async(url,init)=>{
    calls.push({url,init});
    if(url.endsWith('/auth/login'))return Response.json({...base,role,token,expiresAt:2000,rehearsalEnabled:enabled});
    if(url.endsWith('/auth/logout'))return Response.json(base);
    if(revoked)return Response.json({ok:false},{status:401});
    return Response.json({...base,report:invalid?{...report,counts:{...report.counts,links:-1}}:report});
  }});
  await client.login('visitor','test-only');
  assert.equal(client.session().rehearsalEnabled,false);
  await assert.rejects(client.rehearsal(),e=>e.status===403);
  assert.equal(calls.length,1);
  await client.logout();role='admin';await client.login(role,'test-only');
  assert.equal(client.session().rehearsalEnabled,true);
  const r=plain(await client.rehearsal());assert.deepEqual(r.counts,report.counts);assert.equal(r.databases,9);
  assert.equal(calls.at(-1).url,'https://example.com/api/v1/linkbase/demo/admin/rehearsal');
  assert.equal(calls.at(-1).init.method,'GET');assert.equal(calls.at(-1).init.headers.Authorization,'Bearer '+token);
  invalid=true;await assert.rejects(client.rehearsal());invalid=false;
  revoked=true;await assert.rejects(client.rehearsal(),e=>e.status===401);assert.equal(client.session(),null);
  revoked=false;enabled=false;await client.login(role,'test-only');
  const count=calls.length;await assert.rejects(client.rehearsal(),e=>e.status===403);assert.equal(calls.length,count);
});
