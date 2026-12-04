/* The local QR library is fetched only when the share dialog needs it. */
(() => {
  'use strict';
  const src = new URL('./ui-qrcode.js?v=1', document.currentScript.src).href;
  let pending = null;
  window.LinkBaseLoadQr = function () {
    if (typeof window.qrcode === 'function') return Promise.resolve();
    if (pending) return pending;
    const request = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let finished = false;
      script.src = src;
      script.async = true;
      const timer = setTimeout(() => finish(new Error('QR読み込みがタイムアウトしました。')), 15000);
      function finish(error) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        script.onload = script.onerror = null;
        if (error || typeof window.qrcode !== 'function') {
          script.remove();
          reject(error || new Error('QRライブラリを確認できませんでした。'));
        } else resolve();
      }
      script.onload = () => finish();
      script.onerror = () => finish(new Error('QRライブラリを取得できませんでした。'));
      try { document.head.append(script); } catch (error) { finish(error); }
    });
    pending = request;
    request.then(() => { if (pending === request) pending = null; },
                 () => { if (pending === request) pending = null; });
    return request;
  };
})();
