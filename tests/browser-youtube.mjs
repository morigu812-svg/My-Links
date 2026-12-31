import assert from 'node:assert/strict';
import {youtubeRoute,youtubeItems,youtubeWebItems,youtubeCollection} from '../browser-youtube.js';

const route=address=>youtubeRoute(new URL(address));
const id='M7lc1UVf-VE',base='https://www.youtube.com';
for(const url of ['https://youtube.com/watch?v='+id, 'https://m.youtube.com/shorts/'+id,
  'https://youtu.be/'+id,'https://www.youtube-nocookie.com/embed/'+id,
  'https://music.youtube.com/watch?v='+id,base+'/live/'+id]){
  assert.equal(route(url).frame,base+'/embed/'+id+'?playsinline=1');
}
assert.equal(route('https://youtu.be/'+id+'?si=unused&t=1h2m3s').frame,base+'/embed/'+id+'?playsinline=1&start=3723');
assert.equal(route(base+'/watch?v='+id+'&list=PL_a-2&end=50#t=40').frame,base+'/embed/'+id+'?playsinline=1&list=PL_a-2&start=40&end=50');
for(const path of ['/playlist','/embed/videoseries']){
  assert.equal(route(base+path+'?list=PL_a-2').frame,base+'/embed/videoseries?playsinline=1&list=PL_a-2');
}
for(const url of ['https://youtube.com.example.org','https://notyoutube.com','https://a@youtube.com/',
  'https://youtube.com:8443','http://youtube.com/','https://untrusted.youtube.com/'])assert.equal(route(url),null);
for(const path of ['/watch?v=bad','/signin?next=abc','/feed/unknown','/embed/foo%2Fbar','/playlist?list=abc%26bad'])assert.deepEqual(route(base+path),{});
for(const libraryPage of ['history','subscriptions']){
  const path=base+'/feed/'+libraryPage;
  assert.deepEqual(route(path),{libraryPage});
  assert.deepEqual(route(path+'?token=ignore#ignored'),{libraryPage});
}
assert.equal(route(base+'/?si=ignored').catalog,base+'/');
assert.equal(route(base+'/results?search_query=a%26b&token=ignore#ignored').catalog,base+'/results?search_query=a%26b');
assert.equal(route(base+'/@NASA/videos?private=1').catalog,base+'/@NASA/videos');
assert.deepEqual(route(base+'/shorts?si=drop'),{feed:true,catalog:base+'/shorts/'});
assert.equal(route(base+'/shorts/'+id).short,true);
assert.equal(route(base+'/watch?v='+id).short,undefined);
const title='Test } " { <img src=x onerror=alert(1)>';
const video={videoRenderer:{videoId:id,title:{runs:[{text:title}]},ownerText:{simpleText:'NASA'}}};
const data={contents:{section:[video,video,{videoRenderer:{videoId:'javascript:bad',title:{simpleText:'bad'}}},
  {shortsLockupViewModel:{onTap:{innertubeCommand:{reelWatchEndpoint:{videoId:'abcdefghijk'}}},overlayMetadata:{primaryText:{content:'Short'}}}},
  {lockupViewModel:{contentId:'_1234567890',metadata:{lockupMetadataViewModel:{title:{content:'Live'}}}}},
  {playlistRenderer:{playlistId:'PL1234',title:{simpleText:'Playlist'}}},
  {channelRenderer:{channelId:'UCabcdefghijklmnopqrstuv',title:{simpleText:'Channel'}}}
]}};
for(const prefix of ['var ytInitialData = ','window["ytInitialData"]=']){
  const items=youtubeItems('<script>'+prefix+JSON.stringify(data)+';throw Error()</script>');
  assert.equal(items.length,5);
  assert.equal(items[1].href,base+'/shorts/abcdefghijk');
  assert.equal(items[1].short,true);
  assert.deepEqual(items[0],{href:base+'/watch?v='+id,title,id,author:'NASA'});
  assert.deepEqual(items.map(x=>x.title),[title,'Short','Live','Playlist','Channel']);
}
for(const s of ['','<script>alert(1)</script>','ytInitialData = {broken}', 'ytInitialData={"contents":'])assert.deepEqual(youtubeItems(s),[]);
const mobile={videoWithContextRenderer:{navigationEndpoint:{watchEndpoint:{videoId:id}},title:{simpleText:'実験'},longBylineText:{simpleText:'科学'}}};
assert.equal(youtubeItems('ytInitialData='+JSON.stringify({onResponseReceivedCommands:[mobile]}))[0].author,'科学');
assert.equal(youtubeItems('ytInitialData='+JSON.stringify({contents:[{adSlotRenderer:video}]})).length,0);
assert.deepEqual(youtubeWebItems([
  {href:'https://notyoutube.com/watch?v='+id,title:'wrong'},
  {href:'https://youtu.be/'+id+'?si=discard',title:'NASA - YouTube'},
  {href:base+'/watch?v='+id,title:'duplicate'},
  {href:'invalid',title:'malformed'},
  {href:base+'/shorts/abcdefghijk',title:'Short'}
]).map(x=>x.href),[base+'/watch?v='+id,base+'/watch?v=abcdefghijk']);
console.log('PASS YouTube URL routing, isolation, timestamps, public catalog and malformed responses');

