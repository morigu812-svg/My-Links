/* LINK BASE Service Worker
 * 方針：
 * - 同一オリジンの静的ファイル（HTML / アイコン / manifest）は cache-first。
 *   オフラインでも直近の画面が開ける。初回はオンラインで取得してキャッシュする。
 * - Google Apps Scriptへの通信はネットワークのみ。認証された応答は保存しない。
 * - キャッシュ名にバージョンを付け、activate 時に古いキャッシュを削除する。
 * - skipWaiting / clients.claim は、更新を次の訪問まで待たせず即座に反映するために使う。
 *   ただし update はデプロイ直後に一度だけ起きる想定。頻繁な更新はしないこと。
 */
'use strict';

var CACHE_VERSION = 'link-base-main-youtube6-browser9';
var STATIC_CACHE = 'link-core-static-' + CACHE_VERSION;

/* アプリの殻。相対パスなので、GitHub Pages のプロジェクトサイト
   （例：https://<user>.github.io/My-Links/）でもカスタムドメインでも動く。 */
var STATIC_ASSETS = [
 './focus.css?v=1',
 './visit-duration.js?v=recovery1',
 './sidebar-customize.js?v=admin-groups1',
 './link-card-click.js?v=1',
 './admin-ux.css?v=1',
 './admin-browser-access.js?v=desk1',
 './staff-desk.js?v=browse1',
 './staff-desk.css?v=1',
 './broadcasts.js?v=traffic1',
 './admin-audit.js?v=desk1',
 './admin-audit.css?v=desk1',
 './admin-audit-shell.css?v=2',
 './admin-activity.js?v=2',
 './page-back.js?v=1',
 './view-history.js?v=6',
 './view-history.css?v=5',
 './improvement-requests.js?v=1',
 './improvement-requests.css?v=1',
 './startup-features.js?v=startup-fix1',
 './right-site-panel.css?v=22',
 './right-site-panel.js?v=9',
 './right-sidebar-usage.js?v=2',
 './sidebar-resize.js?v=4',
 './site-refresh.js?v=1',
 './thumbnail-editor.js?v=720',
 './thumbnail-editor.css?v=1',
 './ui-admin-auth.css?v=auth-clean1',
 './ui-admin-directory-history.css?v=profile5',
 './ui-admin-finder-chat.css?v=5',
 './ui-admin-guide-share.css?v=2',
 './ui-admin-history-card.css?v=1',
 './ui-admin-mobile.css?v=1',
 './ui-admin-navigation-final.css?v=scroll1',
 './ui-admin-settings.css?v=youtube6',
 './ui-admin-terms.css?v=1',
 './ui-mobile-sidebar.js?v=4',
 './ui-page-guide.js?v=2',
 './ui-qrcode.js?v=1',
 './ui-qrcode-loader.js?v=1',
 './ui-viewport.js?v=1',
 './ui-visitor-chat-and-status.css?v=2',
 './ui-visitor-finder.css?v=4',
 './ui-visitor-glass-final.css?v=combined-v89',
 './ui-visitor-guide.css?v=1',
 './ui-visitor-mobile.css?v=1',
 './ui-visitor-share.css?v=1',
 './ui-visitor-terms.css?v=1',
 './display-mode.css?v=21',
 './virtual/games-library.css?v=4',
 './ui-interaction.css?v=scroll3',
 './toolbar-search.js?v=power-idle1',
 './assets/liquid-glass-wallpaper.svg?v=3',
 './assets/wallpapers/aurora.svg?v=1',
 './assets/wallpapers/amethyst.svg?v=1',
 './assets/wallpapers/sunset.svg?v=1',
 './assets/wallpapers/forest.svg?v=1',
 './assets/wallpapers/ice.svg?v=1',
 './assets/wallpapers/rose.svg?v=1',
 './assets/wallpapers/midnight.svg?v=1',
 './assets/wallpapers/lagoon.svg?v=1',
 './assets/wallpapers/dune.svg?v=1',
 './display-mode.js?v=bright1',
 './admin-navigation.css?v=2',
 './audio/bgm/now-playing-square.jpg',
 './buttons.css?v=10',
 './admin-page.css?v=inline-pencil1',
 './admin-page.js?v=youtube6',
 './html-source.js?v=3',
 './source-documents.js?v=3',
 './source-css.js?v=4',
 './browser-page.js?v=7',
 './browser-youtube.js?v=12',
 './browser-youtube-tools.js?v=1',
 './browser-mp4-client.js?v=9',
 './login-support.js?v=1',
 './login-support.css?v=3',
 './chat-device-notifications.js?v=7',
 './chat-device-notifications.css?v=3',
 './index-page.css?v=4',
 './index-page.js?v=traffic1',
 './memos-page.css?v=3',
 './memos-page.js?v=navall3',
 './chat-html.js?v=1',
 './chat-html.css?v=1',
 './visitor-direct-chat.js?v=split1',
 './visitor-direct-chat.css?v=review1',
  './visitor-main-panels.js?v=navall1',
  './broadcasts.css?v=6',
  './virtual/arcade/core.mjs',
  './virtual/arcade/common-ranking.html',
  './virtual/arcade/common-ranking.mjs',
  './virtual/arcade/gas-ranking.mjs',
  './virtual/arcade/fullscreen.mjs',
  './virtual/arcade/catalog.mjs',
  './virtual/entry-guard.js?v=traffic1',
  './virtual/visitor-downtime.js?v=3',
  './virtual/arcade/app.mjs?v=partner19',
  './virtual/arcade/partner-catalog.mjs?v=1',
  './virtual/arcade/assets/partner-game.svg',
  './virtual/arcade/entrance-scenes-a.mjs?v=1',
  './virtual/arcade/entrance-scenes-b.mjs?v=1',
  './virtual/arcade/original-routes.mjs?v=1',
      './virtual/arcade/world-ranking.mjs?v=1',
  './virtual/arcade/original-score.js?v=4',
  './virtual/arcade/original-host.mjs?v=8',
  './virtual/game-input.js?v=4',
  './virtual/game-interaction.js?v=2',
  './virtual/race/index.html',
  './virtual/race/game.js?v=16',
  './virtual/factory/index.html',
  './virtual/factory/quarry.html',
  './virtual/factory/quarry-game.js?v=5',
  './virtual/factory/quarry-game.js?v=batch1',
  './virtual/factory/quarry.css?v=3',
  './virtual/factory/flow-foundry.html',
  './virtual/factory/game.js?v=3',
  './virtual/factory/quarry-state.js?v=3',
  './virtual/factory/state.js?v=2',
  './virtual/arcade/original-progress.js?v=2',
  './virtual/arcade/games/board-games/board-3d.css?v=2',
  './virtual/arcade/games/board-games/board-effects.js?v=1',
  './virtual/arcade/games/board-games/cpu-client.js?v=ranked2',
  './virtual/arcade/games/board-games/cpu-worker.js?v=ranked1',
  './virtual/arcade/games/board-games/chess.js',
  './virtual/arcade/games/suika/matter.min.js',
  './virtual/arcade/games/2048/index.html',
  './virtual/arcade/games/block-blast/index.html',
  './virtual/arcade/games/board-games/index.html',
  './virtual/arcade/games/floppy-bird/index.html',
  './virtual/arcade/games/floppy2048/index.html',
  './virtual/arcade/games/garden-gnome/index.html',
  './virtual/arcade/games/pacman/index.html',
  './virtual/arcade/games/suika/index.html',
  './virtual/arcade/games/tetris/index.html',
  './virtual/index.html',
  './virtual/visitor.html',
  './virtual/arcade/index.html',
  './virtual/arcade/style.css?v=native2',
  './virtual/arcade/rankings.mjs?v=2',
  './virtual/arcade/hub.mjs?v=3',
  './virtual/arcade/last-game.mjs',
  './admin-visitor-session.js?v=1',
  './blocked-links.js?v=1',
  './chat-links.js?v=saved1',
  './chat-links.css?v=saved1',
  './sidebar-layout.js?v=2',
  './sidebar-customize.js?v=settings-pages1',
  './sidebar-customize.css?v=5',
  './sidebar-layout.css?v=2',
  './site-thumbnails.js?v=thumb720-cards3',
  './site-thumbnails.css?v=6',
  './log-dashboard.js?v=profile-actions1',
  './log-dashboard.css?v=sidebar-usage2',
  './mobile-layout.css?v=2',
  './mobile-layout.js?v=1',
  './filter-access.js?v=10',
  './filter-access.css?v=9',
  './',
  './index.html',
  './admin.html',
  './ai.html',
  './ai-launcher.js',
  './chat-screenshot.js?v=clipboard1',
  './chat-realtime.js?v=recovery1',
  './chat-reply.js?v=links1',
  './chat-reply.css?v=2',
  './chat-preview.js?v=chunks1',
  './chat-preview.css',
  './visitor-direct-chat.js',
  './visitor-direct-chat.css?v=split1',
  './linkcore-knowledge.js',
  './memos.html',
  './bridge.html',
  './manifest.webmanifest',
  './link-core-icon.svg',
  './favicon.png',
  './chat-enter-submit.js?v=1',
  './apple-touch-icon.png'
];

