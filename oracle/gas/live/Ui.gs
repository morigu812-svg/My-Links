// Native HTML Service UI. Application data goes through the original GAS gates
// and oracleCoreRpc_; no external application frame or browser signing secret.
const ORACLE_MAIN_UI_COMMIT_ = 'cc65cb07e5c8ddf27a3a6ae7ccf14e0bd99fab37';
const ORACLE_ADMIN_UI_COMMIT_ = 'ccb352d00f6c776283a520f5b2a52f6beecc52de';
const ORACLE_UI_ASSETS_ = 'https://my-links-phdf.onrender.com/';
var oracleUiRequestCache_ = {};

function oracleMainDoGet_(e) {
  const pages = {index:'index.html',admin:'admin.html',audit:'admin-audit.html',memos:'memos.html'};
  const page = String(e && e.parameter && e.parameter.page || 'index');
  if (!Object.prototype.hasOwnProperty.call(pages,page)) throw Error('Unknown page');
  // Never quietly present Sheets/demo storage as an active Oracle deployment.
  if (!oracleCoreEnabled_() || PropertiesService.getScriptProperties().getProperty('ORACLE_SETUP_IN_PROGRESS')==='1') {
    return HtmlService.createHtmlOutput('<h1>LINK BASE</h1><p>GASとOracle APIの接続設定が未完了です。</p>')
      .setTitle('LINK BASE').addMetaTag('viewport','width=device-width, initial-scale=1');
  }
  const html = oracleBuildMainHtml_(pages[page],ScriptApp.getService().getUrl());
  return HtmlService.createHtmlOutput(html).setTitle('LINK BASE')
    .addMetaTag('viewport','width=device-width, initial-scale=1');
}

function oracleUiFetch_(path) {
  if (!/^[a-zA-Z0-9_.-]+\.(html|css|js)$/.test(path)) throw Error('Invalid UI asset');
  if (Object.prototype.hasOwnProperty.call(oracleUiRequestCache_,path)) return oracleUiRequestCache_[path];
  const url = 'https://raw.githubusercontent.com/morigu812-svg/My-Links/' + (path==='admin-page.js'?ORACLE_ADMIN_UI_COMMIT_:ORACLE_MAIN_UI_COMMIT_) + '/' + path;
  const response = UrlFetchApp.fetch(url,{followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true});
  if (response.getResponseCode() !== 200) throw Error('UI asset unavailable: '+path);
  return oracleUiRequestCache_[path] = response.getContentText('UTF-8');
}

