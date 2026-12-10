const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
class Node {
 constructor(tag,text=''){this.tagName=tag;this.textContent=text;this.children=[];this.dataset={};this.attrs={};this.value='';this.className='';this.disabled=false;this.open=false;this.classList={add:name=>{this.className+=' '+name;},toggle:(name,on)=>{const parts=this.className.split(' ').filter(s=>s&&s!==name);if(on)parts.push(name);this.className=parts.join(' ');}};}
 append(...nodes){nodes.forEach(n=>n.parent=this);this.children.push(...nodes);}
 before(...nodes){if(!this.parent)return;nodes.forEach(n=>n.parent=this.parent);this.parent.children.splice(this.parent.children.indexOf(this),0,...nodes);}
 after(...nodes){if(!this.parent)return;nodes.forEach(n=>n.parent=this.parent);this.parent.children.splice(this.parent.children.indexOf(this)+1,0,...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this.attrs[k];}
 querySelectorAll(selector){const matches=n=>selector==='[data-track]'?n.dataset.track!==undefined:selector==='[data-play]'?n.dataset.play!==undefined:selector.startsWith('.')?n.className.split(' ').includes(selector.slice(1)):n.tagName===selector;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(selector)]);}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
async function setup(saved={},admin=false){
 const catalog=[{path:'audio/bgm/a.mp3',title:'Alpha',published:true},{path:'audio/bgm/b.mp3',title:'ベータ',published:true},{path:'audio/bgm/private.mp3',title:'非公開',published:false}],audio=[],timers=[],records=[],counts=new Map();let token='visitor';const nodes={panel:new Node('section')},memory=saved;let failOrder=false;
 class Audio {constructor(){this.src='';this.volume=0;this.currentTime=0;this.duration=120;this.events={};this.calls=0;audio.push(this);}addEventListener(n,f){this.events[n]=f;}async play(){this.calls++;}pause(){this.events.pause?.();}removeAttribute(k){if(k==='src')this.src='';}load(){} }
 const db={createObjectStore(){},close(){},transaction(){const tx={};tx.objectStore=()=>({get(key){const r={};setImmediate(()=>{r.result=memory[key];r.onsuccess?.();});return r;},put(value,key){memory[key]=JSON.parse(JSON.stringify(value));}});return tx;}};
 const context={window:{mountLinkBaseVisitorPanel(panel){nodes.panel=panel;panel.showModal=()=>panel.open=true;panel.close=()=>panel.open=false;},addEventListener(){}},document:{createElement:tag=>new Node(tag),getElementById:id=>admin&&id==='adminMusicPanel'?nodes.panel:null,querySelector:()=>null,hidden:false,addEventListener(){},removeEventListener(){}},Audio,URL,location:{href:'https://example.test/',hostname:'example.test'},AbortSignal,Date,Math,crypto:{randomUUID:()=>String(Math.random())},setInterval:(f,ms)=>{timers.push({f,ms});return timers.length;},clearInterval(){},indexedDB:{open(){const r={result:db};setImmediate(()=>r.onsuccess());return r;}},fetch:async(url,options)=>{if(!options)return {ok:true,json:async()=>url.includes('playlist.json')?[]:{tree:[]}};const body=JSON.parse(options.body);let data=catalog;if(body.operation==='reorder'){if(failOrder)return {ok:false,json:async()=>({message:'保存エラー'})};records.push(body.payload);body.payload.paths.forEach((p,i)=>catalog.find(t=>t.path===p).sort_order=i+1);data=[...catalog].sort((a,b)=>a.sort_order-b.sort_order);}if(url.includes('bgm_plays_api')){if(body.operation==='counts')data=catalog.filter(t=>t.published).map(t=>({path:t.path,total:counts.get(t.path)||0}));else if(body.operation==='record'){records.push(body.payload);const path=body.payload.path;counts.set(path,(counts.get(path)||0)+1);data={path,total:counts.get(path),recorded:true};}}return {ok:true,json:async()=>data};}};
 let editor;
 context.localStorage={
  getItem:key=>memory[key]??null,
  setItem:(key,value)=>{memory[key]=value;},
  removeItem:key=>{delete memory[key];}
 };
 context.window.createLinkBaseOrderDialog=options=>({
  open(items){editor={items,...options};},
  close(){editor=null;}
 });
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','bgm.js'),'utf8'),context);context.window.setupLinkBaseMusic({admin,getIdentity:()=>'browser-a',getToken:()=>token,issueSession:async()=>({enabled:true,expiresAt:Date.now()+60000,key:'key',token:'jwt'})});await flush();
 const buttons=()=>nodes.panel.querySelectorAll('button'),button=text=>{const n=buttons().find(n=>n.textContent===text);assert.ok(n,'button '+text);return n;};
 return {orderEditor:()=>editor,panel:nodes.panel,records,audio:audio[0],button,buttons,catalog,timers,memory,setToken:value=>token=value,setOrderFailure:value=>failOrder=value};
}
test('starts muted, renders only public tracks, and searches normalized titles',async()=>{const s=await setup();assert.equal(s.audio.calls,0);assert.equal(s.panel.querySelectorAll('[data-track]').length,2);const search=s.panel.querySelectorAll('input').find(n=>n.type==='search');search.value='ＡＬＰＨＡ';search.oninput();assert.equal(s.panel.querySelectorAll('[data-track]').length,1);assert.equal(s.panel.querySelectorAll('[data-track]')[0].dataset.track,'audio/bgm/a.mp3');});
test('queue additions never start audio; manual play advances and repeat modes work',async()=>{const s=await setup();s.button('キューに追加').onclick();s.button('キュー').onclick();assert.equal(s.audio.calls,0);await s.button('再生').onclick();await flush();assert.equal(s.audio.calls,1);s.audio.events.ended();await flush();assert.equal(s.audio.calls,1,'repeat off stops at end');s.button('リピート：オフ').onclick();await s.button('再生').onclick();await flush();s.audio.events.ended();await flush();assert.equal(s.audio.calls,3,'repeat all restarts queue');s.button('リピート：全曲').onclick();s.audio.events.ended();await flush();assert.equal(s.audio.calls,4,'repeat one restarts track');});
test('playlists persist and can add tracks without starting playback',async()=>{const s=await setup();s.button('プレイリスト').onclick();const form=s.panel.querySelector('form'),name=form.querySelector('input');name.value='作業用';form.onsubmit({preventDefault(){}});s.button('すべての曲').onclick();const destination=s.panel.querySelectorAll('select').find(n=>String(n.attrs['aria-label']||'').includes('追加先プレイリスト'));destination.value=s.memory.playlists[0].id;destination.onchange();assert.deepEqual(s.memory.playlists[0].paths,['audio/bgm/a.mp3']);assert.equal(s.audio.calls,0);const second=await setup(s.memory);second.button('プレイリスト').onclick();assert.equal(second.panel.querySelectorAll('[data-track]').length,1);});
test('unpublishing current track stops audio and removes it from queue',async()=>{const s=await setup();await s.button('再生').onclick();await flush();s.catalog[0].published=false;await s.button('一覧を更新').onclick();await flush();assert.equal(s.panel.querySelectorAll('[data-track]').length,1);assert.ok(s.buttons().some(n=>n.textContent==='再生'));assert.equal(s.audio.src,'');});
test('logout clears queue and audio without resuming automatically',async()=>{const s=await setup();await s.button('再生').onclick();await flush();s.setToken('');s.timers.find(t=>t.ms===1000).f();assert.equal(s.audio.src,'');assert.equal(s.panel.querySelectorAll('[data-track]').length,0);s.setToken('next-login');s.timers.find(t=>t.ms===1000).f();await flush();assert.equal(s.audio.calls,1);});