// Only the small app shells are prefetched; games and artwork cache on use.
var INSTALL_ASSETS = ['./focus.css?v=1', './', './index.html', './admin.html', './manifest.webmanifest', './link-core-icon.svg', './apple-touch-icon.png', './favicon.png'];
var STATIC_URLS = new Set(STATIC_ASSETS.map(function(asset) { return new URL(asset,self.location.href).href; }));

function isGasUrl(url) {
  return url.hostname === 'script.google.com' ||
    url.hostname === 'script.googleusercontent.com' ||
    url.hostname.endsWith('.googleusercontent.com');
}

function isStaticAsset(request) {
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  /* 同一オリジンの GET だけを対象にする。 */
  if (request.method !== 'GET') return false;
  /* 静的ファイルの一覧に含まれるもの、または同一オリジンの HTML / 画像 / CSS / JS。 */
  var path = url.pathname;
  return STATIC_URLS.has(url.href) || /\.(?:html|css|mjs|js|svg|png|jpg|jpeg|webp|ico|webmanifest|json)$/.test(path);
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(function (cache) {
      /* 一部が失敗してもインストール自体は止めない（addAll は1件でも失敗すると全滅するため）。 */
      var next=0;
      async function fill() {
        while(next<INSTALL_ASSETS.length) {
          var asset=INSTALL_ASSETS[next++];
          try { await cache.add(asset); } catch (_) { /* One unavailable shell must not block installation. */ }
        }
      }
      return Promise.all([fill(),fill()]);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    var keys=await caches.keys(),current=await caches.open(STATIC_CACHE);
    // Refresh browser frame styles for desktop tabs and the mobile address bar, tab overview and menus (revision 2).
    if(current.delete)for(const asset of ['./browser-youtube.js?v=12','./ui-admin-settings.css?v=youtube6','./admin-page.js?v=youtube6']){
      await current.delete(new URL(asset,self.location.href).href);
    }
    var thumbsPath=new URL('./assets/site-thumbnails/',self.registration.scope).pathname;
    for(var key of keys){
      if(key.indexOf('link-core-static-')!==0||key===STATIC_CACHE)continue;
      try{
        var previous=await caches.open(key);
        // A query version may be reused by a later deployment. Only thumbnail
        // URLs are content-unique; code must be fetched again on SW upgrades.
        for(var request of await previous.keys()){
          var url=new URL(request.url);
          if(url.origin!==self.location.origin||!url.pathname.startsWith(thumbsPath))continue;
          if(await current.match(request))continue;
          var response=await previous.match(request);
          if(usableStaticResponse(response,url))await current.put(request,response);
        }
      }catch(_){/* A full local cache must not prevent an update. */}
    }
    // WebLLM and other applications own their caches; only LINK BASE's old
    // cache generations are removed after reusable files have been copied.
    for(var key of keys)if((key.indexOf('link-core-static-')===0||key.indexOf('link-core-data-')===0)&&key!==STATIC_CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});

// A filter/proxy error page must not become the next visit's cached JavaScript/CSS.
function usableStaticResponse(response,url){
 if(!response||!response.ok)return false;
 var type=response.headers&&response.headers.get?response.headers.get('content-type')||'':'';
 return !(/\.(?:m?js|css)$/i.test(url.pathname)&&/(?:text\/html|application\/xhtml\+xml)/i.test(type));
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url = new URL(request.url);

  // Media elements issue Range requests. Let the browser HTTP cache handle
  // those ranges with the static site's Cache-Control header; Cache API
  // cannot safely store and replay partial (206) audio responses.
  if(url.origin===self.location.origin && url.pathname.startsWith(new URL('./audio/bgm/',self.registration.scope).pathname)){
    event.respondWith(fetch(request));return;
  }

  // Authenticated GAS responses always require the network.
  if ((url.origin === self.location.origin && url.pathname.startsWith('/chat-api/')) || isGasUrl(url)) {
    event.respondWith(fetch(request, {cache:'no-store'}));
    return;
  }

  // Navigation fetches update the offline copy too.
  if (request.mode === 'navigate' && url.origin === self.location.origin &&
      url.href.startsWith(self.registration.scope)) {
    // A conditional request keeps HTML fresh while allowing a 304 response
    // instead of retransmitting the page on every navigation.
    event.respondWith(fetch(request, {cache:'no-cache'}).then(function(response) {
      if(response && response.ok) {
        var copy=response.clone();
        event.waitUntil(caches.open(STATIC_CACHE).then(function(cache){return cache.put(new Request(url.origin+url.pathname),copy);}).catch(function(){}));
      }
      return response;
    }).catch(function() {
      return caches.open(STATIC_CACHE).then(function(cache){
        return cache.match(request,{ignoreSearch:true});
      }).then(function(cached) {
        return cached || new Response('このページはオフラインでは開けません。通信を確認して再度開いてください。',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
      });
    }));
    return;
  }
  if (isStaticAsset(request)) {
    event.respondWith(caches.open(STATIC_CACHE).then(function(cache) {
      return cache.match(request).then(async function(cached) {
        if(cached && !usableStaticResponse(cached,url)) {if(cache.delete)await cache.delete(request).catch(function(){});cached=null;}
        if(cached) {
          // Versioned files and artwork refresh with the service-worker version.
          if(url.searchParams.has('v') || /\.(?:svg|png|jpg|jpeg|webp|ico)$/.test(url.pathname)) return cached;
          event.waitUntil(fetch(request).then(function(response) {
            if(usableStaticResponse(response,url))return cache.put(request,response);
          }).catch(function(){}));
          return cached;
        }
        // Adopt only fresh public files fetched from this destination by the routing receiver.
        if((STATIC_URLS.has(url.href)&&url.searchParams.has('v')&&!/\.html(?:\?|$)/i.test(url.pathname))||/^\/assets\/site-thumbnails\/[a-zA-Z0-9_-]+\.(?:webp|png|jpe?g)$/i.test(url.pathname)){
          try{var warm=await caches.open('link-base-routing-warm-v4'),hit=await warm.match(request);if(usableStaticResponse(hit,url)){await cache.put(request,hit.clone());await warm.delete(request);return hit;}}catch(_){}
        }
        // A manual refresh removes cached code; revalidate it against the origin.
        var codeAsset = /\.(?:html|m?js|css|json|webmanifest)$/i.test(url.pathname);
        return fetch(request, codeAsset ? {cache:'no-cache'} : undefined).then(function(response) {
          if(usableStaticResponse(response,url)) {
            var copy=response.clone();
            event.waitUntil(cache.put(request,copy).catch(function(){}));
          }
          return response;
        });
      });
    }));
    return;
  }

  /* それ以外（Google Fonts 等の外部リソース）は Service Worker を通さない。 */
});












/* Open only a fixed same-origin role page. The page still checks its session. */
self.addEventListener('notificationclick', function(event){
  var data=event.notification.data;
  if(data?.kind!=='lb-chat-device-v1')return;
  event.notification.close();
  if(!((data.role==='admin'&&(data.channel==='staff'||data.channel==='personal'))||
       (data.role==='visitor'&&data.channel==='personal')))return;
  var target=new URL(data.role==='admin'?'https://link-base2.onrender.com/admin.html':'./index.html',self.registration.scope);
  event.waitUntil((async function(){
    var windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    var client=windows.find(function(item){
      try{var url=new URL(item.url);return url.origin===target.origin&&url.pathname===target.pathname;}catch(_){return false;}
    });
    if(client){
      await client.focus();
      client.postMessage({kind:'lb-chat-device-open-v1',role:data.role,channel:data.channel});
    }else await self.clients.openWindow(target.href);
  })().catch(function(){}));
});

/* Web Push arrives even without an open window. Always present the notification,
   including when a client is visible; do not use the legacy unread polling path. */
self.addEventListener('push',function(event){
 event.waitUntil((async function(){
  var d;
  try{d=event.data?.json();}catch(_){return;}
  if(d?.kind!=='lb-chat-device-v1')return;
  var body=d.role==='admin'&&d.channel==='staff'?'管理者専用チャットに新着メッセージがあります。':
    d.role==='admin'&&d.channel==='personal'?'利用者個人チャットに新着メッセージがあります。':
    d.role==='visitor'&&d.channel==='personal'?'管理者との個人チャットに新着メッセージがあります。':'';
  if(!body)return;
  var title='LINK BASE';
  if(typeof d.preview==='string'&&d.preview.trim()){
   var chars=Array.from(d.preview);
   body=chars.slice(0,181).join('');
   title+='｜'+(d.role==='admin'&&d.channel==='staff'?'管理者専用チャット':d.role==='admin'?'利用者個人チャット':'管理者との個人チャット');
  }
  await self.registration.showNotification(title,{
   body,icon:new URL('./apple-touch-icon.png',self.registration.scope).href,
   tag:'lb-chat-device-'+d.role+'-'+d.channel,renotify:true,
   data:{kind:'lb-chat-device-v1',role:d.role,channel:d.channel}
  });
 })());
});
