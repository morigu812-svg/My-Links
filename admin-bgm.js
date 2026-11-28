(() => {
 const $=id=>document.getElementById(id),audio=new Audio();audio.loop=true;audio.preload='none';audio.volume=.25;let tracks=[],selected=0,enabled=true,started=false,loaded=false;
 function authorized(){return !!$('authGate')?.classList.contains('is-hidden')&&!document.body.classList.contains('auth-locked');}
 function message(s){$('adminBgmStatus').textContent=s;}
 function remember(){try{sessionStorage.setItem('linkBaseAdminBgm',JSON.stringify({selected,enabled,volume:audio.volume}));}catch{}}
 async function play(){if(!authorized()||!enabled||!tracks.length)return;if(!loaded){audio.src=tracks[selected].url;loaded=true;}try{await audio.play();started=true;$('adminBgmToggle').textContent='一時停止';message(tracks[selected].title+' を再生中');}catch(e){if(e.name==='NotAllowedError')message('ブラウザの制限で自動再生できません。画面を操作するか「再生」を押してください。');else message('MP3がまだ配置されていないか、再生できない形式です。audio/bgm/ にファイルを追加してください。');}}
 function sync(){if(!authorized()){audio.pause();started=false;return;}if(enabled&&!started)void play();}
 $('adminBgmToggle').onclick=()=>{enabled=audio.paused||!enabled;if(enabled){loaded=loaded&&audio.error===null;void play();}else{audio.pause();started=false;$('adminBgmToggle').textContent='再生';message('BGMを停止しています。');}remember();};
 $('adminBgmSelect').onchange=()=>{selected=Number($('adminBgmSelect').value);audio.pause();loaded=false;enabled=true;started=false;remember();void play();};$('adminBgmVolume').oninput=()=>{audio.volume=Number($('adminBgmVolume').value)/100;remember();};audio.addEventListener('error',()=>{started=false;$('adminBgmToggle').textContent='再生';message('この曲のMP3がまだありません。GitHubの audio/bgm/ に配置してください。');});
 try{const saved=JSON.parse(sessionStorage.getItem('linkBaseAdminBgm'));if(saved){selected=Math.max(0,Math.min(2,Number(saved.selected)||0));enabled=saved.enabled!==false;audio.volume=Math.max(0,Math.min(1,Number.isFinite(Number(saved.volume))?Number(saved.volume):.25));}}catch{}
 $('adminBgmVolume').value=Math.round(audio.volume*100);$('adminBgmToggle').textContent=enabled?'再生':'再生';
 new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});new MutationObserver(sync).observe($('authGate'),{attributes:true,attributeFilter:['class']});document.addEventListener('pointerdown',()=>{if(authorized()&&enabled&&audio.paused&&!audio.error)void play();},{passive:true});window.addEventListener('pagehide',()=>audio.pause());
 async function loadTracks(){
  const root=new URL('./',location.href),folder=new URL('./audio/bgm/',location.href),ref=document.querySelector?.('meta[name="bgm-github-ref"]')?.content||'main';
  const [manifest,tree]=await Promise.allSettled([fetch('./audio/bgm/playlist.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}),fetch('https://api.github.com/repos/morigu812-svg/My-Links/git/trees/'+encodeURIComponent(ref)+'?recursive=1').then(r=>{if(!r.ok)throw Error();return r.json();})]);
  const configured=(manifest.status==='fulfilled'&&Array.isArray(manifest.value)?manifest.value:[]).map(t=>({title:String(t.title||'BGM').slice(0,80),url:new URL(t.src,folder).href})).filter(t=>{const url=new URL(t.url);return url.origin===location.origin&&url.pathname.startsWith(root.pathname)&&url.pathname.endsWith('.mp3');});
  const found=tree.status==='fulfilled'&&Array.isArray(tree.value.tree)?tree.value.tree.filter(t=>t.type==='blob'&&/\.mp3$/i.test(t.path)&&!t.path.includes('..')).sort((a,b)=>Number(b.path.startsWith('audio/bgm/'))-Number(a.path.startsWith('audio/bgm/'))||a.path.localeCompare(b.path)):[];
  tracks=(found.length?found.map(t=>{const url=new URL(t.path.split('/').map(encodeURIComponent).join('/'),root).href,custom=configured.find(c=>c.url===url);return custom||{url,title:t.path.split('/').at(-1).replace(/\.mp3$/i,'')};}):configured).slice(0,3);if(!tracks.length)throw Error();
  selected=Math.min(selected,tracks.length-1);$('adminBgmSelect').replaceChildren(...tracks.map((t,i)=>{const option=document.createElement('option');option.value=i;option.textContent=t.title;return option;}));$('adminBgmSelect').value=selected;$('adminBgmToggle').disabled=false;$('adminBgmSelect').disabled=false;message(enabled?'管理者ログイン後に再生します。':'BGMを停止しています。');sync();
 }
 loadTracks().catch(()=>message('曲リストを取得できませんでした。audio/bgm/playlist.json を確認してください。'));
})();
