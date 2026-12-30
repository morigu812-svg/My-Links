import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const src=readFileSync(new URL('../browser-mp4-client.js',import.meta.url));
const {selectMp4PlaybackCandidates:select,createMp4AudioMasterPlayback:pair}=await import('data:text/javascript;base64,'+src.toString('base64'));
const url=name=>'https://media.googlevideo.com/'+name;
const hd={height:720,width:1280,mediaType:'video_only',ext:'mp4',url:url('hd')};
const sd={height:360,width:640,mediaType:'muxed',ext:'mp4',url:url('sd')};
const audio=n=>({mediaType:'audio_only',ext:'m4a',url:url(n)});
function get(videoOnly,muxed,audioTracks){
  return select({streams:{videoOnly,muxed,audioByLanguage:{ja:{streams:audioTracks}}}},'720p','ja');
}
test('HD survives missing standalone audio without displaying the SD picture',()=>{
  const choices=get([hd],[sd],[]);
  assert.equal(choices.length,1);
  assert.equal(choices[0].url,hd.url);
  assert.equal(choices[0].audioUrl,sd.url);
  assert.equal(choices[0].height,720);
});
test('another audio track is usable after two failures',()=>{
  const choices=get([hd],[sd],['a','b','c'].map(audio));
  assert.deepEqual(choices.map(c=>c.audioUrl),['a','b','c','sd'].map(url));
  assert.ok(choices.every(c=>c.url===hd.url));
});
test('only genuine HD tracks are considered and invalid sources stay excluded',()=>{
  assert.deepEqual(get([],[sd],[]),[]);
  for(const change of [{hasDrm:true},{url:url('old?expire=1')},{url:'https://example.org/file.mp4'}]){
    assert.deepEqual(get([{...hd,...change}],[sd],[]),[]);
    assert.deepEqual(get([hd],[{...sd,...change}],[]),[]);
  }
});
test('a fourth HD source is retained and native muxed HD takes priority',()=>{
  const tracks=[1,2,3,4].map(n=>({...hd,url:url('hd'+n)}));
  const choices=get(tracks,[{...hd,mediaType:'muxed'}],[audio('a')]);
  assert.equal(choices[0].url,hd.url);
  assert.equal(choices[4].url,url('hd4'));
});

test('changing one track keeps the other buffer and reuses a loaded replacement',()=>{
  class Track extends EventTarget {
    constructor(source){
      super();this.source=source;this.writes=0;this.paused=true;
    }
    getAttribute(name){return name==='src'?this.source:null}
    set src(value){this.source=value;this.writes++}
    pause(){this.paused=true}
  }
  const video=new Track(hd.url),sound=new Track(url('a'));
  function attach(audioUrl){
    const binding=pair({video,audio:sound,videoSources:[hd.url],audioSources:[audioUrl]});
    binding.dispose();
    return [video.writes,sound.writes];
  }
  assert.deepEqual(attach(url('a')),[0,0]);
  assert.deepEqual(attach(url('b')),[0,1]);
  video.error={code:2};
  assert.deepEqual(attach(url('b')),[1,1]);
});

test('reopening a video skips expired tracks even when the catalog is cached',()=>{
  const expiring=audio('first?expire='+Math.floor(Date.now()/1000+60));
  const tracks=[expiring,audio('next')];
  assert.equal(get([hd],[],tracks)[0].audioUrl,expiring.url);
  expiring.url=url('first?expire=1');
  assert.equal(get([hd],[],tracks)[0].audioUrl,url('next'));
});

test('HD tracks are classified by content even if listed with muxed streams',()=>{
  const choices=get([],[sd,hd],[audio('a')]);
  assert.equal(choices[0].url,hd.url);
  assert.equal(choices[0].audioUrl,url('a'));
});
test('compatible WebM can rescue 720p after MP4 but never bypasses URL checks',()=>{
  const track={...hd,url:url('vp9'),ext:'webm',mimeType:'video/webm; codecs="vp9"'};
  const choices=()=>get([hd,track,{...track,url:'https://example.org/hd'},
    {...track,url:url('expired?expire=1')},{...track,url:url('drm'),hasDrm:true}],[],[audio('a')]);
  const original=globalThis.document;
  try{
    globalThis.document={createElement:()=>({canPlayType:()=>''})};
    assert.deepEqual(choices().map(item=>item.url),[hd.url]);
    globalThis.document={createElement:()=>({canPlayType:type=>type===track.mimeType?'probably':''})};
    assert.deepEqual(choices().map(item=>item.url),[hd.url,track.url]);
    assert.equal(choices()[1].audioUrl,url('a'));
  }finally{
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  }
});
