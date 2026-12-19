// Lazy, dedicated transport. Never send an admin token to a different frame or site.
(() => {
  'use strict';
  let channel;
  const pending = new Map();
  function connect(url) {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'LINK BASE ブラウザの権限確認';
    const ready = new Promise((resolve,reject) => {
      let peer;
      const timer = setTimeout(() => {
        window.removeEventListener('message',receive);
        frame.remove();
        channel = null;
        reject(Error('権限の確認に接続できません。ページを再読み込みしてください。'));
      },30000);
      function receive(event) {
        const data = event.data;
        if (!data) return;
        if (!peer && data.type === 'LB_ACCESS_READY') {
          const origin = new URL(event.origin);
          if (origin.protocol !== 'https:' || !(origin.hostname === 'script.google.com' ||
              origin.hostname.endsWith('.googleusercontent.com'))) return;
          try {
            let source = event.source;
            while (source && source !== window && source !== frame.contentWindow) {
              if (source === source.parent) return;
              source = source.parent;
            }
            if (!source || source !== frame.contentWindow) return;
          } catch { return; }
          clearTimeout(timer);
          peer = {source:event.source,origin:event.origin};
          resolve(peer);
          return;
        }
        if (!peer || event.source !== peer.source || event.origin !== peer.origin || data.type !== 'LB_ACCESS_REPLY') return;
        const request = pending.get(data.id);
        if (!request) return;
        clearTimeout(request.timer);
        pending.delete(data.id);
        if (data.error) request.reject(Error(data.error));
        else request.resolve(data.result);
      }
      window.addEventListener('message',receive);
    });
    frame.src = url+'?mode=auditBrowser';
    document.body.append(frame);
    return ready;
  }
  window.linkBaseBrowserAccess = async (url,method,params,token) => {
    if (location.origin !== 'https://link-base2.onrender.com' || window.top !== window) {
      throw Error('この機能は LINK BASE 2 の管理者画面で利用できます。');
    }
    if (!['adminAuditAccess','manageAuditBrowsers','staffOwnerDesk'].includes(method) || !token) throw Error('ログインを確認してください。');
    const peer = await (channel ||= connect(url));
    return new Promise((resolve,reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error('権限の確認がタイムアウトしました。'));
      },30000);
      pending.set(id,{resolve,reject,timer});
      peer.source.postMessage({type:'LB_ACCESS_CALL',id,method,params,token},peer.origin);
    });
  };
})();
