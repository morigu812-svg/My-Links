/* SiaTube browser client, as bundled in morigu812-svg/KazuTube-Page @ c579c51324b23616938628edd91acb5053a6fb45.
   Source: public/assets/index-v22102-short-search-sequence.js (module helpers and connection client).
                                MIT License

                        Copyright (c) 2025 siawaseok

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES,
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT, OR OTHERWISE,
ARISING FROM, OUT OF, OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
IN THE SOFTWARE.

THE AUTHORS TAKE NO RESPONSIBILITY FOR ANY DAMAGES, LOSSES, OR LEGAL ACTIONS
RESULTING FROM THE USE OF THIS SOFTWARE.

*/
var e=Object.defineProperty,t=(e,t,n)=>()=>{if(n)throw n[0];try{return e&&(t=e(e=0)),t}catch(e){throw n=[e],e}},n=(t,n)=>{let r={};for(var i in t)e(r,i,{get:t[i],enumerable:!0});return n||e(r,Symbol.toStringTag,{value:`Module`}),r};
var El=`https://siatube.com`;Object.freeze([El]);var Dl=new TextEncoder;function Ol(e,t){return e>>>t|e<<32-t}var kl=new Uint32Array([1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298]);function Al(e){let t=typeof e==`string`?Dl.encode(e):new Uint8Array(e),n=t.length*8,r=Math.ceil((t.length+9)/64)*64,i=new Uint8Array(r);i.set(t),i[t.length]=128;let a=new DataView(i.buffer);a.setUint32(r-8,Math.floor(n/4294967296)),a.setUint32(r-4,n>>>0);let o=new Uint32Array([1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225]),s=new Uint32Array(64);for(let e=0;e<r;e+=64){for(let t=0;t<16;t+=1)s[t]=a.getUint32(e+t*4);for(let e=16;e<64;e+=1){let t=s[e-15],n=s[e-2],r=Ol(t,7)^Ol(t,18)^t>>>3,i=Ol(n,17)^Ol(n,19)^n>>>10;s[e]=s[e-16]+r+s[e-7]+i>>>0}let[t,n,r,i,c,l,u,d]=o;for(let e=0;e<64;e+=1){let a=Ol(c,6)^Ol(c,11)^Ol(c,25),o=c&l^~c&u,f=d+a+o+kl[e]+s[e]>>>0,p=(Ol(t,2)^Ol(t,13)^Ol(t,22))+(t&n^t&r^n&r)>>>0;d=u,u=l,l=c,c=i+f>>>0,i=r,r=n,n=t,t=f+p>>>0}o[0]=o[0]+t>>>0,o[1]=o[1]+n>>>0,o[2]=o[2]+r>>>0,o[3]=o[3]+i>>>0,o[4]=o[4]+c>>>0,o[5]=o[5]+l>>>0,o[6]=o[6]+u>>>0,o[7]=o[7]+d>>>0}let c=new Uint8Array(32),l=new DataView(c.buffer);return o.forEach((e,t)=>l.setUint32(t*4,e)),c}function jl(e,t){if(!Number.isInteger(t)||t<0||t>e.length*8)return!1;let n=Math.floor(t/8);for(let t=0;t<n;t+=1)if(e[t]!==0)return!1;let r=t%8;return r===0||!(e[n]&255<<8-r)}function Ml(e,t,n,r=1){return jl(Al(`v${r}:${e}:${t}`),n)}var Nl=`siatube.guard.session.v1`,Pl=864e5,Fl=`siatube-guard-v1`,Il=/^[A-Za-z0-9_-]{43}$/,Ll=[`guard_sid`,`challenge_id`,`counter`],Rl=null,zl=null;function Bl(e){return typeof e==`string`&&Il.test(e)}function Vl(e,t=Date.now()){return!e||typeof e!=`object`||e.version!==1||!Bl(e.sessionId)||!Number.isFinite(e.expiresAt)||e.expiresAt<=t?null:{version:1,sessionId:e.sessionId,expiresAt:e.expiresAt,verifiedUntil:Number.isFinite(e.verifiedUntil)?e.verifiedUntil:0}}function Hl(){try{return globalThis.localStorage||null}catch{return null}}function Ul(){try{Hl()?.removeItem?.(Nl)}catch{}}function Wl(e=Date.now()){let t=null,n=!1,r=!1,i=!1;try{let e=Hl()?.getItem?.(Nl);if(n=e!=null,e)try{t=JSON.parse(e)}catch{i=!0}}catch{r=!0}let a=Vl(t,e);if(a)return Rl=a,{...a};if(n||i)return Rl=null,r||Ul(),null;let o=Vl(Rl,e);return o||(Rl=null),o?{...o}:null}function Gl(e){try{zl?.postMessage(e)}catch{}}function Kl(e,{broadcast:t=!0}={}){let n=Vl(e);if(!n)return ql({broadcast:t}),null;Rl=n;try{Hl()?.setItem?.(Nl,JSON.stringify(n))}catch{}return t&&Gl(n),{...n}}function ql({broadcast:e=!0}={}){Rl=null,Ul(),e&&Gl(null)}function Jl(e,{now:t=Date.now(),renew:n=!1}={}){if(!e||!Bl(e.sessionId))return Wl(t);let r=Wl(t),i=r?.sessionId!==e.sessionId,a=Number(e.verifiedUntil)*1e3;return Kl({version:1,sessionId:e.sessionId,expiresAt:i||n||!r?t+Pl:r.expiresAt,verifiedUntil:Number.isFinite(a)&&a>0?a:i?0:r?.verifiedUntil||0})}function Yl(){try{return globalThis.location?.origin||`https://siatube.com`}catch{return`https://siatube.com`}}function Xl(e,t){let n=new URL(e,Yl());return Bl(t)?n.searchParams.set(`guard_sid`,t):n.searchParams.delete(`guard_sid`),n.toString()}function Zl(e){try{let t=new URL(e,Yl());for(let e of Ll)t.searchParams.delete(e);return t.toString()}catch{return`[invalid URL]`}}function Ql(e){if(!e||typeof e!=`object`||Array.isArray(e))return e;let t=[`sessionId`,`guard_sid`,`challengeId`,`challenge_id`,`counter`];if(!t.some(t=>Object.prototype.hasOwnProperty.call(e,t)))return e;let n={...e};for(let e of t)delete n[e];return n}function $l(){if(typeof window<`u`){try{window.addEventListener(`storage`,e=>{if(e?.key===`siatube.guard.session.v1`){if(!e.newValue)Rl=null;else try{Rl=Vl(JSON.parse(e.newValue))}catch{Rl=null}}})}catch{}try{typeof BroadcastChannel==`function`&&(zl=new BroadcastChannel(Fl),zl.addEventListener(`message`,e=>{let t=Vl(e?.data);t?Kl(t,{broadcast:!1}):ql({broadcast:!1})}))}catch{}}}$l();var eu=`modulepreload`,tu=function(e,t){return new URL(e,t).href},nu={},ru=function(e){return e.pathname.endsWith(`.css`)},iu=function(e,t,n){if(t in e)return e[t];let r=n();if(!r){e[t]=void 0;return}let i=r.then(()=>{e[t]=void 0},n=>{throw e[t]=void 0,n});return e[t]=i,i},au=function(e,t,n){let r=Promise.resolve();if(t&&t.length>0){let e,i=document.querySelector(`meta[property=csp-nonce]`),a=i?.nonce||i?.getAttribute(`nonce`);function o(e){return Promise.all(e.map(e=>Promise.resolve(e).then(e=>({status:`fulfilled`,value:e}),e=>({status:`rejected`,reason:e}))))}function s(e){return import.meta.resolve?new URL(import.meta.resolve(e)):new URL(e,import.meta.url)}r=o(t.map(t=>{t=tu(t,n);let r=s(t),i=ru(r);return iu(nu,r.href,()=>{if(e===void 0){e={all:new Set,styles:new Set};let t=document.getElementsByTagName(`link`);for(let n=t.length-1;n>=0;n--){let r=t[n];e.all.add(r.href),r.rel===`stylesheet`&&e.styles.add(r.href)}}if((i?e.styles:e.all).has(r.href))return;let t=document.createElement(`link`);if(t.rel=i?`stylesheet`:eu,i||(t.as=`script`),t.crossOrigin=``,t.href=r.href,a&&t.setAttribute(`nonce`,a),document.head.appendChild(t),i)return new Promise((e,n)=>{t.addEventListener(`load`,e),t.addEventListener(`error`,()=>n(Error(`Unable to preload CSS for ${r}`)))})})}).filter(e=>e!==void 0))}function i(e){let t=new Event(`vite:preloadError`,{cancelable:!0});if(t.payload=e,window.dispatchEvent(t),!t.defaultPrevented)throw e}return r.then(t=>{for(let e of t||[])e.status===`rejected`&&i(e.reason);return e().catch(i)})};function ou(e){let t;try{if(t=cu&&(self.URL||self.webkitURL).createObjectURL(cu),!t)throw``;let n=new Worker(t,{name:e?.name});return n.addEventListener(`error`,()=>{(self.URL||self.webkitURL).revokeObjectURL(t)}),n}catch{return new Worker(`data:text/javascript;charset=utf-8,`+encodeURIComponent(su),{name:e?.name})}}var su,cu,lu=t((()=>{su="(function(){let e=new TextEncoder;function t(e,t){return e>>>t|e<<32-t}let n=new Uint32Array([1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298]);function r(r){let i=typeof r==`string`?e.encode(r):new Uint8Array(r),a=i.length*8,o=Math.ceil((i.length+9)/64)*64,s=new Uint8Array(o);s.set(i),s[i.length]=128;let c=new DataView(s.buffer);c.setUint32(o-8,Math.floor(a/4294967296)),c.setUint32(o-4,a>>>0);let l=new Uint32Array([1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225]),u=/* @__PURE__ */ new Uint32Array(64);for(let e=0;e<o;e+=64){for(let t=0;t<16;t+=1)u[t]=c.getUint32(e+t*4);for(let e=16;e<64;e+=1){let n=u[e-15],r=u[e-2],i=t(n,7)^t(n,18)^n>>>3,a=t(r,17)^t(r,19)^r>>>10;u[e]=u[e-16]+i+u[e-7]+a>>>0}let[r,i,a,o,s,d,f,p]=l;for(let e=0;e<64;e+=1){let c=t(s,6)^t(s,11)^t(s,25),l=s&d^~s&f,m=p+c+l+n[e]+u[e]>>>0,h=(t(r,2)^t(r,13)^t(r,22))+(r&i^r&a^i&a)>>>0;p=f,f=d,d=s,s=o+m>>>0,o=a,a=i,i=r,r=m+h>>>0}l[0]=l[0]+r>>>0,l[1]=l[1]+i>>>0,l[2]=l[2]+a>>>0,l[3]=l[3]+o>>>0,l[4]=l[4]+s>>>0,l[5]=l[5]+d>>>0,l[6]=l[6]+f>>>0,l[7]=l[7]+p>>>0}let d=/* @__PURE__ */ new Uint8Array(32),f=new DataView(d.buffer);return l.forEach((e,t)=>f.setUint32(t*4,e)),d}function i(e,t){if(!Number.isInteger(t)||t<0||t>e.length*8)return!1;let n=Math.floor(t/8);for(let t=0;t<n;t+=1)if(e[t]!==0)return!1;let r=t%8;return r===0||!(e[n]&255<<8-r)}function a(e,t,n,a=1){return i(r(`v${a}:${e}:${t}`),n)}let o=/* @__PURE__ */ new Set;self.addEventListener(`message`,e=>{let t=e.data||{};if(t.type===`cancel`){o.add(t.requestId);return}let{requestId:n,nonce:r,difficultyBits:i,version:s,expiresAt:c}=t;try{for(let e=0;e<=2**53-1;e+=1){if(!(e&4095)){if(o.delete(n))return;if(Date.now()>=c-2e3){self.postMessage({requestId:n,code:`LOCAL_CHALLENGE_EXPIRED`});return}}if(a(r,e,i,s)){self.postMessage({requestId:n,counter:e});return}}self.postMessage({requestId:n,code:`COUNTER_EXHAUSTED`})}catch{self.postMessage({requestId:n,code:`POW_FAILED`})}})})();",cu=typeof self<`u`&&self.Blob&&new Blob([`(self.URL || self.webkitURL).revokeObjectURL(self.location.href);`,su],{type:`text/javascript;charset=utf-8`})})),uu=n({createGuardWorker:()=>du});function du(){return new ou}var fu=t((()=>{lu()})),pu=`/api/__guard/challenge`,mu=`/api/__guard/verify`,hu=`/api/__guard/status`,gu=`siatube-guard-challenge-v1`,_u=`siatube-guard-progress`,vu=/^[A-Za-z0-9_-]{22}$/,yu=null,bu=0,xu=class extends Error{constructor(e,{code:t=`GUARD_ERROR`,status:n=null,retryable:r=!1,cause:i}={}){super(e),this.name=t===`ABORTED`?`AbortError`:`GuardError`,this.code=t,this.status=Number.isFinite(n)?n:null,this.retryable=r,i!==void 0&&(this.cause=i)}};function Su(e,t){let n=e?.payload,r=typeof n?.code==`string`?n.code:t;return new xu(r===`RATE_LIMITED`?`アクセスが集中しています。しばらく待ってから再試行してください。`:`接続の認証に失敗しました。もう一度お試しください。`,{code:r,status:e?.status,retryable:r===`INTERNAL_GUARD_ERROR`})}function Cu(e){return new xu(`Request was aborted`,{code:`ABORTED`,cause:e?.reason})}function wu(e,t){return t?.aborted?Promise.reject(Cu(t)):new Promise((n,r)=>{let i=(e,n)=>{t?.removeEventListener?.(`abort`,o),e(n)},a=setTimeout(()=>i(n),Math.max(0,e)),o=()=>{clearTimeout(a),i(r,Cu(t))};t?.addEventListener?.(`abort`,o,{once:!0})})}function Tu(e){return new URL(e,El).toString()}function Eu(e,t){return Jl(e?.payload,t)}async function Du(e,t,n){let r;try{r=await e(t,{signal:n,cache:`no-store`})}catch(e){throw n?.aborted||e?.name===`AbortError`||e?.code===`ABORTED`?e:new xu(`接続の認証中に通信できませんでした。`,{code:typeof e?.code==`string`?e.code:`GUARD_NETWORK_ERROR`,status:e?.status,retryable:!1})}if(Eu(r),r.status===429&&r.payload?.code===`RATE_LIMITED`){let i=Number(r.payload.retryAfter);if(Number.isFinite(i)&&i>=0){ku(`rate-limited`,Math.ceil(i)),await wu(i*1e3+Math.floor(Math.random()*251),n);try{r=await e(t,{signal:n,cache:`no-store`})}catch(e){throw n?.aborted||e?.name===`AbortError`||e?.code===`ABORTED`?e:new xu(`接続の認証中に通信できませんでした。`,{code:typeof e?.code==`string`?e.code:`GUARD_NETWORK_ERROR`,status:e?.status,retryable:!1})}Eu(r)}}return r}function Ou(e){if(!e?.ok)throw Su(e,`CHALLENGE_FAILED`);let t=e.payload,n=Number(t?.expiresAt)*1e3;if(!t||t.version!==1||!Bl(t.sessionId)||Wl()?.sessionId!==t.sessionId||!vu.test(t.challengeId||``)||typeof t.nonce!=`string`||t.nonce.length===0||!Number.isInteger(t.difficultyBits)||t.difficultyBits<0||t.difficultyBits>256||!Number.isFinite(n)||n<=Date.now()+2e3)throw new xu(`接続の認証情報が正しくありません。`,{code:`INVALID_CHALLENGE`});return{...t,expiresAt:n}}function ku(e,t=null){try{typeof window<`u`&&typeof CustomEvent==`function`&&window.dispatchEvent(new CustomEvent(_u,{detail:{state:e,retryAfter:t}}))}catch{}}async function Au(e,t){for(let n=0;n<=2**53-1;n+=1){if(!(n&4095)){if(t?.aborted)throw Cu(t);if(Date.now()>=e.expiresAt-2e3)throw new xu(`Challenge expired before it could be solved`,{code:`LOCAL_CHALLENGE_EXPIRED`});await new Promise(e=>setTimeout(e,0))}if(Ml(e.nonce,n,e.difficultyBits,e.version))return n}throw new xu(`No valid proof could be found`,{code:`COUNTER_EXHAUSTED`})}async function ju(e,{signal:t,workerFactory:n}={}){if(t?.aborted)return Promise.reject(Cu(t));if(typeof Worker!=`function`)return Au(e,t);if(!n){let{createGuardWorker:e}=await au(async()=>{let{createGuardWorker:e}=await Promise.resolve().then(()=>(fu(),uu));return{createGuardWorker:e}},void 0,import.meta.url);n=e}if(t?.aborted)throw Cu(t);return new Promise((r,i)=>{let a=n(),o=`${Date.now().toString(36)}-${(bu+=1).toString(36)}`,s=!1,c=()=>{t?.removeEventListener?.(`abort`,u),a.removeEventListener?.(`message`,f),a.removeEventListener?.(`error`,d),a.terminate?.()},l=(e,t)=>{s||(s=!0,c(),e(t))},u=()=>{try{a.postMessage({type:`cancel`,requestId:o})}catch{}l(i,Cu(t))},d=e=>l(i,new xu(`Proof of work failed`,{code:`POW_FAILED`,cause:e})),f=e=>{e?.data?.requestId===o&&(Number.isSafeInteger(e.data.counter)&&e.data.counter>=0?l(r,e.data.counter):l(i,new xu(`Proof of work failed`,{code:e.data.code||`POW_FAILED`})))};t?.addEventListener?.(`abort`,u,{once:!0}),a.addEventListener(`message`,f),a.addEventListener(`error`,d),a.postMessage({requestId:o,nonce:e.nonce,difficultyBits:e.difficultyBits,version:e.version,expiresAt:e.expiresAt})})}async function Mu(e,t){let n=Wl();if(!n)return!1;let r=await Du(e,Xl(Tu(hu),n.sessionId),t);return Eu(r),r.ok&&r.payload?.verified===!0}async function Nu({send:e,signal:t,solve:n=ju}){for(let r=0;r<2;r+=1){if(t?.aborted)throw Cu(t);let i=Wl(),a=await Du(e,Xl(Tu(pu),i?.sessionId),t);Eu(a,{renew:!0});let o=Ou(a),s=Wl()?.sessionId,c=await n(o,{signal:t}),l=new URL(mu,El);l.searchParams.set(`guard_sid`,s),l.searchParams.set(`challenge_id`,o.challengeId),l.searchParams.set(`counter`,String(c));let u=await Du(e,l.toString(),t);if(Eu(u),u.ok&&u.payload?.ok===!0){let e=Number(u.payload.verifiedUntil)*1e3;if(!Bl(u.payload.sessionId)||!Number.isFinite(e)||e<=Date.now())throw new xu(`接続の認証結果が正しくありません。`,{code:`INVALID_VERIFY_RESPONSE`});Jl(u.payload);return}if(u.payload?.code!==`CHALLENGE_EXPIRED`||r===1)throw Su(u,`VERIFY_FAILED`)}}async function Pu(e){try{let t=globalThis.navigator?.locks;t&&typeof t.request==`function`?await t.request(gu,async()=>{await Mu(e.send,e.signal)||await Nu(e)}):await Nu(e)}finally{ku(`idle`)}}function Fu(e){return yu||(yu=Pu(e).finally(()=>{yu=null}),yu)}var Iu=`https://siatube.com`;function Lu(e){try{let t=new URL(e);return t.origin===Iu&&t.pathname.startsWith(`/api/`)}catch{return!1}}function Ru(e){return e?.status===403&&e?.payload?.code===`CHALLENGE_REQUIRED`}function zu(e){return Xl(e,Wl()?.sessionId)}async function Bu(e,{send:t,signal:n}){if(!Lu(e))return t(e,{signal:n});let r=await t(zu(e),{signal:n});return Jl(r?.payload),Ru(r)&&(await Fu({send:t,signal:n}),r=await t(zu(e),{signal:n}),Jl(r?.payload)),r}
export {Bu as requestStream};

