'use strict';
async function refreshSite(env) {
  if (env.navigator.onLine === false) throw new Error('インターネットに接続してから再試行してください。');
  const sw = env.navigator.serviceWorker;
  if (sw) {
    const registration = await sw.getRegistration();
    if (registration) {
      let timeout;
      try {
        const deadline = Date.now() + 12000;
        const update = async () => {
          await registration.update();
          while (registration.installing || registration.waiting || registration.active?.state === 'activating') {
            if (Date.now() >= deadline) throw new Error('更新の準備が完了していません。もう一度お試しください。');
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        };
        await Promise.race([update(), new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('更新の確認がタイムアウトしました。もう一度お試しください。')), 12000);
        })]);
      } finally { clearTimeout(timeout); }
      if (env.caches) {
        // Leave session storage, user settings, images, audio and other apps alone.
        const scope = registration.scope;
        if (!scope || !scope.endsWith('/')) throw new Error('更新対象を確認できませんでした。');
        for (const name of await env.caches.keys()) {
          if (!name.startsWith('link-core-static-')) continue;
          const cache = await env.caches.open(name);
          for (const request of await cache.keys()) {
            if (!request.url.startsWith(scope)) continue;
            const path = request.url.split(/[?#]/, 1)[0];
            if (path === scope || /\.(?:html|m?js|css|json|webmanifest)$/i.test(path)) {
              await cache.delete(request);
            }
          }
        }
      }
    }
  }
  env.location.reload();
}

function bindSiteRefresh(env) {
  const buttons = Array.from(env.document.querySelectorAll('[data-site-refresh]'));
  let busy = false;
  for (const button of buttons) button.addEventListener('click', async () => {
    if (busy || !env.confirm('サイトを再読み込みします。入力中の内容は失われる場合があります。続けますか？')) return;
    busy = true;
    const labels = buttons.map(b => b.querySelector('.lb-side-title') || b);
    const original = labels.map(label => label.textContent);
    buttons.forEach((b, i) => {
      b.disabled = true;
      b.setAttribute('aria-busy', 'true');
      labels[i].textContent = '更新中…';
    });
    try { await refreshSite(env); }
    catch (error) { env.alert(error?.message || 'サイトを更新できませんでした。もう一度お試しください。'); }
    finally {
      busy = false;
      buttons.forEach((b, i) => {
        b.disabled = false;
        b.removeAttribute('aria-busy');
        labels[i].textContent = original[i];
      });
    }
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = {refreshSite, bindSiteRefresh};
else bindSiteRefresh(window);
