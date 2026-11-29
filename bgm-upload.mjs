const MAX_INPUT=1024*1024*1024,MAX_OUTPUT=24*1024*1024;
const CORE='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
function asBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('ファイル読み込み失敗'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(blob);});}
export async function convertMusicFile(file,onProgress=()=>{}){
 if(!file||!file.size||file.size>MAX_INPUT)throw Error('入力ファイルは1 GiB（1024 MiB）以下にしてください。');
 if(/\.mp3$/i.test(file.name)){if(file.size>MAX_OUTPUT)throw Error('MP3は24 MiB以下にしてください。');return asBase64(file);}
 const worker=new Worker(new URL('./bgm-convert-worker.mjs',import.meta.url),{type:'module'});
 let id=0,active=null;
 const fail=error=>{if(active){clearTimeout(active.timer);active.reject(error);active=null;}};
 worker.onerror=()=>fail(Error('変換エンジンを読み込めません。通信環境・ブラウザを確認してください。'));
 worker.onmessage=({data:m})=>{
  if(m.type==='PROGRESS'){const n=Number(m.data?.progress);onProgress('MP3に変換中…',Number.isFinite(n)?Math.min(99,Math.max(0,Math.round(n*100))):undefined);return;}
  if(m.type==='LOG'||!active||m.id!==active.id)return;
  if(m.type==='ERROR'){fail(Error('音声変換に失敗しました。'));return;}
  const current=active;active=null;clearTimeout(current.timer);current.resolve(m.data);
 };
 function call(type,data,transfer=[],timeout=240000){return new Promise((resolve,reject)=>{const next=++id;active={id:next,resolve,reject,timer:setTimeout(()=>fail(Error('変換処理がタイムアウトしました。')),timeout)};try{worker.postMessage({id:next,type,data},transfer);}catch(error){fail(error);}});}
 try{
  onProgress('変換エンジンを読み込み中…');
  await call('LOAD',{coreURL:CORE+'/ffmpeg-core.js',wasmURL:CORE+'/ffmpeg-core.wasm'});
  // WORKERFS reads slices of the Blob on demand, without copying a 1 GiB video into memory.
  await call('CREATE_DIR',{path:'/input'});
  await call('MOUNT',{fsType:'WORKERFS',options:{blobs:[{name:'source',data:file}]},mountPoint:'/input'});
  const source='/input/source';
  onProgress('MP3に変換中…',0);
  const code=await call('EXEC',{args:['-i',source,'-map','0:a:0','-vn','-map_metadata','-1','-c:a','libmp3lame','-b:a','192k','-ac','2','output.mp3'],timeout:900000},[],930000);
  if(code!==0)throw Error('音声トラックがないか、対応していない動画形式です。');
  const result=await call('READ_FILE',{path:'output.mp3',encoding:'binary'});
  if(!(result instanceof Uint8Array)||!result.length)throw Error('MP3を生成できませんでした。');
  if(result.length>MAX_OUTPUT)throw Error('変換後のMP3が24 MiBを超えています。');
  onProgress('MP3変換完了',100);
  return await asBase64(new Blob([result],{type:'audio/mpeg'}));
 }finally{worker.terminate();}
}
