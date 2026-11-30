/* Save the original game format separately; never overwrite native-engine data. */
(()=>{
 'use strict';
 const supported=new Set(['suika','pacman']);
 const key=id=>'lb-original-progress:'+id;
 const pending=id=>'lb-import-code:'+id;
 function clear(id){if(supported.has(id))try{localStorage.removeItem(key(id));}catch(_){}}
 function register(id,api){
  if(!supported.has(id)||!api)return;
  try{
   const queued=localStorage.getItem(pending(id)),saved=localStorage.getItem(key(id)),code=queued||saved;
   if(code){
    let success=false;try{success=api.restore(code)===true;}catch(_){}
    if(success){
     globalThis.ArcadeScore?.invalidate();
     // Persist before removing the import queue, so a storage error cannot lose it.
     localStorage.setItem(key(id),code);
     if(queued)localStorage.removeItem(pending(id));
    }else{
     // An invalid queued transfer must not hide a valid local game on every reload.
     let restored=false;
     if(queued&&saved&&saved!==queued){try{restored=api.restore(saved)===true;}catch(_){}}
     if(restored)globalThis.ArcadeScore?.invalidate();
     api.status?.(restored?'引き継ぎコードは未対応です。保存済みのゲームを再開しました。コードは削除していません。':'保存形式が異なるか、コードが正しくありません。元のデータは削除していません。');
    }
   }else if(localStorage.getItem('lb-native-'+id))api.status?.('独自エンジン版の途中データは別形式です。LBメニューのデータ移行からバックアップできます。');
  }catch(_){}
  function save(){try{const code=api.snapshot();if(typeof code==='string'&&code.length<=500000)localStorage.setItem(key(id),code);}catch(_){}}
  setInterval(save,4000);addEventListener('pagehide',save);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});
 }
 globalThis.ArcadeProgress={register,clear};
})();
