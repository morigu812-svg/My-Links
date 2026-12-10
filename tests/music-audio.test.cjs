const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup({supported=true,deferred=false}={}){
 const native=[],contexts=[],fetches=[];let finishDecode,finishPlay;
 class Audio{constructor(){this.src='';this.currentTime=0;this.duration=100;this.paused=true;this.events={};this.plays=0;native.push(this);}addEventListener(n,f){this.events[n]=f;}async play(){this.plays++;if(deferred)await new Promise(resolve=>finishPlay=resolve);this.paused=false;this.events.playing?.();}pause(){const active=!this.paused;this.paused=true;if(active)this.events.pause?.();}removeAttribute(n){if(n==='src')this.src='';}load(){}}
 class Context{constructor(){this.state='running';this.currentTime=0;this.destination={};this.sources=[];contexts.push(this);}createGain(){return this.gain={gain:{value:1},connect(){}};}async resume(){this.state='running';}createBufferSource(){const n={connect(){},disconnect(){},start(when,offset){this.offset=offset;this.started=true;},stop(){this.stopped=true;this.onended?.();}};this.sources.push(n);return n;}decodeAudioData(){const buffer={duration:100,length:4800000,numberOfChannels:2};return deferred?new Promise(resolve=>finishDecode=()=>resolve(buffer)):Promise.resolve(buffer);}async close(){this.state='closed';}}
 const ctx={URL,window:{AudioContext:supported?Context:undefined},navigator:{audioSession:{type:'auto'},mediaSession:{metadata:null,playbackState:'none'}},MediaMetadata:class{constructor(data){Object.assign(this,data);}},location:{href:'https://example.test/My-Links/admin.html'},Audio,AbortController,DOMException,setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){},fetch:async(url,options)=>{fetches.push({url,options});return {ok:true,headers:{get:()=>null},arrayBuffer:async()=>new ArrayBuffer(16)};}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','bgm.js'),'utf8'),ctx);return {audio:ctx.createLinkBaseMusicAudio(),native,contexts,fetches,ctx,finish:()=>finishPlay()};
}
test('native playback never constructs an AudioContext or downloads a decoded buffer',async()=>{const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();assert.equal(s.native[0].plays,1);assert.equal(s.contexts.length,0);assert.equal(s.fetches.length,0);assert.equal(s.audio.setMode,undefined);assert.equal(s.ctx.navigator.audioSession.type,'auto');});
test('native playback supports seek, volume, loop and manual pause/resume',async()=>{const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();s.audio.currentTime=20;s.audio.volume=.4;s.audio.loop=true;assert.equal(s.native[0].currentTime,20);assert.equal(s.native[0].volume,.4);assert.equal(s.native[0].loop,true);s.audio.pause();assert.equal(s.audio.paused,true);assert.equal(s.native[0].plays,1);await s.audio.play();assert.equal(s.native[0].plays,2);assert.equal(s.audio.currentTime,20);});
test('removing the source clears metadata and does not restart playback',async()=>{const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();s.audio.pause();s.audio.removeAttribute('src');s.audio.load();assert.equal(s.audio.src,'');assert.equal(s.native[0].src,'');assert.equal(s.native[0].plays,1);assert.equal(s.ctx.navigator.mediaSession.metadata,null);});
test('native playback works without AudioContext',async()=>{const s=setup({supported:false});s.audio.src='https://example.test/a.mp3';await s.audio.play();assert.equal(s.native[0].plays,1);assert.equal(s.contexts.length,0);});
test('native playback publishes requested title and current square artwork',async()=>{const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();const session=s.ctx.navigator.mediaSession;assert.equal(session.metadata.title,'GarageBandプロジェクト');assert.equal(session.metadata.artwork[0].src,'https://example.test/My-Links/audio/bgm/now-playing-square.jpg');assert.equal(session.metadata.artwork[0].type,'image/jpeg');assert.equal(session.playbackState,'playing');assert.equal(s.native[0].title,'GarageBandプロジェクト');s.audio.pause();assert.equal(session.playbackState,'paused');s.audio.dispose();assert.equal(s.audio.src,'');assert.equal(session.metadata,null);assert.equal(session.playbackState,'none');});

test('disposing an unused player does not clear active player metadata',async()=>{const s=setup();const other=s.ctx.createLinkBaseMusicAudio();s.audio.src='https://example.test/a.mp3';await s.audio.play();other.dispose();assert.equal(s.ctx.navigator.mediaSession.metadata.title,'GarageBandプロジェクト');s.audio.dispose();assert.equal(s.ctx.navigator.mediaSession.metadata,null);});

test('unsupported Media Session API does not break standard playback',async()=>{const s=setup();delete s.ctx.navigator.mediaSession;s.audio.src='https://example.test/a.mp3';await s.audio.play();assert.equal(s.native[0].plays,1);});


test('pause during pending native play cancels the late playback',async()=>{
 const s=setup({deferred:true});s.audio.src='https://example.test/a.mp3';
 const pending=s.audio.play();s.audio.pause();s.finish();await pending;
 assert.equal(s.audio.paused,true);
 assert.equal(s.ctx.navigator.mediaSession.metadata,null);
 assert.equal(s.ctx.navigator.mediaSession.playbackState,'none');
});
test('disposing while native play is pending cannot resume sound or metadata',async()=>{
 const s=setup({deferred:true});s.audio.src='https://example.test/a.mp3';
 const pending=s.audio.play();s.audio.dispose();s.finish();await pending;
 assert.equal(s.audio.src,'');assert.equal(s.native[0].src,'');
 assert.equal(s.audio.paused,true);assert.equal(s.ctx.navigator.mediaSession.metadata,null);
});
test('changing source cancels pending playback without autoplaying the new track',async()=>{
 const s=setup({deferred:true});s.audio.src='https://example.test/a.mp3';
 const pending=s.audio.play();s.audio.src='https://example.test/b.mp3';s.finish();await pending;
 assert.equal(s.audio.src,'https://example.test/b.mp3');
 assert.equal(s.audio.paused,true);assert.equal(s.native[0].plays,1);
 assert.equal(s.ctx.navigator.mediaSession.metadata,null);
});
