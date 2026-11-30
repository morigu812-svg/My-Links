const KEY='sb_publishable_uSQ9b6y_QL9GQ9gCa8CTMQ_AGs4jRG8',DIRECT='https://bskmgytpfhmjhrclcohf.supabase.co/rest/v1/rpc/';
export async function request(operation,payload){
 const base=location.hostname.endsWith('github.io')?DIRECT:'/chat-api/rest/v1/rpc/';
 // Older Safari builds have AbortController but not AbortSignal.timeout().
 const controller=typeof AbortController==='function'?new AbortController():null;
 const timer=controller?setTimeout(()=>controller.abort(),15000):null;
 try{
  const response=await fetch(base+'link_base_arcade_'+operation,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(payload),...(controller?{signal:controller.signal}:{})});
  let data;try{data=await response.json();}catch(_){throw Error('ランキングの接続先を確認できません。');}
  if(!response.ok)throw Error(data?.message||'ランキングに接続できません。');
  return data;
 }finally{if(timer!==null)clearTimeout(timer);}
}
export function identityStore(){return new Promise((resolve,reject)=>{const req=indexedDB.open('link-base-arcade',1);req.onupgradeneeded=()=>req.result.createObjectStore('identity');req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('他のタブでランキングの保存領域が使用されています。'));req.onsuccess=()=>{const db=req.result;const tx=db.transaction('identity','readwrite'),store=tx.objectStore('identity');const read=store.get('player');let identity;read.onsuccess=()=>{identity=read.result;if(!identity||!identity.id||!identity.secret){identity={id:crypto.randomUUID(),secret:Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join(''),nickname:'プレイヤー'+Math.random().toString(36).slice(2,6)};store.put(identity,'player');}};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('保存処理が中断されました。'))};tx.oncomplete=()=>{db.close();resolve(identity)};};});}
export function saveIdentity(identity){return new Promise((resolve,reject)=>{const req=indexedDB.open('link-base-arcade',1);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('保存領域が使用されています。'));req.onsuccess=()=>{const db=req.result,tx=db.transaction('identity','readwrite');tx.objectStore('identity').put(identity,'player');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('保存処理が中断されました。'))};};});}