const channel=route(base+'/channel/UCabcdefghijklmnopqrstuv/videos');
const feed=route(base+'/shorts/');
const requests=[];
const collect=(route,respond)=>youtubeCollection(route,async target=>{
  requests.push(target);
  const contents=respond(target);
  return {base:target.href,html:'var ytInitialData = '+JSON.stringify({contents})};
},()=>false);
const uploads=await collect(channel,u=>u.pathname==='/playlist'?[video]:[]);
assert.equal(uploads.items[0].id,id);
assert.equal(requests.at(-1).searchParams.get('list'),'UUabcdefghijklmnopqrstuv');
const reel={shortsLockupViewModel:{accessibilityText:'日本語の動画',onTap:{innertubeCommand:{watchEndpoint:{videoId:id}}}}};
const foreign={reelItemRenderer:{videoId:'abcdefghijk',title:{simpleText:'Example #日本語'}}};
requests.length=0;
const shorts=await collect(feed,u=>u.pathname==='/results'?[reel,video,foreign,reel]:[]);
assert.deepEqual(shorts.items.map(x=>x.href),[base+'/shorts/'+id]);
assert.deepEqual(requests.map(u=>u.pathname),['/results','/shorts/']);
assert.equal(requests[0].searchParams.get('search_query'),'ショート');
assert.ok(requests.every(u=>u.origin===base));
for(const route of [channel,feed]){
  requests.length=0;
  const denied=await collect(route,()=>{throw Error('取得先が HTTP 403 を返しました。')});
  assert.match(denied.issue,/許可/);
  assert.deepEqual(requests.map(u=>u.pathname),[route.feed?'/results':new URL(route.catalog).pathname],'Stop after the first denied request');
}
assert.equal(youtubeItems('ytInitialData='+JSON.stringify({onResponseReceivedEndpoints:[reel]}))[0].id,id);
assert.equal(youtubeItems('ytInitialData='+JSON.stringify({currentVideoEndpoint:{reelWatchEndpoint:{videoId:id}}}))[0].short,true);
console.log('PASS YouTube uploads, Shorts fallback, mobile variants and permission failures');

const {selectMp4PlaybackCandidates:select}=await import('../browser-mp4-client.js');
const media=(name,mediaType,ext,extra={})=>({mediaType,ext,streamUrl:'https://media.googlevideo.com/'+name,...extra});
const playlist={isM3u8:true,height:720,mediaType:'video_only',streamUrl:'https://manifest.googlevideo.com/api/manifest/hls_playlist/hd'};
const catalog={streams:{
  videoOnly:[media('hd','video_only','mp4',{width:720,height:1280,vcodec:'avc1.4D401F'})],
  audioByLanguage:{
    ja:{streams:[media('opus1','audio_only','webm'),media('opus2','audio_only','webm')]},
    en:{streams:[media('aac','audio_only','m4a')]}
  }
},m3u8:{list:[playlist]}};
globalThis.document={createElement:()=>({canPlayType:mime=>mime.includes('webm')?'':'maybe'})};
try{
  const choices=select(catalog,'720p');
  assert.equal(choices[0].height,720);
  assert.equal(choices[0].audioUrl,'https://media.googlevideo.com/aac');
  assert.ok(choices.find(item=>item.nativeHls&&item.audioUrl));
  assert.equal(select({m3u8:{list:[playlist]}},'720p').length,0);
  assert.equal(select({m3u8:{list:[{...playlist,mediaType:'muxed'}]}},'720p')[0].nativeHls,true);
}finally{delete globalThis.document}
console.log('PASS portrait HD, AAC fallback and separate HLS audio');