test('successful playback records once, pause/resume does not double count, next track records separately',async()=>{const s=await setup();await s.button('再生').onclick();await flush();assert.equal(s.records.length,1);const first=s.records[0].playId;s.button('一時停止').onclick();await s.button('再生').onclick();await flush();assert.equal(s.records.length,1);await s.button('次の曲').onclick();await flush();assert.equal(s.records.length,2);assert.notEqual(s.records[1].playId,first);assert.ok(s.panel.querySelectorAll('.lb-track-plays').some(n=>n.textContent==='1回再生'));});

test('requested category filters published tracks and catalog supports 100 playable songs',async()=>{const s=await setup();s.catalog[0].requested=true;s.catalog[2].requested=true;for(let i=0;i<98;i++)s.catalog.push({path:'audio/bgm/extra-'+i+'.mp3',title:'Extra '+i,published:true,requested:false});await s.button('一覧を更新').onclick();await flush();assert.equal(s.panel.querySelectorAll('[data-track]').length,100);s.button('リクエストがあった曲').onclick();assert.equal(s.panel.querySelectorAll('[data-track]').length,1);assert.equal(s.panel.querySelectorAll('[data-track]')[0].dataset.track,'audio/bgm/a.mp3');});


test('catalog honors saved order and ellipsis has an accessible name',async()=>{
 const s=await setup();s.catalog[0].sort_order=2;s.catalog[1].sort_order=1;
 await s.button('一覧を更新').onclick();await flush();
 assert.equal(s.panel.querySelectorAll('[data-track]')[0].dataset.track,'audio/bgm/b.mp3');
 const summary=s.panel.querySelectorAll('summary').find(n=>n.textContent==='…');
 assert.ok(summary);assert.match(summary.attrs['aria-label'],/その他の操作/);
});
test('administrator reorders, saves all registered tracks, and can cancel or retry failures',async()=>{
 const s=await setup({},true);s.catalog.forEach((t,i)=>{t.slot=i+1;t.sort_order=i+1;});
 await s.button('曲一覧を更新').onclick();await flush();
 const row=()=>s.panel.querySelectorAll('[data-track]').find(n=>n.dataset.track==='audio/bgm/b.mp3');
 row().querySelectorAll('button').find(n=>n.textContent==='↑ 上へ').onclick();
 assert.equal(s.panel.querySelectorAll('[data-track]')[0].dataset.track,'audio/bgm/b.mp3');
 assert.equal(s.records.length,0);
 s.button('並べ替えを取り消す').onclick();
 assert.equal(s.panel.querySelectorAll('[data-track]')[0].dataset.track,'audio/bgm/a.mp3');
 row().querySelectorAll('button').find(n=>n.textContent==='↑ 上へ').onclick();
 s.setOrderFailure(true);s.button('表示順を保存').onclick();await flush();
 assert.equal(s.button('表示順を保存').disabled,false);
 s.setOrderFailure(false);s.button('表示順を保存').onclick();await flush();
 assert.deepEqual(Array.from(s.records[0].paths),['audio/bgm/b.mp3','audio/bgm/a.mp3','audio/bgm/private.mp3']);
 assert.deepEqual(Array.from(s.records[0].base_paths),['audio/bgm/a.mp3','audio/bgm/b.mp3','audio/bgm/private.mp3']);
 assert.equal(s.button('表示順を保存').disabled,true);
 await s.button('曲一覧を更新').onclick();await flush();
 assert.equal(s.panel.querySelectorAll('[data-track]')[0].dataset.track,'audio/bgm/b.mp3');
});