function oracleNativeTransport_(source, filename) {
  const spec = {
    'index-page.js':['readyResolve','item.resolve(value);','item.reject(error);'],
    'admin-page.js':['markReady','item.resolve(value);','item.reject(error);'],
    'memos-page.js':['readyResolve','item.resolve(value);','item.reject(error);'],
    'admin-audit.js':['bridgeReadyResolve','clearTimeout(item.timer);item.resolve(value);','clearTimeout(item.timer);item.reject(error);']
  }[filename];
  if (!spec) return source;
  const pattern = /frame\.src\s*=\s*GAS_URL\s*\+\s*['"]\?mode=bridge['"]\s*;/g;
  if ((source.match(pattern)||[]).length !== 1) throw Error('UI transport changed: '+filename);
  const init = 'bridgeOrigin=location.origin;bridgeWindow={postMessage:function(message){' +
    'const item=pending.get(message.id);if(!item)return;' +
    'try{const runner=google.script.run.withSuccessHandler(function(value){pending.delete(message.id);'+spec[1]+'})' +
    '.withFailureHandler(function(failure){pending.delete(message.id);const error=new Error(failure&&failure.message||"通信に失敗しました");'+spec[2]+'});' +
    'if(!/^[A-Za-z][A-Za-z0-9]*$/.test(message.method))throw Error("Invalid method");' +
    'runner[message.method].apply(runner,message.args);' +
    '}catch(error){pending.delete(message.id);'+spec[2]+'}}};'+spec[0]+'();';
  // Retain admin token injection, request deduplication, expiry, timeouts and
  // visitor warning handling around the transport, unchanged from main.
  source = source.replace(pattern,'{'+init+'}');
  return source;
}

function oracleBuildMainHtml_(filename,serviceUrl) {
  if (!/^https:\/\/script\.google\.com\//.test(serviceUrl)) throw Error('Deploy as a GAS web application');
  let html = oracleUiFetch_(filename);
  if (!/<\/html>/i.test(html)) throw Error('Invalid main UI');
  // Fetch the fixed, main-commit JS/CSS assets in one bounded batch, not one
  // sequential UrlFetch per file. No caller-provided URL is accepted.
  const paths = Array.from(new Set(Array.from(html.matchAll(/(?:src|href)=["']\.\/([a-zA-Z0-9_.-]+\.(?:js|css))(?:\?[^"']*)?["']/g),m=>m[1])))
    .filter(path=>!Object.prototype.hasOwnProperty.call(oracleUiRequestCache_,path));
  if (paths.length>150) throw Error('Unexpected UI asset count');
  if (paths.length) {
    const responses = UrlFetchApp.fetchAll(paths.map(path=>({url:'https://raw.githubusercontent.com/morigu812-svg/My-Links/'+(path==='admin-page.js'?ORACLE_ADMIN_UI_COMMIT_:ORACLE_MAIN_UI_COMMIT_)+'/'+path,
      followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true})));
    responses.forEach((response,i)=>{
      if (response.getResponseCode()!==200) throw Error('UI asset unavailable: '+paths[i]);
      oracleUiRequestCache_[paths[i]]=response.getContentText('UTF-8');
    });
  }
  html = html.replace(/<head([^>]*)>/i,'<head$1><base href="'+ORACLE_UI_ASSETS_+'" target="_top">');
  html = html.replace(/<script\b([^>]*?)\bsrc=["']\.\/([^"'?]+\.js)(?:\?[^"']*)?["']([^>]*)>\s*<\/script>/gi,
    function(_,before,path,after) {
      const js = oracleAppearanceScript_(oracleNativeTransport_(oracleUiFetch_(path),path).replace(/document\.currentScript\.src/g,'document.baseURI'),path);
      // Inlined deferred scripts still run after the DOM is available.
      return '<script'+before.replace(/\b(?:defer|async)\b/g,'')+after.replace(/\b(?:defer|async)\b/g,'')+'>' +
        (/\b(?:defer|async)\b/.test(before+after)?'document.addEventListener("DOMContentLoaded",function(){\n'+js+'\n});':js)
        .replace(/<\/script/gi,'<\\/script')+'</script>';
    });
  html = html.replace(/<link\b[^>]*href=["']\.\/([^"'?]+\.css)(?:\?[^"']*)?["'][^>]*>/gi,
    function(_,path){return '<style>'+oracleUiFetch_(path).replace(/<\/style/gi,'<\\/style')+'</style>';});
  const pages = {'index.html':'index','admin.html':'admin','admin-audit.html':'audit','memos.html':'memos'};
  html = html.replace(/\.\/(index\.html|admin\.html|admin-audit\.html|memos\.html)(\?)?/g,
    function(_,path,query){return serviceUrl+'?page='+pages[path]+(query?'&':'');});
  html = html.replace(/href=(["'])(index\.html|admin\.html|admin-audit\.html|memos\.html)(\?[^"']*)?\1/g,
    function(_,quote,path,query){return 'href='+quote+serviceUrl+'?page='+pages[path]+(query?'&'+query.slice(1):'')+quote;});
  // Only thumbnail, font, music and game assets keep their existing host.
  // The main application is HTML served by GAS, never an external app frame.
  html = html.replace(/<iframe\b[^>]*id=["']gasBridge["'][^>]*>\s*<\/iframe>/gi,'<span id="gasBridge" hidden></span>');
  return oracleFinalizeHtml_(html,serviceUrl);
}

function oracleAppearanceScript_(source,filename) {
  if(filename!=='display-mode.js')return source;
  const shim='(()=>{const keys=["linkBaseDisplayModeV2","linkBaseWallpaperV1","linkBaseSeasonEffectsV1"];const prefix="linkBaseGasAppearance:";window.LinkBaseAppearanceStorage={get cookie(){let legacy="";try{legacy=document.cookie;}catch(_){}const saved=[];for(const key of keys){try{const value=localStorage.getItem(prefix+key);if(value!==null)saved.push(key+"="+value);}catch(_){}}return saved.concat(legacy).join(";");},set cookie(value){const pair=String(value).split(";")[0];const pos=pair.indexOf("=");const key=pair.slice(0,pos);const setting=pair.slice(pos+1);if(!keys.includes(key)||!/^[a-z]+$/.test(setting))return;try{localStorage.setItem(prefix+key,setting);}catch(_){}try{document.cookie=value;}catch(_){}}};})();\n';
  return shim+source.replace(/\bdocument\.cookie\b/g,'window.LinkBaseAppearanceStorage.cookie');
}

function oracleFinalizeHtml_(html,serviceUrl) {
  const publicUrl=JSON.stringify(serviceUrl+'?page=index');
  html=html.split("var url=location.href.split('#')[0].split('?')[0];").join('var url='+publicUrl+';')
    .split("function shareUrl(){return location.href.split('#')[0];}").join('function shareUrl(){return '+publicUrl+';}');
  const qr=oracleUiFetch_('ui-qrcode.js').replace(/<\/script/gi,'<\\/script');
  return html.replace(/<\/body>/i,function(){return '<script>'+qr+'</script></body>';});
}
