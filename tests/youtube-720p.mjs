import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const src=readFileSync(new URL('../browser-mp4-client.js',import.meta.url));
const {selectMp4PlaybackCandidates:select}=await import('data:text/javascript;base64,'+src.toString('base64'));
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
