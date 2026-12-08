const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function setup({supported=true,deferred=false}={}){
 const native=[],contexts=[],fetches=[];let finishPlay;
 class Audio{
  constructor(){this.src='';this.currentTime=0;this.duration=100;this.paused=true;this.events={};this.plays=0;native.push(this);}
  addEventListener(name,fn){this.events[name]=fn;}
  async play(){this.plays++;if(deferred)await new Promise(resolve=>finishPlay=resolve);this.paused=false;this.events.playing?.();}
  pause(){const active=!this.paused;this.paused=true;if(active)this.events.pause?.();}
  removeAttribute(name){if(name==='src')this.src='';}load(){}
 }
 class Context{constructor(){contexts.push(this);}}
 const ctx={URL,window:{AudioContext:supported?Context:undefined},navigator:{audioSession:{type:'ambient'},mediaSession:{metadata:null,playbackState:'none'}},MediaMetadata:class{constructor(data){Object.assign(this,data);}},location:{href:'https://example.test/My-Links/admin.html'},Audio,setTimeout,clearTimeout,fetch:async(url,options)=>{fetches.push({url,options});throw Error('native playback must not fetch audio buffers');}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','bgm.js'),'utf8'),ctx);
 return {audio:ctx.createLinkBaseMusicAudio(),native,contexts,fetches,ctx,finish:()=>finishPlay()};
}
test('native playback never creates an AudioContext or downloads a decoded buffer',async()=>{
 const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();
 assert.equal(s.native[0].plays,1);assert.equal(s.contexts.length,0);assert.equal(s.fetches.length,0);assert.equal(s.ctx.navigator.audioSession.type,'auto');
});
test('native player exposes seek, bounded volume and loop on the same media element',async()=>{
 const s=setup();s.audio.src='https://example.test/a.mp3';s.audio.currentTime=20;s.audio.volume=.4;s.audio.loop=true;
 assert.equal(s.native[0].currentTime,20);assert.equal(s.audio.currentTime,20);assert.equal(s.native[0].volume,.4);assert.equal(s.native[0].loop,true);
 s.audio.volume=2;assert.equal(s.audio.volume,1);s.audio.currentTime=-10;assert.equal(s.audio.currentTime,0);
 await s.audio.play();assert.equal(s.audio.duration,100);s.audio.pause();assert.equal(s.audio.paused,true);
});
test('changing source never starts another song automatically',async()=>{
 const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();s.audio.pause();s.audio.src='https://example.test/b.mp3';
 assert.equal(s.audio.src,'https://example.test/b.mp3');assert.equal(s.native[0].src,'https://example.test/b.mp3');assert.equal(s.native[0].plays,1);
 await s.audio.play();assert.equal(s.native[0].plays,2);
});
test('pause during a pending play prevents stale media metadata from returning',async()=>{
 const s=setup({deferred:true});s.audio.src='https://example.test/a.mp3';const pending=s.audio.play();s.audio.pause();s.finish();await pending;
 assert.equal(s.ctx.navigator.mediaSession.metadata,null);assert.equal(s.ctx.navigator.mediaSession.playbackState,'none');
});
test('native playback works without AudioContext',async()=>{
 const s=setup({supported:false});s.audio.src='https://example.test/a.mp3';await s.audio.play();
 assert.equal(s.native[0].plays,1);assert.equal(s.contexts.length,0);
});
test('standard playback publishes current title and artwork; dispose clears them',async()=>{
 const s=setup();s.audio.src='https://example.test/a.mp3';await s.audio.play();const session=s.ctx.navigator.mediaSession;
 assert.equal(session.metadata.title,'GarageBandプロジェクト');
 assert.equal(session.metadata.artwork[0].src,'https://example.test/My-Links/audio/bgm/now-playing-square.jpg');
 assert.equal(session.metadata.artwork[0].type,'image/jpeg');assert.equal(session.playbackState,'playing');
 s.audio.pause();assert.equal(session.playbackState,'paused');s.audio.dispose();assert.equal(session.metadata,null);assert.equal(session.playbackState,'none');
});
test('disposing an unused player does not clear active player metadata',async()=>{
 const s=setup();const other=s.ctx.createLinkBaseMusicAudio();s.audio.src='https://example.test/a.mp3';await s.audio.play();other.dispose();
 assert.equal(s.ctx.navigator.mediaSession.metadata.title,'GarageBandプロジェクト');s.audio.dispose();assert.equal(s.ctx.navigator.mediaSession.metadata,null);
});
test('unsupported Media Session API does not break standard playback',async()=>{
 const s=setup();delete s.ctx.navigator.mediaSession;s.audio.src='https://example.test/a.mp3';await s.audio.play();assert.equal(s.native[0].plays,1);
});