test('personal order survives reload, appends new releases, and drives a fresh playback queue',async()=>{
 const s=await setup();
 const titles=player=>player.panel.querySelectorAll('[data-track]').map(row=>row.dataset.track);
 s.button('曲順をカスタマイズ').onclick();
 const editor=s.orderEditor();
 editor.onSave([...editor.items].reverse());
 assert.deepEqual(titles(s),['audio/bgm/b.mp3','audio/bgm/a.mp3']);
 assert.equal(s.audio.calls,0);
 const next=await setup(s.memory);
 next.catalog.push({path:'audio/bgm/c.mp3',title:'New',published:true,sort_order:1});
 next.button('一覧を更新').onclick();
 await flush();
 assert.deepEqual(titles(next),['audio/bgm/b.mp3','audio/bgm/a.mp3','audio/bgm/c.mp3']);
 next.button('再生').onclick();
 await flush();
 assert.match(next.audio.src,/b\.mp3$/);
 next.button('次の曲').onclick();
 await flush();
 assert.match(next.audio.src,/a\.mp3$/);
 next.button('曲順をカスタマイズ').onclick();
 next.orderEditor().onSave(next.orderEditor().getDefaults());
 assert.equal(Object.keys(s.memory).some(key=>key.startsWith('linkBaseMusicOrderV1:')),false);
});

test('selecting another queue occurrence of the same song starts at its beginning',async()=>{
 const s=await setup();
 s.button('キューに追加').onclick();
 s.button('キューに追加').onclick();
 s.button('キュー').onclick();
 const rows=s.panel.querySelectorAll('[data-track]');
 rows[0].querySelector('button').onclick();await flush();
 s.audio.currentTime=35;
 rows[1].querySelector('button').onclick();await flush();
 assert.equal(s.audio.currentTime,0);
});
test('native pause updates administrator playback controls',async()=>{
 const s=await setup({},true);
 s.button('再生').onclick();await flush();
 assert.ok(s.buttons().some(b=>b.textContent==='停止'));
 s.audio.events.pause();
 assert.ok(s.buttons().some(b=>b.textContent==='再生'));
 assert.ok(!s.buttons().some(b=>b.textContent==='停止'));
});