// Resolve an existing session through the same validation and expiry checks
// as requestStream. A rate limit must never create or rotate an identity.
export function currentStreamUrl(url){
  if(!Lu(url)||!new URL(url).pathname.startsWith('/api/stream/'))throw Error('Invalid stream request');
  return zu(url);
}

// Start the bundled client's normal session setup independently of a video.
// The service remains authoritative when requestStream checks the session.
export async function preparePlayback(options){
  const ready=()=>Wl()?.verifiedUntil>Date.now()+15000;
  if(ready())return;
  if(yu)return yu;
  const check=async()=>{
    if(options.signal?.aborted)throw options.signal.reason;
    if(ready())return;
    if(Wl()){
      if(await Mu(options.send,options.signal))return;
    }else{
      const status=await Du(options.send,Tu(hu),options.signal);
      if(!status.ok)throw Error('Playback session unavailable');
      Eu(status);
      if(status.payload?.verified===true)return;
    }
    // The status above was checked inside the same lock as verification.
    // Reuse the bundled verifier without another lock or status round trip.
    await Nu(options);
  };
  const locks=globalThis.navigator?.locks;
  const work=()=>locks?.request?locks.request(gu,{signal:options.signal},check):check();
  yu=Promise.resolve().then(work).finally(()=>{yu=null;ku('idle')});
  return yu;
}

// MP4 selection and audio-clock synchronization from the same release.
function mg(e){return Array.isArray(e)?e:[]}function hg(e){return String(e||`ja`).replace(`_`,`-`).toLowerCase()}function gg(e,t){let n=hg(e),r=hg(t);return n===r||n.split(`-`)[0]===r.split(`-`)[0]}
function Og(e,t,n=``){let r=e?.value?.language||{},i=e?.key||r.code||``,a=Number(r.preference)||0;return n&&gg(i,n)&&(a+=2e3),r.isDefault&&(a+=1e3),r.isOriginal&&(a+=900),gg(i,t)&&(a+=700),gg(i,`ja`)&&(a+=500),i===`und`&&(a+=100),r.isDrc&&(a-=20),a}function kg(e,t=`ja`,n=``){let r=Object.entries(e||{}).map(([e,t])=>({key:e,value:t}));return r.sort((e,r)=>Og(r,t,n)-Og(e,t,n)),r[0]||null}function Ag(e,t,n,r){if(r)return`application/vnd.apple.mpegurl`;let i=String(e?.ext||e?.videoExt||e?.audioExt||``).toLowerCase(),a;a=t?i===`webm`?`video/webm`:`video/mp4`:i===`webm`?`audio/webm`:i===`mp3`?`audio/mpeg`:i===`aac`?`audio/aac`:`audio/mp4`;let o=[];return t&&e?.vcodec&&e.vcodec!==`none`&&o.push(e.vcodec),n&&e?.acodec&&e.acodec!==`none`&&o.push(e.acodec),o.length?`${a}; codecs="${o.join(`, `)}"`:a}function jg(e){if(!e||typeof e!=`object`)return null;let t=e.streamUrl||e.url||``;if(!t||e.hasDrm)return null;let n=!!e.isM3u8||String(e.protocol||``).startsWith(`m3u8`)||/mpegurl/i.test(e.mimeType||``)||/\.m3u8(?:[?#]|$)/i.test(t),r=e.mediaType!==`audio_only`&&(e.hasVideo??!!(e.mediaType===`muxed`||e.mediaType===`video_only`||e.vcodec&&e.vcodec!==`none`||e.width||e.height)),i=e.mediaType!==`video_only`&&(e.hasAudio??!!(e.acodec&&e.acodec!==`none`||e.mediaType===`audio_only`||e.mediaType===`muxed`||n));return{...e,url:t,itag:e.formatId||e.itag||``,hasVideo:r,hasAudio:i,isM3u8:n,resolution:e.resolution||(e.height?`0x${e.height}`:`audio only`),mimeType:e.mimeType||Ag(e,r,i,n)}}function Mg(e){let t=new Set;return e.filter(e=>!e?.url||t.has(e.url)?!1:(t.add(e.url),!0))}function Ng(e,t=`ja`){let n=kg(e?.streams?.audioByLanguage,t),r=n?.key||``,i=mg(kg(e?.m3u8?.byLanguage,t,r)?.value?.streams),a=i.length?i:mg(e?.m3u8?.list);return Mg([...mg(e?.streams?.muxed),...mg(e?.streams?.videoOnly),...mg(n?.value?.streams),...a].map(jg).filter(Boolean))}
function Ig(e){return{muxed:Mg(mg(e?.streams?.muxed).map(jg).filter(Boolean)),audio:Mg(Object.values(e?.streams?.audioByLanguage||{}).flatMap(e=>mg(e?.streams)).map(jg).filter(Boolean)),video:Mg(mg(e?.streams?.videoOnly).map(jg).filter(Boolean)),hls:Mg(mg(e?.m3u8?.list).map(jg).filter(Boolean))}}
function Ty(e){return(Array.isArray(e)?e:e?.sources?.length?e.sources:[e]).map(e=>typeof e==`string`?{url:e}:e).filter(e=>e?.url)}
function createMp4AudioMasterPlayback({
  video, audio, videoSources, audioSources, initialTime = 0, playbackRate = 1,
  onDrift = () => {}, onPlayError = () => {}, onPlaybackIntent = () => {},
}) {
  if (!video || !audio) return null;
  video.__syncPlaybackCleanup?.();
  audio.__syncPlaybackCleanup?.();
  video.pause();
  audio.pause();

  let disposed = false, wantsPlay = false, timer = null, generation = 0;
  let baseRate = Number(playbackRate) > 0 ? Number(playbackRate) : 1;
  let userSeeking = false, internalVideoSeek = null, audioTarget = null;
  let videoHeld = false, audioHeldForSeek = false, waitingForVideo = false;
  let audioClock = 0, audioAdvancedAt = performance.now();
  let lastForwardSync = -Infinity, lagSince = null;
  const pending = new Map(), internalPauses = new Map(), listeners = [];
  const now = () => performance.now();

  function listen(media, type, fn) {
    media.addEventListener(type, fn);
    listeners.push(() => media.removeEventListener(type, fn));
  }
  function setRate(media, rate) {
    if (Math.abs(Number(media.playbackRate) - rate) > 0.004) media.playbackRate = rate;
  }
  function resetVideoRate() { setRate(video, baseRate); lagSince = null; }
  function internalPause(media) {
    pending.delete(media);
    if (media.paused) return;
    internalPauses.set(media, (internalPauses.get(media) || 0) + 1);
    media.pause();
  }
  function pause() {
    const changed = wantsPlay;
    wantsPlay = false;
    generation++;
    clearTimeout(timer); timer = null;
    pending.clear();
    videoHeld = audioHeldForSeek = waitingForVideo = false;
    internalPause(video);
    internalPause(audio);
    resetVideoRate();
    if (changed) onPlaybackIntent(false);
  }
  function interrupted(error, media) {
    if (disposed || !wantsPlay) return;
    pause();
    onPlayError(error, media);
  }
  function start(media) {
    if (disposed || !wantsPlay || !media.paused || media.ended || pending.has(media)) return;
    const request = {}, epoch = generation;
    pending.set(media, request);
    const fail = error => {
      if (disposed || epoch !== generation || pending.get(media) !== request) return;
      pending.delete(media);
      // A browser interruption needs a fresh play gesture, not an automatic retry loop.
      interrupted(error?.name === "AbortError" ? {name:"NotAllowedError",message:"Playback interrupted"} : error, media);
    };
    try {
      Promise.resolve(media.play()).then(() => {
        if (pending.get(media) === request) pending.delete(media);
      }, fail);
    } catch (error) { fail(error); }
  }
  function holdVideo() {
    if (!wantsPlay || video.ended) return;
    videoHeld = true;
    resetVideoRate();
    internalPause(video);
  }
  function applyAudioTarget() {
    if (audioTarget === null || audio.readyState < 1 || audio.seeking) return;
    const target = Math.max(0, Number.isFinite(audio.duration) ? Math.min(audioTarget, audio.duration) : audioTarget);
    if (Math.abs(audio.currentTime - target) <= 0.02 && !audio.ended) { audioTarget = null; return; }
    try { audio.currentTime = target; audioTarget = null; } catch {}
  }
  function restoreInitialVideo() {
    if (!(initialTime > 0) || video.readyState < 1) return;
    const target = Math.max(0, Number.isFinite(video.duration) ? Math.min(initialTime, video.duration) : initialTime);
    initialTime = 0;
    try { internalVideoSeek = target; video.currentTime = target; } catch { internalVideoSeek = null; }
  }
  function resumeAudioAfterSeek() {
    if (disposed || !wantsPlay || userSeeking || audioTarget !== null || audio.seeking || !audioHeldForSeek || audio.readyState < 2) return;
    audioHeldForSeek = false;
    audioClock = audio.currentTime;
    audioAdvancedAt = now();
    start(audio);
  }
  function schedule() {
    if (disposed || !wantsPlay || timer !== null) return;
    timer = setTimeout(() => { timer = null; sample(); schedule(); }, 150);
  }
  function play() {
    if (disposed) return;
    if (wantsPlay) {
      // Native play events from an internal video resume must not seek/restart audio.
      if (videoHeld && !video.paused) internalPause(video);
      return;
    }
    wantsPlay = true;
    generation++;
    videoHeld = false;
    resetVideoRate();
    setRate(audio, baseRate);
    onPlaybackIntent(true);
    restoreInitialVideo();
    // A fresh gesture can replay an ended track; ordinary resumes preserve audio time.
    if (audio.ended && !video.ended) audioTarget = video.currentTime;
    applyAudioTarget();
    audioClock = audio.currentTime;
    audioAdvancedAt = now();
    // Prime both tracks during the gesture even if the new quality has not
    // loaded metadata yet. A later seeked event cannot grant playback permission.
    audioHeldForSeek = userSeeking;
    start(audio);
    if (wantsPlay) start(video);
    if (userSeeking && wantsPlay) holdVideo();
    schedule();
  }
  function bufferedAt(media, position) {
    try {
      for (let i = 0; i < media.buffered.length; i++) {
        if (media.buffered.start(i) <= position + 0.025 &&
            media.buffered.end(i) >= position + 0.10) return true;
      }
    } catch {}
    return false;
  }
  function sample() {
    if (disposed || !wantsPlay) return;
    if (userSeeking) return;
    restoreInitialVideo();
    applyAudioTarget();
    if (audioTarget !== null || audio.seeking || audioHeldForSeek) {
      // Keep the initial play request alive until the video has a frame.
      // Pausing an empty element can suspend its load on mobile browsers.
      if (video.readyState >= 2) holdVideo();
      resumeAudioAfterSeek();
      return;
    }
    if (audio.ended) { pause(); return; }
    // When the first frame stalls, the audio may finish before the video
    // even has metadata. Keep both clocks near the same playback position.
    if (waitingForVideo) {
      if (video.readyState < 2 || video.seeking) return;
      waitingForVideo = false;
      audioAdvancedAt = now();
      start(audio);
    } else if (!videoHeld && !video.ended && video.readyState < 2 &&
               audio.currentTime > video.currentTime + 0.25) {
      waitingForVideo = true;
      internalPause(audio);
      return;
    }
    // Only native video user pause is a user command. An unexpected audio pause
    // is an interruption and must not silently leave the video playing.
    if (audio.paused && !pending.has(audio)) {
      interrupted({name:"NotAllowedError",message:"Audio playback interrupted"}, audio);
      return;
    }
    if (video.paused && !videoHeld && !video.ended && !pending.has(video)) { pause(); return; }
    const t = now(), a = Number(audio.currentTime), v = Number(video.currentTime);
    if (!Number.isFinite(a) || !Number.isFinite(v)) return;
    if (Math.abs(a - audioClock) > 0.005) { audioClock = a; audioAdvancedAt = t; }
    const diff = v - a;
    onDrift(diff);
    const audioFlowing = !audio.paused && audio.readyState >= 2 && !audio.seeking &&
      t - audioAdvancedAt < 500;
    if (!audioFlowing) {
      // Let native audio buffering recover on its own. Never pause it because
      // the video is waiting, and never let video run far into silence.
      if (diff > 0.30 && t - audioAdvancedAt >= 350) holdVideo();
      return;
    }
    if (videoHeld) {
      // One held video resumes only after audio catches up; no repeated play calls.
      if (diff > 0.18 || video.seeking || video.readyState < 2) return;
      videoHeld = false;
      start(video);
      return;
    }
    if (video.ended || video.seeking || video.paused || video.readyState < 2) return;
    if (diff > 1.0) { holdVideo(); return; }
    if (diff < -0.8) {
      lagSince ??= t;
      if (t - lagSince >= 450 && t - lastForwardSync >= 3000 && bufferedAt(video, a)) {
        // Strictly forward catch-up of the silent video only, in buffered data.
        try { internalVideoSeek = a; video.currentTime = a; lastForwardSync = t; } catch { internalVideoSeek = null; }
        resetVideoRate();
        return;
      }
    } else lagSince = null;
    // Keep audio pitch, rate and position untouched by every automatic drift sample.
    const adjustment = Math.abs(diff) <= 0.12 ? 0 : Math.max(-0.04, Math.min(0.04, -diff * 0.20));
    setRate(video, baseRate * (1 + adjustment));
  }

  // Align the first decoded samples before either track builds a lead.
  // Issue both play requests in the gesture, then wake the held side on
  // readiness rather than waiting for the periodic drift check.
  let starting = true;
  function startTogether(event) {
    if (!wantsPlay || disposed || userSeeking || audioHeldForSeek ||
        audioTarget !== null || audio.seeking || video.seeking) return;
    if (audio.readyState >= 2 && video.readyState >= 2) {
      starting = false;
      if (waitingForVideo || videoHeld) sample();
    } else if (starting && event.type === "playing" && video.readyState < 2 && audio.readyState >= 2 && !audio.paused) {
      waitingForVideo = true;
      internalPause(audio);
    } else if (starting && event.type === "playing" && audio.readyState < 2 && video.readyState >= 2 && !video.paused) {
      holdVideo();
    }
  }
  for (const media of [video, audio]) {
    listen(media, "playing", startTogether);
    listen(media, "canplay", startTogether);
    listen(media, "loadeddata", startTogether);
  }
  listen(video, "play", () => { if (!video.paused) play(); });
  for (const media of [video, audio]) {
    listen(media, "pause", () => {
      const count = internalPauses.get(media) || 0;
      if (count) { internalPauses.set(media, count - 1); return; }
      if (!wantsPlay || !media.paused || media.ended) return;
      if (media === audio && !userSeeking && !audioHeldForSeek) {
        interrupted({name:"NotAllowedError",message:"Audio playback interrupted"}, audio);
      } else if (media === video && !videoHeld) pause();
    });
    listen(media, "error", () => { if (wantsPlay) pause(); });
  }
  listen(video, "loadedmetadata", restoreInitialVideo);
  listen(video, "seeking", () => {
    if (internalVideoSeek !== null && Math.abs(video.currentTime - internalVideoSeek) < 0.15) return;
    internalVideoSeek = null;
    initialTime = 0;
    waitingForVideo = false;
    userSeeking = true;
    audioTarget = null;
    audioHeldForSeek = true;
    internalPause(audio);
    resetVideoRate();
  });
  listen(video, "seeked", () => {
    if (internalVideoSeek !== null) {
      const internal = Math.abs(video.currentTime - internalVideoSeek) < 0.15;
      internalVideoSeek = null;
      if (internal && !userSeeking) return;
    }
    if (!userSeeking) return;
    userSeeking = false;
    audioTarget = video.currentTime;
    applyAudioTarget();
    if (wantsPlay) { holdVideo(); resumeAudioAfterSeek(); }
    else audioHeldForSeek = false;
  });
  for (const type of ["loadedmetadata", "seeked", "canplay"]) {
    listen(audio, type, () => { applyAudioTarget(); resumeAudioAfterSeek(); });
  }
  listen(video, "volumechange", () => { audio.volume = video.volume; audio.muted = video.muted; });
  // The audio track, not a prematurely ended silent video, completes a song.
  listen(audio, "ended", () => { if (audio.ended) pause(); });

  function dispose() {
    if (disposed) return;
    disposed = true;
    listeners.forEach(remove => remove());
    pause();
    for (const media of [video, audio]) if (media.__syncPlaybackCleanup === dispose) delete media.__syncPlaybackCleanup;
  }
  video.__syncPlaybackCleanup = audio.__syncPlaybackCleanup = dispose;
  audio.autoplay = false; audio.loop = false;
  audio.volume = video.volume; audio.muted = video.muted;
  setRate(audio, baseRate); setRate(video, baseRate);
  if (initialTime > 0) audioTarget = initialTime;
  // One source per attempt. Direct src lets Safari report a failed media load
  // on the element itself, including when metadata loading is deferred.
  // A replacement pair can already have both tracks buffered. Assigning
  // even the identical src would discard that buffer and restart the transfer.
  for (const [media, sources] of [[video, videoSources], [audio, audioSources]]) {
    const url = Ty(sources)[0].url;
    if (media.getAttribute?.("src") !== url || media.error) media.src = url;
  }
  return { play, pause, dispose, get wantsPlay() { return wantsPlay; },
    setPlaybackRate(rate) { if (Number.isFinite(rate) && rate > 0) { baseRate = rate; setRate(audio, rate); resetVideoRate(); } } };
}
// LINK BASE accepts only direct, unexpired MP4 media from the video CDN.
// Filter before ranking so manifest URLs cannot exhaust the candidate slots.
function usableMedia(item) {
  if (!item || item.isM3u8 || item.hasDrm) return false;
  try {
    const u = new URL(item.url);
    const expires = u.searchParams.get("expire");
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      /(^|\.)googlevideo\.com$/.test(u.hostname) && u.hostname !== "manifest.googlevideo.com" &&
      (!expires || Number(expires) * 1000 > Date.now());
  } catch { return false; }
}

function selectMp4PlaybackCandidates(data, quality = "360p", locale = "ja") {
  const {muxed, video, audio, hls} = Ig(data);
  const height = item => {
    // Portrait 720p is 720 x 1280. Match the shorter side.
    if (Number(item.height) > 0) return Number(item.width)>0 ? Math.min(+item.width,+item.height) : +item.height;
    const dimensions=String(item.resolution||'').match(/^(\d+)\s*[x×]\s*(\d+)$/i);
    if(dimensions&&+dimensions[1]>0&&+dimensions[2]>0)return Math.min(+dimensions[1],+dimensions[2]);
    for (const value of [item.resolution, item.formatNote, item.qualityLabel, item.height]) {
      const match = String(value || "").trim().match(/^(?:\d+\s*[x×]\s*)?(\d+)(?:p(?:\d{2,3})?)?(?:\s+HDR)?$/i);
      if (match) return Number(match[1]);
    }
    return 0;
  };
  const mp4 = item => usableMedia(item) && item.hasVideo &&
    (/^mp4$/i.test(item.ext || item.videoExt || "") || /^video\/mp4(?:;|$)/i.test(item.mimeType || ""));
  const probe = typeof document !== "undefined" && document.createElement("video");
  const videoScore = item => (probe && probe.canPlayType(item.mimeType) ? 2 : 0) +
    (/avc1|h264/i.test(item.vcodec || item.mimeType || "") ? 1 : 0);
  const audioScore = item => /^(?:m4a|mp4|aac)$/i.test(item.ext || item.audioExt || "") ||
    /^audio\/(?:mp4|aac)(?:;|$)/i.test(item.mimeType || "") ? 2 : /^audio\/mpeg(?:;|$)/i.test(item.mimeType || "") ? 1 : 0;
  // Some catalogs group tracks by delivery method. Classify HD tracks by
  // their actual media flags, even when they arrived in another list.
  const pictures = Mg([...video,...muxed]);
  const videos = pictures.filter(item => mp4(item) && !item.hasAudio)
    .sort((a,b) => videoScore(b)-videoScore(a));
  const playableAudio = items => items.filter(item =>
    usableMedia(item) && item.hasAudio && !item.hasVideo &&
    /^audio\/(?:mp4|aac|mpeg|webm)(?:;|$)/i.test(item.mimeType || "")
  ).sort((a,b) => audioScore(b)-audioScore(a) ||
    (Number(b.abr) || Number(b.bitrate) || 0)-(Number(a.abr) || Number(a.bitrate) || 0));
  // Prefer the selected language. A language group containing only expired
  // URLs or manifests must not hide an otherwise usable original audio track.
  const preferred = playableAudio(Ng(data, locale));
  // A language with only WebM audio should not crowd out every AAC track on Safari.
  const audios = preferred.length ? preferred : playableAudio(audio);
  const compatible = playableAudio(audio).find(item => audioScore(item) === 2);
  if (compatible && !audios.slice(0,2).some(item => audioScore(item) === 2)) {
    audios.splice(probe && !probe.canPlayType(audios[0].mimeType) ? 0 : 1, 0, compatible);
  }
  const joined = Mg([...muxed,...video]).filter(item => mp4(item) && item.hasAudio);
  const candidates = [];
  function append(n) {
    for (const item of joined.filter(item => height(item) === n)) candidates.push({...item,height:n});
    const canPlayHls = n === 720 && probe && probe.canPlayType("application/vnd.apple.mpegurl");
    const hdTracks=videos.filter(item => height(item) === n);
    const sounds=audios.filter((item,index,list)=>list.findIndex(other=>other.url===item.url)===index);
    for (const track of hdTracks) {
      for (const audio of sounds) {
        if (track.url !== audio.url) candidates.push({...track,audioUrl:audio.url,height:n});
      }
    }
    // Keep native HLS as a fallback after MP4.
    if (canPlayHls) {
      const seen = new Set();
      for (const item of [...muxed,...hls,...video,...Ng(data,locale).filter(track=>track.isM3u8)].sort((a,b) => Number(b.hasAudio)-Number(a.hasAudio))) {
        if (!item.isM3u8 || height(item) !== n || seen.has(item.url)) continue;
        let u;
        try { u=new URL(item.url); } catch { continue; }
        if (u.origin !== "https://manifest.googlevideo.com" || u.username || u.password ||
            !u.pathname.startsWith("/api/manifest/hls_")) continue;
        seen.add(item.url);
        // A video-only playlist cannot serve as a combined stream.
        if (item.hasAudio) candidates.push({...item, nativeHls:true, height:n});
        else if (item.hasVideo) for (const audio of sounds) {
          if(audio.url!==item.url)candidates.push({...item,audioUrl:audio.url,nativeHls:true,height:n});
        }
      }
    }
    if(n===720){
      // A muxed MP4 can supply the audio element when standalone audio is unavailable.
      // Its lower-resolution picture is never rendered.
      const sound=joined.filter(item=>height(item)>0&&height(item)<720)
        .sort((a,b)=>height(a)-height(b))[0];
      if(sound)for(const track of hdTracks){
        if(track.url!==sound.url)candidates.push({...track,audioUrl:sound.url,height:n,muxedAudio:true});
      }
      // Keep MP4 first. Use an alternate video-only WebM only when the
      // browser supports its codec. It cannot become a saved MP4 file.
      if(probe)for(const track of pictures){
        if(height(track)!==720||!track.hasVideo||track.hasAudio||!usableMedia(track)||
           !/^video\/webm(?:;|$)/i.test(track.mimeType)||!probe.canPlayType(track.mimeType))continue;
        for(const audio of [...sounds,...(sound?[sound]:[])]){
          if(track.url!==audio.url)candidates.push({...track,height:n,webm:true,audioUrl:audio.url,muxedAudio:audio===sound});
        }
      }
    }
  }
  if (quality !== "360p") append(720);
  if (quality !== "720p") {
    append(360);
    if (!candidates.length) {
      const low = [...joined,...videos].map(height).filter(n => n > 0 && n < 360);
      for (const n of new Set(low.sort((a,b) => b-a))) append(n);
    }
  }
  return candidates;
}

export {selectMp4PlaybackCandidates,createMp4AudioMasterPlayback};
