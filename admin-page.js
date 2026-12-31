
  // 起動時の例外を握りつぶさず、画面上に表示して「読み込み中…」で止まるのを防ぐ。
  window.addEventListener('error', event => {
    const status = document.getElementById('status');
    if (status && (!status.textContent || status.textContent.includes('読み込み中'))) {
      status.textContent = '画面の起動に失敗しました：' + (event.message || 'JavaScriptエラー');
      status.className = 'error';
    }
  });
  window.addEventListener('unhandledrejection', event => {
    const status = document.getElementById('status');
    if (status && (!status.textContent || status.textContent.includes('読み込み中'))) {
      const reason = event.reason;
      status.textContent = '通信処理の起動に失敗しました：' + (reason && reason.message ? reason.message : String(reason || '不明なエラー'));
      status.className = 'error';
    }
  });
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const finderWindow = $('finderWindow');
  const nightModeBtn = $('nightModeBtn');
  nightModeBtn.addEventListener('click', () => {
    const enabled = document.body.classList.toggle('night-mode');
    nightModeBtn.setAttribute('aria-pressed', String(enabled));
    nightModeBtn.setAttribute('aria-label', enabled ? '暗所モードをオフにする' : '暗所モードをオンにする');
    nightModeBtn.title = enabled ? '暗所モードをオフにする' : '暗所モード';
  });

  const state = { links: [], categories: [], category: '', query: '', busy: false, view: 'all' };
  // 管理者自身に表示されるリンクの名前・カテゴリのみローカルAIに渡す。
  // メモ・URL・パスワード・トークンは共有しない。
  window.getLinkCoreAiContext = () => ({
    role: 'admin',
    links: adminSession.getItem('linkCoreAdminToken')
      ? state.links.map(link => ({
          title: String(link.title || ''),
          category: String(link.category || ''),
          favorite: link.favorite === true
        }))
      : []
  });

  // GAS Webアプリ（?mode=bridge）を隠しiframeで読み込み、postMessageで通信する。
  const GAS_URL = 'https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';
  let staffDesk;
  const canUse=feature=>staffDesk?.allowed(feature)===true;
  const pending = new Map();
  let bridgeWindow = null;
  let bridgeOrigin = '';
  let markReady;
  const ready = new Promise(resolve => { markReady = resolve; });

  const AUTH_KEY = 'myLinksUnlocked';
  const staffAuthPilot = new URLSearchParams(location.search).get('staffAuth') === '1';
  const ADMIN_TOKEN_KEY = 'linkCoreAdminToken';

  // ストレージが制限されている場合も、開いているページ内で認証を使えるようにする。
  let discardBrowserTab=()=>{};
  const adminPageSession = new Map();
  const adminSession = {
    getItem(key) {
      if (adminPageSession.has(key)) return adminPageSession.get(key);
      try { return sessionStorage.getItem(key); } catch (_) { return null; }
    },
    setItem(key, value) {
      if(key===ADMIN_TOKEN_KEY&&value!==this.getItem(key))discardBrowserTab();
      adminPageSession.set(key, value);
      try { sessionStorage.setItem(key, value); } catch (_) {}
    },
    removeItem(key) {
      if(key===ADMIN_TOKEN_KEY)discardBrowserTab();
      adminPageSession.set(key, null);
      try { sessionStorage.removeItem(key); } catch (_) {}
    }
  };

  function isGasOrigin(origin) {
    if (origin === 'https://script.google.com' ||
        origin === 'https://script.googleusercontent.com') return true;
    try {
      const host = new URL(origin).hostname;
      return origin.startsWith('https://') &&
        (host === 'googleusercontent.com' || host.endsWith('.googleusercontent.com'));
    } catch (_) {
      return false;
    }
  }

  function isBridgeFrame(source) {
    // GAS の中継 iframe をたどり、設定したブリッジの配下か確認する。
    while (source && source !== window) {
      if (source === frame.contentWindow) return true;
      const parent = source.parent;
      if (parent === source) break;
      source = parent;
    }
    return false;
  }

  window.addEventListener('message', event => {
    if (!isGasOrigin(event.origin)) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    // 設定したGASブリッジ配下の送信元を確認する。
    // 以降の応答は、このREADY送信元とoriginに固定する。
    if (data.type === 'DAILY_CORE_BRIDGE_READY') {
      if (bridgeWindow || !isBridgeFrame(event.source)) return;
      bridgeWindow = event.source;
      bridgeOrigin = event.origin;

      markReady();
      return;
    }

    if (data.type === 'DAILY_CORE_RESPONSE') {
      if (event.source !== bridgeWindow || event.origin !== bridgeOrigin) return;
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      data.ok ? entry.resolve(data.result) : entry.reject(new Error(data.error || '通信に失敗しました。'));
    }
  });

  const frame = document.createElement('iframe');
  // 初期表示に必須のGASブリッジなので、遅延させず高優先度で読み込む。
  frame.loading = 'eager';
  frame.setAttribute('fetchpriority', 'high');
  frame.title = 'LINK BASE bridge';
  frame.hidden = true;
  frame.src = GAS_URL + '?mode=bridge';
  document.body.appendChild(frame);

  const GAS_TIMEOUT_MS = 30000;

  function waitForBridge() {
    if (bridgeWindow && bridgeOrigin) return Promise.resolve();
    return Promise.race([
      ready,
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('GASブリッジの準備が' + (GAS_TIMEOUT_MS / 1000) + '秒以内に完了しませんでした。GASのデプロイURLと公開設定を確認してください。')), GAS_TIMEOUT_MS);
      })
    ]);
  }

  // Collapse overlapping reads, scoped to the current authenticated session.
  const pendingAdminReads = new Map();
  const sharedAdminReads = new Set(['getLinks','getChatRealtimeSession','getLinkViewCounts','getAdminVisitorChatRead','getChatMessages','getStaffChatPresence','getStaffChatMessages']);
  function serverCall(method, ...args) {
    if(!sharedAdminReads.has(method))return serverCallRaw(method,...args);
    const key=JSON.stringify([adminSession.getItem(ADMIN_TOKEN_KEY)||'',method,args]);
    if(pendingAdminReads.has(key))return pendingAdminReads.get(key);
    const request=serverCallRaw(method,...args).finally(()=>{
      if(pendingAdminReads.get(key)===request)pendingAdminReads.delete(key);
    });
    pendingAdminReads.set(key,request);
    return request;
  }
  function serverCallRaw(method, ...args) {
    if(method==='authenticateAdmin'||method==='authenticateAdminWithSupabase'){
      const i=method==='authenticateAdmin'?2:1;
      args[i]={...args[i],staffDevice:window.LinkBaseStaffDesk.device()};
    }
    const protectedMethods = ['fetchPublicHtml','fetchPublicCss','submitImprovementRequest','getMyImprovementRequests','uploadLinkThumbnail', 'uploadBgmMp3', 'authenticateVisitorFromAdmin', 'attachAdminActivitySession', 'recordAdminActivities', 'getLogDashboard', 'getLinkPageGroups', 'setLinkPageGroup', 'getSecurityEvents', 'getFilterAccessSummary', 'getFilterAccessActivitySummary', 'mergeFilterAccessNames', 'requestVisitorSchoolCorrection', 'requestVisitorFilterCorrection', 'requestVisitorSchoolAndFilterCorrection', 'getVisitorDirectory', 'getClickBrowserNames', 'getOnlineVisitors', 'getBanVisitors', 'getBanAppeals', 'sendChatReply', 'getChatRealtimeSession', 'getLinks', 'getOfficialLinks', 'saveLink', 'renameLinkFolder', 'deleteLink', 'getLinkReports', 'markLinkReportChecked', 'getLinkOperationLogs', 'getVisitorLoginLogs', 'getVisitorCounterStats', 'deleteVisitorLoginLog', 'deleteVisitorLoginLogs', 'saveOfficialLink', 'deleteOfficialLink', 'authenticateMemo', 'getMemos', 'saveMemo', 'deleteMemo', 'getAdminVisitorChatRead', 'markAdminVisitorChatRead', 'getChatMessages', 'deleteVisitorChatMessage', 'getChatScreenshot', 'sendChatMessage', 'sendChatScreenshot', 'sendChatHtmlDocument', 'getChatHtmlDocument', 'getStaffChatMessages', 'getStaffChatAttachment', 'setStaffNickname', 'sendStaffChatMessage', 'markStaffChatRead', 'sendStaffChatAttachment', 'startStaffChatLargeUpload', 'appendStaffChatLargeUploadChunk',
        'finishStaffChatLargeUpload', 'getStaffChatAttachmentChunk', 'deleteStaffChatMessage', 'visitorDirectChatProxy', 'getVisitorIdentityRecovery', 'approveVisitorIdentityRecovery', 'getClickLogs', 'setVisitorBan', 'setClickBrowserName', 'deleteClickLogs', 'deleteClickLog', 'getTrash', 'restoreTrash', 'deleteTrashPermanently', 'emptyTrash', 'diagnoseLinks', 'logoutAllBrowsers', 'logoutAllVisitors', 'getVisitorDowntime', 'saveVisitorDowntime', 'getVisitorWarning', 'setVisitorWarning', 'adminLoginSupport', 'listPreLoginSupportBrowsers', 'getLinkViewCounts', 'setLinkViewVisibility', 'logoutCurrentSession'];
    if(method==='getChatMessages' && args[0]?.summary===true){
      // Keep the token first for compatibility with the previous GAS deployment.
      args.unshift(adminSession.getItem(ADMIN_TOKEN_KEY)||'');
    } else if (protectedMethods.includes(method)) {
      const token = adminSession.getItem(ADMIN_TOKEN_KEY) || '';
      // 呼び出し元（埋め込みメモ帳など）が既にトークンを渡している場合は二重追加しない。
      if (!['getStaffChatMessages', 'sendStaffChatMessage', 'markStaffChatRead'].includes(method) && args[args.length - 1] !== token) args.push(token);
    }
    const request = waitForBridge().then(() => new Promise((resolve, reject) => {
      const id = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now() + Math.random());
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('GASから' + (GAS_TIMEOUT_MS / 1000) + '秒以内に応答がありませんでした。GASの実行ログとデプロイ版を確認してください。'));
      }, ['uploadBgmMp3','uploadLinkThumbnail'].includes(method) ? 120000 : GAS_TIMEOUT_MS);

      pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); }
      });

      try {
        bridgeWindow.postMessage({ type: 'DAILY_CORE_REQUEST', id, method, args }, bridgeOrigin);
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    }));
    return request.then(value => {
      if (Number.isInteger(value?.bannedCount)) {
        const menu = $('sideBanAppeals');
        menu.hidden = !canUse('ban');
        if (menu.hidden && activeHistory?.key === 'banAppeals') document.querySelector('[data-view="all"]').click();
      }
      return value;
    }).catch(error => {
      const message = error && error.message ? error.message : String(error || '');
      if (protectedMethods.includes(method) &&
          /管理者ログインが必要|ログインし直してください|閲覧にはサイトのパスワード認証が必要/.test(message)) {
        showAdminReauthentication();
      }
      throw error;
    });
  }

  // 管理者パスワードと利用者ページ用パスワードを初回に設定する。
  const authGate = $('authGate');
  const authForm = $('authForm');
  $('openAdminHelp').addEventListener('click', () => {
    if (adminSession.getItem(ADMIN_TOKEN_KEY)) $('adminHelp').showModal();
  });
  const authField = $('authPassword');
  const authError = $('authError');
  const authTitle = $('authTitle');
  const authDescription = $('authDescription');
  const authSubmit = $('authSubmit');
  function renderAdminAuthError(error) {
    const message = error && typeof error.message === 'string' ? error.message : '';
    // Older deployed GAS versions may still return this marker. Use the ordinary error.
    authError.textContent = /^(?:(?:Error|Exception):\s*)*AUDIT_PASSWORD_RETIRED$/.test(message.trim())
      ? '管理者アクティビティのパスワードが違います。'
      : message || 'ログインに失敗しました。';
  }
  function updatePasswordPrefixMode() {
    if (!staffAuthPilot) return;
    const audit = authField.value.startsWith('K:');
    const browsing=/^https?:/i.test(authField.value.trim());
    $('authEmail').disabled=browsing;
    $('authEmailGroup').hidden = audit||browsing;
    if(browsing){authDescription.textContent='このタブでURLを開きます。';return;}
    $('authEmail').required = !audit;
    authDescription.textContent = audit
      ? '管理者アクティビティのパスワードを確認します。'
      : 'Supabaseに登録したメールアドレスとパスワードを入力してください。';
  }
  authField.addEventListener('input', updatePasswordPrefixMode);
  authField.addEventListener('change', updatePasswordPrefixMode);

function loginSessionDeadline(auth,startedAt) {
  const absolute=Number(auth.expiresAt),maxSeconds=14*3600;
  if(Number.isFinite(absolute)&&absolute>0)return Math.min(absolute,startedAt+maxSeconds*1000);
  const seconds=Number(auth.expiresIn);
  return startedAt+(Number.isFinite(seconds)&&seconds>=0?Math.min(seconds,maxSeconds):1800)*1000;
}
function watchSessionExpiry(deadline, onExpired) {
  function checkExpiry() {
    if (Date.now() < deadline) return;
    stopWatching();
    onExpired();
  }
  function stopWatching() {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', checkExpiry);
    window.removeEventListener('pageshow', checkExpiry);
  }
  const timer = setTimeout(checkExpiry, Math.max(0, deadline - Date.now()));
  document.addEventListener('visibilitychange', checkExpiry);
  window.addEventListener('pageshow', checkExpiry);
  return stopWatching;
}

  const ADMIN_EXPIRY_KEY = 'linkCoreAdminExpiresAt';
  let stopAdminExpiry = () => {};
  const ADMIN_ROLE_PROTOCOL_KEY = 'linkCoreAdminRoleProtocol';

  function handoffAdminAuditSession(result, startedAt) {
    if (result.role !== 'audit') return false;
    const deadline=loginSessionDeadline(result,startedAt);
    if (!Number.isFinite(deadline)||deadline<=Date.now()) throw new Error('認証に時間がかかりました。もう一度ログインしてください。');
    try {
      sessionStorage.setItem('linkCoreAuditToken',result.token);
      sessionStorage.setItem('linkCoreAuditExpiresAt',String(deadline));
      if(sessionStorage.getItem('linkCoreAuditToken')!==result.token||Number(sessionStorage.getItem('linkCoreAuditExpiresAt'))!==deadline)throw new Error('保存を確認できません。');
    } catch (_) { throw new Error('監査画面を開くには、このサイトのセッションストレージを有効にしてください。'); }
    stopAdminExpiry();
    if (!result.delegated) {
      adminSession.removeItem(ADMIN_TOKEN_KEY);
      adminSession.removeItem(AUTH_KEY);
      adminSession.removeItem(ADMIN_EXPIRY_KEY);
      adminSession.removeItem(ADMIN_ROLE_PROTOCOL_KEY);
    }
    document.body.classList.add('auth-locked');
    authField.value='';
    location.replace(result.delegated ? './admin-audit.html?v=desk1' : './admin-audit.html?v=audit-role2');
    return true;
  }


  function reloadAfterAdminLogout(revokeNotifications = true) {
    // An automatic login timeout is not an explicit notification opt-out.
    if (revokeNotifications) void globalThis.LinkBaseChatDeviceNotifications?.reset();
    adminChatRealtime?.stop();
    adminSession.removeItem(ADMIN_EXPIRY_KEY);
    adminSession.removeItem(ADMIN_TOKEN_KEY);
    adminSession.removeItem(AUTH_KEY);
    location.reload();
  }

  $('adminLogout').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    window.LinkBaseRightSidebarUsage?.setOpen(false);
    discardBrowserTab();
    document.body.classList.add('auth-locked');
    chatOverlay.classList.remove('open');
    $('staffChatOverlay').classList.remove('open');
    closeIntegratedMemos();
    try { await Promise.allSettled([globalThis.LinkBaseChatDeviceNotifications?.reset(),serverCall('logoutCurrentSession')]); }
    catch (_) {}
    finally { reloadAfterAdminLogout(); }
  });

  // Discard pre-role-routing state once, including audit tokens saved as normal admin tokens by an older page.
  if (adminSession.getItem(ADMIN_ROLE_PROTOCOL_KEY) !== '2') {
    adminSession.removeItem(ADMIN_TOKEN_KEY);
    adminSession.removeItem(AUTH_KEY);
    adminSession.removeItem(ADMIN_EXPIRY_KEY);
  }
  const savedExpiry = Number(adminSession.getItem(ADMIN_EXPIRY_KEY));
  if (staffAuthPilot) {
    adminSession.removeItem(AUTH_KEY);
    adminSession.removeItem(ADMIN_TOKEN_KEY);
    $('authEmailGroup').hidden = false;
    $('authEmail').required = true;
    $('authDescription').textContent = 'Supabaseに登録したメールアドレスとパスワードを入力してください。';
    $('passwordLabel').textContent = 'パスワード';
  }
  if (adminSession.getItem(ADMIN_TOKEN_KEY) && (!Number.isFinite(savedExpiry) || savedExpiry <= Date.now())) {
    adminSession.removeItem(ADMIN_TOKEN_KEY);
    adminSession.removeItem(AUTH_KEY);
    adminSession.removeItem(ADMIN_EXPIRY_KEY);
  }
  if (adminSession.getItem(AUTH_KEY) === 'yes' && adminSession.getItem(ADMIN_TOKEN_KEY)) {
    stopAdminExpiry = watchSessionExpiry(savedExpiry, () => reloadAfterAdminLogout(false));
    document.body.classList.remove('auth-locked');
    if (authGate) authGate.classList.add('is-hidden');

  }


  $('logoutAllVisitors').onclick=async event=>{
    const button=event.currentTarget;if(button.disabled||!confirm('利用者全員をログアウトしますか？管理者はログインを維持します。'))return;
    button.disabled=true;
    try{const result=await serverCall('logoutAllVisitors');if(!result?.ok)throw new Error('完了を確認できませんでした。');alert('利用者全員のセッションを無効にしました。開いている画面は次回の認証確認（通常30秒以内）でログイン画面に戻ります。');}
    catch(error){alert(error.message||'ログアウトに失敗しました。');}finally{button.disabled=false;}
  };



  function mountAdminSettingsPanel(panel, title, sidebarId) {
    panel.classList.add('admin-settings-page');panel.dataset.lbHistoryRoute=sidebarId;
    panel.setAttribute('aria-label',title);
    panel.hidden=true;
    Object.defineProperty(panel,'open',{get:()=>!panel.hidden});
    panel.showModal=()=>{
      openMainChat(panel,title);
      document.querySelectorAll('.sidebar .side-item.selected').forEach(button=>button.classList.remove('selected'));
      $(sidebarId)?.classList.add('selected');
      panel.hidden=false;
      panel.querySelector('input:not([disabled]),button')?.focus({preventScroll:true});
    };
    panel.close=()=>closeMainChat();
    panel.querySelectorAll('button').forEach(button=>button.classList.add('btn'));
    document.querySelector('.finder-content').append(panel);
  }



  function addressKind(value){
    if(!value||/[\\\x00-\x1f]/.test(value))return '';
    if(/^https?:\/\//i.test(value))return 'url';
    if(/^(?:[^.\s\/:?#@]+\.)+[^.\s\/:?#@]+(?::\d+)?(?:[/?#]|$)/.test(value))return 'domain';
    // Never send unsupported schemes or credentials to a search engine.
    if(/^(?:[a-z][a-z\d+.-]*:|\/\/)|^[^\s/]+@[^\s/]+/i.test(value))return '';
    return 'query';
  }
  function navigateWeb(raw,error,login=false){
    const value=raw.trim();
    const kind=addressKind(value);
    let target;
    try{
      if(!kind||(login&&kind!=='url'))throw Error();
      if(kind!=='query'){
        const address=kind==='url'?value:'https://'+value;
        if(!/^https?:\/\/[^/?#\s]/i.test(address))throw Error();
        target=new URL(address);
        if(target.username||target.password)throw Error();
      }else{
        const preferred=[yahoo,googleEngine,bingEngine].find(e=>e.name===engineChoice)||yahoo;
        target=searchAddress(value,!login&&reader.querySelector('.lb-youtube')?youtubeSearch:preferred);
        if(browseMode.value!=='source'){
          browseMode.value='source';
          browseMode.dispatchEvent(new Event('change'));
        }
      }
    }catch{
      error.textContent=kind==='query'?'検索キーワードを短くしてください。':'有効なURLを入力してください（例 https://example.com）。';
      return;
    }
    if(!login&&browseMode.value==='source'){
      if(activeVisit&&addressField.value!==activeVisit.url&&target.href.includes('#')&&
         target.href.split('#')[0]===activeVisit.url.split('#')[0]&&!reader.hidden){
        addressField.blur();
        return jump(target.hash||'#');
      }
      return readWebsite(target);
    }
    if(login)authField.value='';
    error.textContent='';
    location.assign(target.href);
  }
  const browsePanel=document.createElement('dialog');
  browsePanel.id='browsePanel';
  browsePanel.innerHTML=`
    <header class="lb-tabs">
      <span class="lb-browser-brand"><img src="./favicon.png" alt="" width="26" height="26"> LINK BASE</span>
      <div id="browseStrip"><div class="lb-current-tab">
        <span id="browseIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg></span>
        <span id="browseTitle">HTML取得</span>
        <button type="button" id="browseTabClose" aria-label="現在のタブを閉じる" title="現在のタブを閉じる">×</button>
      </div></div>
      <button type="button" id="browseNew" aria-label="新規タブ" title="新規タブ">＋</button>
      <div class="lb-window-actions">
        <button type="button" id="browseTabs" aria-label="タブ一覧" title="タブ一覧">1</button>
        <button type="button" id="browseTools" aria-label="ブラウザメニュー" title="ブラウザメニュー"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
        <button id="browseHome" type="button" aria-label="ホームに戻る" title="ホームに戻る"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 10 9-8 9 8v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z"/></svg></button>
        <a id="browseOriginal" hidden rel="noreferrer" title="元のページを開く" aria-label="元のページを開く"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4 9 15M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/></svg></a>
        <button id="browseExpand" type="button" title="全画面を切り替え" aria-label="全画面を切り替え"><svg viewBox="0 0 24 24"><path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/></svg></button>
        <button type="button" id="browseClose" title="タブを残して閉じる" aria-label="タブを残してブラウジングを閉じる"><span>×</span><span>完了</span></button>
      </div>
    </header>
    <form autocomplete="off" class="lb-address-row">
      <button type="button" id="browsePrev" aria-label="戻る" title="戻る"><svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/><path d="M15 4 7 12l8 8"/></svg></button>
      <button type="button" id="browseNext" aria-label="進む" title="進む"><svg viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/><path d="M15 4 7 12l8 8"/></svg></button>
      <button type="button" id="browseRefresh" aria-label="再読み込み" title="再読み込み"><svg viewBox="0 0 24 24"><path d="M20 10a8 8 0 1 0-.5 6M20 4v6h-6"/></svg></button>
      <label class="lb-omnibox">
        <svg viewBox="0 0 24 24"><path d="M4 8h3m5 0h8M4 16h8m5 0h3"/><circle cx="9.5" cy="8" r="2.5"/><circle cx="14.5" cy="16" r="2.5"/></svg>
        <input id="browseAddress" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" aria-label="Yahoo! JAPANで検索またはURLを入力" spellcheck="false" placeholder="Yahoo!で検索またはURLを入力" required>
        <span id="browseHost" aria-hidden="true"></span>
      </label>
      <label class="lb-page-mode" title="表示方法">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6h18M3 12h12M3 18h8" stroke-width="2.4"/></svg>
        <select id="browseMode" aria-label="表示方法">
          <option value="source">HTML取得</option>
          <option value="same">同じタブで開く</option>
        </select>
      </label>
      <button id="browseSubmit" type="submit"><span>アクセス</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
      <button id="browseMore" type="button" aria-controls="sourceActions" aria-expanded="false" aria-label="ページ操作"><svg viewBox="0 0 24 24"><path stroke-width="3.2" d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button>
      <button type="button" id="browseCompact" aria-label="アドレスバーを展開"></button>
    </form>
    <span class="lb-browser-info" role="alert" aria-atomic="true"></span>
    <section id="browseLoading" role="status" hidden>
      <span class="lb-load-ring" aria-hidden="true"></span>
      <span>読み込み中…</span>
      <small></small>
      <button id="browseStop" type="button">読み込みを中止</button>
    </section>
    <section class="lb-new-page" hidden>
      <h2>LINK <span>BASE</span></h2>
      <p>URLを入力するとこの画面から移動します。キーワード検索はLINK BASE内で開きます。</p>
    </section>
    <section id="sourceGuide" hidden>
      <section id="browseFailure" hidden>
        <svg aria-hidden="true" viewBox="0 0 32 32"><path d="M7 4h12l7 7v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM18 4v8h8M11 17h.01M20 17h.01M12 24q4-5 8 0"/></svg>
        <h2>ページを開けませんでした</h2>
        <p id="browseReason" role="status"></p>
        <div><button type="button" id="browseRetry">再試行</button>
        <button type="button" id="browseDirect">元のサイトを開く</button></div>
      </section>
      <div class="lb-home-main">
        <div class="lb-home-name"><img src="./favicon.png" width="44" height="44" alt="">LINK BASE</div>
        <form id="browseHomeSearch" role="search" autocomplete="off">
          <input id="browseHomeQuery" type="search" enterkeyhint="search" placeholder="Webを検索、またはURLを入力" aria-label="Webを検索、またはURLを入力" maxlength="2048" required>
          <button type="submit" aria-label="検索または移動"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m16 16 5 5"/></svg></button>
        </form>
        <nav class="lb-home-links" aria-label="クイックリンク">
          <button type="button" data-site="https://www.youtube.com/"><b class="lb-tube"><i></i></b>YouTube</button>
          <button type="button" data-site="https://www.yahoo.co.jp/"><b class="lb-yahoo">Y!</b>Yahoo!</button>
          <button type="button" data-site="https://ja.wikipedia.org/"><b class="lb-wiki">W</b>Wikipedia</button>
          <button type="button" data-site="https://github.com/"><b class="lb-git"><svg viewBox="0 0 24 24"><path d="M6 6v12M18 6v3a6 6 0 0 1-6 6H6"/><circle cx="6" cy="4" r="2"/><circle cx="18" cy="4" r="2"/><circle cx="6" cy="20" r="2"/></svg></b>GitHub</button>
        </nav>
      </div>
      <label class="lb-run-option"><input id="runOnFetch" type="checkbox" checked autocomplete="off">取得時にJavaScriptを実行</label>
      <button id="sourceChoose" type="button">ファイルを選択</button>
      <input id="sourceFile" type="file" hidden aria-label="HTML・コード・Webアーカイブ">
      <details class="lb-home-help">
        <summary>検索・ファイルの使い方と注意点</summary>
      <p>URLを入力するとページが開き、キーワードを入力するとYahoo! JAPANで検索します。「HTMLを見る」で元のコードも確認できます。ログイン情報や認証コードを含むURLは入力しないでください。</p>
      <p class="lb-source-note">このブラウザで設定を保持します。外部通信が発生するため、信頼できるサイトでのみ有効にしてください。表示テーマの一部は同じタブ・同じサイト内で一時的に引き継ぎます。ログイン状態は引き継ぎません。サイト内検索には一部対応しています。ログイン、決済、個人情報の入力は元のサイトで行ってください。</p>
      <p class="lb-source-note">公開HTTPSページ、Markdown、JSON、ソースコードなどを取得できます。コードファイルは実行せずに表示します。外部CSSはブラウザとGASで順次取得し、元の順番でページに適用します。画像はブラウザから読み込みます。</p>
      <p class="lb-source-note">HTML・テキスト・コード・SafariのWebアーカイブは端末内で読み取ります。</p>
      <details>
        <summary>iPadのSafariで保存する</summary>
        <p>対象ページで「共有」→「オプション」→「Webアーカイブ」→「完了」→「“ファイル”に保存」を選びます。この画面に戻り、保存したファイルを選んでください。</p>
      </details>
      <p class="lb-source-note">HTMLに個人情報が含まれる場合があります。ログイン画面や非公開ページのコードは共有しないでください。</p>
      </details>
    </section>
    <div id="browseDismiss" hidden></div>
    <div id="sourceActions" hidden>
      <button type="button" id="sourceScript" aria-pressed="false" hidden>JavaScriptを実行</button>
      <button type="button" id="toggleSource" hidden>HTMLを見る</button>
      <button type="button" id="browseFind" aria-controls="browseFindForm" aria-expanded="false">ページ内検索</button>
      <button type="button" id="copySource">HTMLをコピー</button>
      <button type="button" id="saveSource">テキストで保存</button>
      <button type="button" id="clearSource" title="このタブの内容と履歴を消去">消去</button>
    </div>
    <form id="browseFindForm" role="search" autocomplete="off" hidden>
      <select id="browseFindMode" aria-label="検索範囲"><option value="page">ページ内</option><option value="site">サイト内</option></select>
      <input type="search" id="browseFindText" placeholder="ページ内を検索" aria-label="検索する文字" spellcheck="false">
      <output id="browseMatches" aria-live="polite"></output>
      <button type="button" id="browseFindPrev" aria-label="前の一致"><svg viewBox="0 0 24 24"><path d="m5 16 7-8 7 8"/></svg></button>
      <button type="submit" id="browseFindNext" aria-label="次の一致"><svg viewBox="0 0 24 24"><path d="m5 8 7 8 7-8"/></svg></button>
      <button type="button" id="browseFindClose" aria-label="検索を閉じる"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
    </form>
    <article id="browseReader" hidden></article>
    <dialog id="browseShelf" aria-labelledby="browseSheetTitle">
      <div class="lb-sheet-shell">
        <div class="lb-sheet-title"><strong id="browseSheetTitle"></strong><button type="button" id="browseDone">完了</button></div>
        <div id="browseSheet"></div>
      </div>
    </dialog>`;
  browsePanel.hidden=true;
  browsePanel.setAttribute('aria-label','LINK BASE ブラウジング');
  document.body.append(browsePanel);
  const browseMode=$('browseMode'),reader=$('browseReader'),original=$('browseOriginal');
  const browseStatus=browsePanel.querySelector('[role=alert]');
  const addressField=$('browseAddress');
  const loadingView=$('browseLoading'),more=$('browseMore'),actions=$('sourceActions');
  const compact=matchMedia('(max-width: 700px)');
  const dock=browsePanel.querySelector('.lb-address-row'),mini=$('browseCompact');
  // Also serialized into the opaque preview. A scroll gesture only reports
  // its direction, never page content, pointer coordinates, or a destination.
  function watchVerticalScroll(root,change){
    const offsets=new WeakMap();
    root.addEventListener('scroll',event=>{
      const el=event.target===document?document.scrollingElement:event.target;
      if(!el||el.nodeType!==1||el.clientHeight<90)return;
      const max=Math.max(0,el.scrollHeight-el.clientHeight);
      const top=Math.max(0,Math.min(max,el.scrollTop));
      const state=offsets.get(el)||{top:0,max,distance:0};
      offsets.set(el,state);
      // A resize can keep the viewport pinned to the bottom, moving
      // scrollTop in either direction without a gesture.
      const anchored=Math.abs(state.top-state.max)<1&&Math.abs(top-max)<1;
      const delta=anchored?0:top-Math.min(max,state.top);
      state.top=top;
      state.max=max;
      if(!delta)return;
      if(top<6){state.distance=0;change(false);return;}
      if(state.distance*delta<0)state.distance=0;
      state.distance+=delta;
      if(state.distance>=22||state.distance<=-9){
        change(state.distance>0);
        state.distance=0;
      }
    },{capture:true,passive:true});
  }
  function shrinkDock(small){
    if(small&&(!compact.matches||!browsePanel.open||!loadingView.hidden||
      document.activeElement===addressField||actions.classList.contains('is-open')))return;
    if(dock.classList.contains('is-small')===small)return;
    dock.classList.toggle('is-small',small);
    mini.textContent=small?$('browseHost').textContent||$('browseTitle').textContent:'';
  }
  mini.onclick=()=>shrinkDock(false);
  addressField.addEventListener('focus',()=>shrinkDock(false));
  watchVerticalScroll(reader,shrinkDock);
  watchVerticalScroll($('sourceGuide'),shrinkDock);
  function menu(open){
    if(open)shrinkDock(false);
    more.setAttribute('aria-expanded',String(open));
    actions.classList.toggle('is-open',open);
    $('browseDismiss').hidden=!open;
  }
  more.onclick=()=>menu(more.getAttribute('aria-expanded')!=='true');
  browsePanel.addEventListener('click',event=>{
    if(!more.contains(event.target))menu(false);
  });
  browsePanel.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&more.getAttribute('aria-expanded')==='true'){
      event.preventDefault();menu(false);more.focus();
    }
  });
  const widePlaceholder=addressField.placeholder,webLabel=addressField.getAttribute('aria-label');
  function fitBrowser(){
    if(!browsePanel.open)return;
    addressField.placeholder=reader.querySelector('.lb-youtube')?'YouTubeで検索またはURLを入力':compact.matches?'検索・URL':widePlaceholder;
    const viewport=window.visualViewport;
    if(compact.matches&&viewport&&viewport.scale===1){
      browsePanel.style.setProperty('--lb-view-height',viewport.height+'px');
      browsePanel.style.setProperty('--lb-view-top',viewport.offsetTop+'px');
    }else{
      browsePanel.style.removeProperty('--lb-view-height');
      browsePanel.style.removeProperty('--lb-view-top');
    }
  }
  compact.addEventListener('change',()=>{shrinkDock(false);menu(false);fitBrowser();});
  window.visualViewport?.addEventListener('resize',fitBrowser);
  window.visualViewport?.addEventListener('scroll',fitBrowser);
  // A new status gets its own full two seconds, even during rapid navigation.
  let noticeTimer;
  function showNotice(){
    clearTimeout(noticeTimer);
    const show=!!browseStatus.textContent&&loadingView.hidden;
    browseStatus.classList.toggle('visible',show);
    if(show)noticeTimer=setTimeout(()=>browseStatus.classList.remove('visible'),2000);
  }
  new MutationObserver(showNotice).observe(browseStatus,{childList:true});
  function setLoading(active,label=''){
    loadingView.hidden=!active;
    loadingView.querySelector('small').textContent=label;
    if(!active)showNotice();
    reader.setAttribute('aria-busy',String(active));
    if(active)browseStatus.classList.remove('visible');
    updateTools();
  }

  // Read icon metadata in an inert template. Do not forward page URLs to
  // an icon service, or let a late response replace the next site's icon.
  let iconVersion=0;
  function tabIcon(url,html=''){
    const version=++iconVersion,slot=$('browseIcon');
    slot.querySelector('img')?.remove();
    if(!url)return;
    const choices=new Set();
    if(html){
      let head=html;
      if(typeof html==='string'){
        const template=document.createElement('template');
        template.innerHTML=html.slice(0,100000).split(/<\/head\s*>/i,1)[0];
        head=template.content;
      }
      const base=webAddress(head.querySelector('base[href]')?.getAttribute('href'),url.href)||url.href;
      for(const rel of ['icon','apple-touch-icon','apple-touch-icon-precomposed']){
        const node=head.querySelector('link[rel~="'+rel+'" i][href]');
        const href=webAddress(node?.getAttribute('href'),base);
        if(href.startsWith('https://')&&href.length<=2048)choices.add(href);
      }
    }
    choices.add(new URL('/favicon.ico',url).href);
    const candidates=choices.values();
    function next(){
      const src=candidates.next().value;
      if(version!==iconVersion||!src)return;
      const img=new Image(18,18);
      img.alt='';img.referrerPolicy='no-referrer';
      img.onload=()=>{if(version===iconVersion)slot.append(img);};
      img.onerror=next;
      img.src=src;
    }
    next();
  }
  const runOnFetch=$('runOnFetch');
  const scriptPreference='linkBaseBrowseJavaScript';
  try{runOnFetch.checked=localStorage.getItem(scriptPreference)!=='off';}catch{}
  function setScriptPreference(enabled){
    runOnFetch.checked=enabled;
    try{localStorage.setItem(scriptPreference,enabled?'on':'off');}catch{}
  }
  runOnFetch.addEventListener('change',()=>setScriptPreference(runOnFetch.checked));
  let reading,currentTab=null,ownFullscreen=false;
  let activeVisit,sendToPage,pageTools,siteSearch,suspendPlayer;
  const findForm=$('browseFindForm'),findTerm=$('browseFindText'),findMode=$('browseFindMode');
  let findTimer,findIndex=0,findId=0;
  function matches({id,index,total}){
    if(id!==findId||findForm.hidden||!Number.isSafeInteger(index)||!Number.isSafeInteger(total))return;
    findIndex=index;
    $('browseMatches').textContent=findTerm.value?index+'/'+total:'';
  }
  async function locate(index=1,clear=false){
    clearTimeout(findTimer);
    const query=clear?'':findTerm.value,id=++findId;
    if(reader.querySelector('.lb-source-runner:not([hidden],[inert])')){
      sendToPage?.({type:'find',query,id,index});
      return;
    }
    const scope=reader.querySelector('.lb-source-code:not([hidden]),.lb-source-page:not([hidden])');
    const root=scope?.querySelector(':scope>div')?.shadowRoot||scope;
    if(!pageTools&&clear)return;
    pageTools??=await import('./browser-page.js?v=12');
    if(id===findId)matches({id,...pageTools.findText(root,query,index,reader)});
  }
  function closeFind(){
    if(findForm.hidden)return;
    findForm.hidden=true;
    $('browseFind').setAttribute('aria-expanded','false');
    findTerm.value='';findIndex=0;
    $('browseMatches').textContent='';
    locate(0,true);
  }
  function openFind(){
    if(actions.hidden)return;
    menu(false);shrinkDock(false);
    if(findForm.hidden){
      findMode.value='page';
      findMode.hidden=!siteSearch;
      findMode.options[1].disabled=!siteSearch;
      findMode.onchange();
    }
    findForm.hidden=false;
    $('browseFind').setAttribute('aria-expanded','true');
    findTerm.focus();findTerm.select();
  }
  $('browseFind').onclick=()=>findForm.hidden?openFind():closeFind();
  $('browseFindClose').onclick=closeFind;
  $('browseFindPrev').onclick=()=>locate(findIndex-1);
  findMode.onchange=()=>{
    const site=findMode.value==='site';
    if(!findForm.hidden)locate(0,true);
    findTerm.value='';findIndex=0;
    $('browseMatches').textContent='';
    $('browseFindPrev').hidden=site;
    $('browseMatches').hidden=site;
    $('browseFindNext').setAttribute('aria-label',site?'サイト内を検索':'次の一致');
    findTerm.placeholder=site?siteSearch.name+' 内を検索':compact.matches&&siteSearch?'検索':'ページ内を検索';
    if(!findForm.hidden)findTerm.focus();
  };
  findForm.onsubmit=event=>{
    event.preventDefault();
    if(findMode.value==='site'&&siteSearch)submitSearch(findTerm.value,siteSearch);
    else locate(findIndex+1);
  };
  findTerm.oninput=event=>{
    if(findMode.value!=='page'||event.isComposing)return;
    clearTimeout(findTimer);findIndex=0;
    findTimer=setTimeout(()=>locate(),120);
  };
  findForm.onkeydown=event=>{
    if(event.isComposing)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();closeFind();
    }else if(event.key==='Enter'&&event.shiftKey&&findMode.value==='page'){
      event.preventDefault();locate(findIndex-1);
    }
  };
  browsePanel.addEventListener('keydown',event=>{
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='f'&&!actions.hidden){
      event.preventDefault();openFind();
    }
  });
  // Keep the workspace tied to the current administrator session. Never
  // persist visited URLs, authentication tokens, or cached HTML in storage.
  const siteScripts=new Map();
  let videoLibrary={};
  const tabs=[],closedTabs=[],bookmarks=[],readingList=[],visits=[],downloads=[];
  let engineChoice='Yahoo! JAPAN',speech=null;
  const shelf=$('browseShelf'),sheet=$('browseSheet'),sheetTitle=$('browseSheetTitle');
  const strip=$('browseStrip'),tabCount=$('browseTabs');
  function node(tag,text,cls){
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  }
  function tool(text,action,cls){
    const b=node('button',text,cls);
    b.type='button';b.onclick=action;b.title=text;
    return b;
  }
  function paintTab(root,transfer=false){
    const box=root.getBoundingClientRect();
    const full=root===document.body;
    const w=full?innerWidth:box.width,h=full?innerHeight:box.height;
    if(!w||!h)return;
    const canvas=document.createElement('canvas');
    canvas.width=360;canvas.height=Math.max(1,Math.min(540,Math.round(360*h/w)));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,360,canvas.height);
    ctx.scale(360/w,360/w);
    if(!full)ctx.translate(-box.left,-box.top);
    const range=document.createRange();
    let budget=3000;
    function draw(el){
      if(--budget<0||el.matches('script,style,template,input,textarea,select,[contenteditable],iframe'))return;
      const r=el.getBoundingClientRect(),s=getComputedStyle(el);
      if(s.display==='none'||s.visibility==='hidden'||s.opacity==='0')return;
      if(el!==root&&r.height&&r.width&&(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth))return;
      ctx.save();
      ctx.globalAlpha*=Number(s.opacity);
      ctx.fillStyle=s.backgroundColor;ctx.fillRect(r.x,r.y,r.width,r.height);
      if(s.overflow!=='visible'&&el!==root){
        ctx.beginPath();ctx.rect(r.x,r.y,r.width,r.height);ctx.clip();
      }
      if(el.matches('img,video,canvas')){
        try{
          if(transfer){
            const probe=document.createElement('canvas');
            probe.width=probe.height=1;
            const test=probe.getContext('2d');
            test.drawImage(el,0,0,1,1);test.getImageData(0,0,1,1);
          }
          ctx.drawImage(el,r.x,r.y,r.width,r.height);
        }catch{}
      }else for(const child of (el.shadowRoot||el).childNodes){
        if(budget<=0)break;
        if(child.nodeType===1)draw(child);
        else if(child.nodeType===3&&child.data.trim()){
          range.selectNodeContents(child);
          const lines=range.getClientRects();
          ctx.fillStyle=s.color;ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;
          ctx.textBaseline='middle';
          const str=child.data.trim().slice(0,4000);
          let offset=0;
          for(const line of lines){
            if(--budget<0)break;
            if(!line.width)continue;
            const size=lines.length===1?str.length:Math.max(1,Math.round(line.width/parseFloat(s.fontSize)));
            if(line.bottom>=0&&line.top<innerHeight)ctx.fillText(str.slice(offset,offset+size),line.x,line.y+line.height/2,line.width);
            offset+=size;
          }
        }
      }
      ctx.restore();
    }
    draw(root);
    return canvas;
  }
  const tabPictures=new WeakMap();
  function captureTab(){
    const root=reader.hidden?browsePanel.querySelector('.lb-home-main'):reader;
    if(!root||root.querySelector('iframe:not([hidden]):not([inert])'))return;
    try{
      const picture=paintTab(root);
      if(picture)tabPictures.set(currentTab,{entry:currentEntry(),picture});
    }catch{}
  }
  function makeTab(owner,privateMode=false,url=''){
    const tab={owner,history:[{url}],position:0,title:url?new URL(url).hostname:'ホーム',recent:new Map(),privateMode,zoom:100};
    tabs.push(tab);
    return tab;
  }
  function titleOf(tab){
    return (tab.privateMode?'◒ ':'')+(tab.pinned?'★ ':'')+(tab.group?tab.group+' / ':'')+(tab.title||'ホーム');
  }
  function drawTabs(){
    if(!currentTab||!tabs.includes(currentTab))return;
    tabCount.textContent=String(tabs.length);
    tabCount.setAttribute('aria-label','タブ一覧（'+tabs.length+'）');
    browsePanel.classList.toggle('lb-private',currentTab.privateMode);
    const active=browsePanel.querySelector('.lb-current-tab');
    const key=tabs.map(t=>[t===currentTab,t===currentTab?'':titleOf(t)]);
    const stamp=JSON.stringify(key);
    if(strip.dataset.stamp===stamp)return;
    strip.dataset.stamp=stamp;
    strip.replaceChildren();
    for(const t of tabs){
      const el=t===currentTab?active:tool(titleOf(t),()=>switchTab(t),'lb-other-tab');
      strip.append(el);
    }
    active.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function stopReading(){
    if(speech){window.speechSynthesis?.cancel();speech=null;}
  }
  function hideSheet(){
    stopReading();
    if(shelf.open)shelf.close();
    sheet.replaceChildren();
  }
  function showSheet(title){
    menu(false);shrinkDock(false);
    stopReading();
    shelf.dataset.view=title==='タブ一覧'?'tabs':title==='ブラウザメニュー'?'menu':'other';
    sheetTitle.textContent=title;
    sheet.replaceChildren();sheet.scrollTop=0;
    if(!shelf.open)shelf.showModal();
    $('browseDone').focus({preventScroll:true});
  }
  shelf.addEventListener('cancel',e=>{e.preventDefault();hideSheet();});
  shelf.addEventListener('keydown',e=>e.stopPropagation());
  shelf.onclick=e=>{if(e.target===shelf)hideSheet();};
  $('browseDone').onclick=hideSheet;
  function clearWorkspace(){
    videoLibrary={};
    hideSheet();
    for(const list of [tabs,closedTabs,bookmarks,readingList,visits,downloads])list.length=0;
    engineChoice='Yahoo! JAPAN';siteScripts.clear();closeSplit();
    reader.style.zoom='';
    strip.removeAttribute('data-stamp');
    for(const el of strip.querySelectorAll('.lb-other-tab'))el.remove();
  }
  function switchTab(next){
    hideSheet();
    if(next===currentTab||!tabs.includes(next)||next.owner!==currentTab.owner)return;
    if(currentTab.privateMode!==next.privateMode)closeSplit();
    captureTab();
    suspendPlayer?.();
    currentTab.mode=browseMode.value;
    currentTab.homeInput=$('browseHomeQuery').value;
    if(!currentEntry()?.url&&!reader.hidden&&!reader.querySelector('iframe')){
      currentTab.fileView=Array.from(reader.childNodes);
    }
    resetReader();
    currentTab=next;
    browseMode.value=next.mode||'source';
    $('browseHomeQuery').value=next.homeInput||'';
    reader.style.zoom=String(next.zoom/100);
    const url=currentEntry().url;
    addressField.value=url;
    if(url)readWebsite(new URL(url),false);
    else{
      if(next.fileView){reader.replaceChildren(...next.fileView);reader.hidden=false;delete next.fileView;}
      updateTools();
      if(reader.hidden&&!compact.matches)addressField.focus();
    }
  }
  function newTab(privateMode=currentTab.privateMode,url=''){
    switchTab(makeTab(currentTab.owner,privateMode,url));
  }
  function closeTab(tab){
    const index=tabs.indexOf(tab);
    if(index<0)return;
    const last=tab.history[tab.position];
    if(tab===currentTab&&tab.privateMode)closeSplit();
    if(!tab.privateMode&&last.url&&!accountPage(new URL(last.url))){
      closedTabs.unshift({title:tab.title,url:last.url});
      closedTabs.splice(20);
    }
    tabs.splice(index,1);
    if(tab===currentTab)switchTab(tabs[index]||tabs[index-1]||makeTab(tab.owner));
    else drawTabs();
  }
  function reopenTab(){
    const last=closedTabs.shift();
    if(last)newTab(false,last.url);
  }
  function row(parent,title,desc,open,remove){
    const item=node('div',null,'lb-tool-row');
    const label=tool(title,open,'lb-tool-name');
    if(desc)label.append(node('small',desc));
    item.append(label);
    if(remove){
      const x=tool('×',remove,'lb-tool-x');
      x.setAttribute('aria-label',title+' を削除');
      item.append(x);
    }
    parent.append(item);
    return item;
  }
  function filterList(){
    const input=node('input');
    input.type='search';input.placeholder='タイトル・URLで検索';input.setAttribute('aria-label',input.placeholder);
    input.oninput=()=>{
      for(const el of sheet.querySelectorAll('.lb-tool-row'))el.hidden=!el.textContent.toLowerCase().includes(input.value.trim().toLowerCase());
    };
    sheet.append(input);
  }
  function tabList(){
    captureTab();
    showSheet('タブ一覧');
    const bar=node('div',null,'lb-tool-grid');
    bar.append(tool('＋ 新規タブ',()=>newTab(false)),tool('＋ 履歴を残さない',()=>newTab(true)),
      tool('タブを複製',()=>newTab(currentTab.privateMode,currentEntry().url)),
      tool(currentTab.pinned?'固定を解除':'タブを固定',()=>{
        const t=currentTab;
        tabs.splice(tabs.indexOf(t),1);
        t.pinned=!t.pinned;
        if(t.pinned)tabs.unshift(t);else tabs.push(t);
        drawTabs();tabList();
      }));
    if(closedTabs.length)bar.append(tool('閉じたタブを開く',reopenTab));
    sheet.append(bar);
    const group=node('input');
    group.placeholder='現在のタブのグループ名';group.value=currentTab.group||'';group.maxLength=32;
    group.setAttribute('aria-label',group.placeholder);
    group.onchange=()=>{currentTab.group=group.value.trim();drawTabs();updateTools();};
    sheet.append(group,tool('グループで整理',()=>{
      tabs.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(a.group||'').localeCompare(b.group||''));
      drawTabs();tabList();
    }));
    filterList();
    const cards=node('div',null,'lb-tab-cards');
    sheet.append(cards);
    for(const tab of tabs){
      const entry=tab.history[tab.position];
      const item=row(cards,titleOf(tab),entry.url||'LINK BASE',()=>switchTab(tab),()=>{
        closeTab(tab);tabList();
      });
      const host=entry.url?new URL(entry.url).hostname:'';
      const tile=node('span',null,'lb-site-tile');tile.dataset.mark=tab.privateMode?'◒':host.replace(/^www[.]/,'').slice(0,1).toUpperCase();
      tile.setAttribute('aria-hidden','true');
      if(!host&&!tab.privateMode){
        const logo=node('img');logo.src='./favicon.png';logo.alt='';tile.append(logo);
      }
      tile.style.setProperty('--site-hue',String(Array.from(host).reduce((v,c)=>(v*31+c.charCodeAt(0))%360,210)));
      const shot=tabPictures.get(tab);
      if(shot?.entry===entry){
        tile.replaceChildren(shot.picture);
        tile.classList.add('lb-preview');
      }
      item.querySelector('.lb-tool-name').prepend(tile);
      if(tab===currentTab)item.setAttribute('aria-current','page');
    }
    sheet.append(node('p','履歴を残さないタブも、接続先や通信経路にはアクセスが記録される場合があります。閉じると復元できません。'));
  }
  function readable(){
    const shadow=reader.querySelector('.lb-source-page>div')?.shadowRoot;
    const body=shadow?.querySelector('body')||reader.querySelector('.lb-doc,.lb-web-results');
    if(!body)return '';
    const copy=(body.querySelector('article,main,[role=main]')||body).cloneNode(true);
    copy.querySelectorAll('style,script,nav,header,footer,aside,form,button,select,svg,[hidden],[aria-hidden=true]').forEach(n=>n.remove());
    for(const block of copy.querySelectorAll('h1,h2,h3,p,div,li,br,section,tr,blockquote'))block.after('\n');
    return copy.textContent.replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n\n').trim();
  }
  let splitObserver;
  function closeSplit(){
    splitObserver?.disconnect();
    $('browseReference')?.remove();
    browsePanel.classList.remove('lb-split');
  }
  function splitText(item){
    hideSheet();
    closeSplit();
    const panel=node('aside');panel.id='browseReference';
    panel.append(tool('比較を終了',closeSplit),node('h3',item.title),node('article',item.text,'lb-reading'));
    browsePanel.append(panel);browsePanel.classList.add('lb-split');
    const resize=()=>{
      const height=reader.hidden?browsePanel.clientHeight-dock.offsetHeight-strip.parentElement.offsetHeight:
        reader.getBoundingClientRect().height;
      panel.style.setProperty('--reference-height',height+'px');
    };
    splitObserver=new ResizeObserver(resize);splitObserver.observe(reader);splitObserver.observe(browsePanel);resize();
  }
  compact.addEventListener('change',()=>{if(compact.matches)closeSplit();});
  function readText(item){
    showSheet('リーダー');
    const body=node('article',item.text,'lb-reading');
    let size=18;
    const bar=node('div',null,'lb-tool-grid');
    const resize=d=>{size=Math.min(36,Math.max(12,size+d));body.style.fontSize=size+'px';};
    bar.append(tool('文字を小さく',()=>resize(-2)),tool('文字を大きく',()=>resize(2)));
    if(!compact.matches)bar.append(tool('横に並べる',()=>splitText(item)));
    bar.append(tool('本文を保存',()=>sendFile('article.txt',item.title+'\n'+item.url+'\n\n'+item.text)));
    if(window.speechSynthesis&&window.SpeechSynthesisUtterance){
      const speak=tool('読み上げ',()=>{
        if(speech){stopReading();speak.textContent='読み上げ';return;}
        const parts=item.text.match(/[\s\S]{1,160}[。！？.\n]?/g)||[];
        let i=0;
        function play(){
          if(i>=parts.length){speech=null;speak.textContent='読み上げ';return;}
          const u=speech=new SpeechSynthesisUtterance(parts[i++]);
          u.onend=()=>{if(speech===u)play();};
          u.onerror=()=>{if(speech===u){speech=null;speak.textContent='再試行';}};
          window.speechSynthesis.speak(u);
        }
        speak.textContent='読み上げを停止';play();
      });
      bar.append(speak);
    }
    bar.append(tool('印刷・PDF保存',()=>{
      const frame=node('iframe');
      frame.style.cssText='position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
      sheet.append(frame);
      const doc=frame.contentDocument;
      doc.title=item.title;
      const text=doc.createElement('div');
      text.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:16px/1.8 system-ui';
      text.textContent=item.title+'\n'+item.url+'\n\n'+item.text;
      doc.body.append(text);frame.contentWindow.print();
    }));
    sheet.append(bar,node('h3',item.title),body);
  }
  function sendFile(name,text){
    const a=node('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function library(list,title){
    showSheet(title);
    if(list===bookmarks){
      const upload=node('input');upload.type='file';upload.accept='.json';upload.hidden=true;
      upload.onchange=async()=>{
        const owner=currentTab?.owner;
        try{
          const data=JSON.parse(await upload.files[0].text());
          if(!upload.isConnected||currentTab?.owner!==owner)return;
          if(!Array.isArray(data))throw Error();
          for(const entry of data){
            const url=webAddress(entry?.url,'about:blank');
            if(!url||typeof entry.title!=='string'||bookmarks.some(b=>b.url===url))continue;
            bookmarks.push({url,title:entry.title.slice(0,200)||new URL(url).hostname});
          }
          library(list,title);
        }catch{if(upload.isConnected)sheet.append(node('p','ブックマークのJSONを読み込めませんでした。'));}
      };
      sheet.append(upload,tool('JSONを読み込む',()=>upload.click()),tool('JSONに書き出す',()=>sendFile('bookmarks.json',JSON.stringify(bookmarks))));
    }
    if(list.length)filterList();
    for(const item of list){
      const open=()=>{
        if(list===readingList)return readText(item);
        if(list===downloads)return sendFile(item.title,item.text);
        hideSheet();browseMode.value='source';readWebsite(new URL(item.url));
      };
      row(sheet,item.title,item.url,open,()=>{list.splice(list.indexOf(item),1);library(list,title);});
    }
    if(!list.length)sheet.append(node('p','項目はありません。'));
    sheet.append(node('p','この管理セッション内で保持します。ページの再読み込み、ログアウトで消去されます。'));
  }
  function pageToolsMenu(){
    showSheet('ブラウザメニュー');
    const url=currentEntry()?.url;
    const item={url,title:currentTab.title};
    const grid=node('div',null,'lb-tool-grid');
    sheet.append(grid);
    const icons={
      タブ一覧:'M8 8h13v13H8z M4 16H3V3h13v1',
      '＋ 新規タブ':'M12 4v16M4 12h16',
      ブックマーク:'M6 3h12v18l-6-4-6 4z',
      リーディングリスト:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
      履歴:'M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v6l4 2',
      ダウンロード:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
      URLをコピー:'M8 8h12v13H8zM4 16H3V3h12v1',
      共有:'M12 15V2m-4 4 4-4 4 4M7 9H4v12h16V9h-3',
      ページ内検索:'M16 16l5 5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
      リーダーを表示:'M4 5h16M4 10h16M4 15h16M4 20h10',
      あとで読む:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
      原文を保存:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h6'
    };
    const add=(name,fn)=>{
      const button=tool(name,fn);
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
      const path=document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d',icons[name]||'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z');
      svg.append(path);button.prepend(svg);grid.append(button);
    };
    add('タブ一覧',tabList);
    add('＋ 新規タブ',()=>newTab());
    add('ブックマーク',()=>library(bookmarks,'ブックマーク'));
    add('リーディングリスト',()=>library(readingList,'リーディングリスト'));
    add('履歴',()=>library(visits,'履歴'));
    add('ダウンロード',()=>library(downloads,'ダウンロード'));
    if(url&&!accountPage(new URL(url))){
      const saved=bookmarks.findIndex(b=>b.url===url);
      add(saved<0?'☆ ブックマークに追加':'★ ブックマークを解除',()=>{
        if(saved<0)bookmarks.unshift(item);else bookmarks.splice(saved,1);
        pageToolsMenu();
      });
      const share=async useShare=>{
        try{
          if(useShare)await navigator.share(item);else await navigator.clipboard.writeText(url);
          hideSheet();if(!useShare)browseStatus.textContent='URLをコピーしました。';
        }catch(e){if(e.name!=='AbortError'){hideSheet();addressField.focus();addressField.select();}}
      };
      add('URLをコピー',()=>share(false));
      if(navigator.share)add('共有',()=>share(true));
      if(!actions.hidden)add('ページ内検索',()=>{hideSheet();openFind();});
      if(!reader.hidden&&reader.querySelector('.lb-source-page,.lb-doc')){
        const article=()=>({...item,text:readable()});
        add('リーダーを表示',()=>{
          const entry=article();
          if(entry.text)readText(entry);else sheet.append(node('p','読み取れる本文がありません。'));
        });
        add('あとで読む',()=>{
          const entry=article();
          if(!entry.text){sheet.append(node('p','読み取れる本文がありません。'));return;}
          const old=readingList.findIndex(b=>b.url===url);
          if(old>=0)readingList.splice(old,1);
          readingList.unshift(entry);library(readingList,'リーディングリスト');
        });
      }
      if(!actions.hidden)add('原文を保存',()=>{hideSheet();$('saveSource').click();});
      if(!reader.hidden&&!reader.querySelector('.lb-youtube')){
        const scale=node('div',null,'lb-scale');
        const reset=tool(currentTab.zoom+'%',()=>zoom(100));
        function zoom(value){
          currentTab.zoom=Math.max(50,Math.min(200,value));
          reset.textContent=currentTab.zoom+'%';
          reader.style.zoom=String(currentTab.zoom/100);
        }
        scale.append(node('span','ページの拡大率'),tool('−',()=>zoom(currentTab.zoom-10)),reset,tool('＋',()=>zoom(currentTab.zoom+10)));
        sheet.append(scale);
      }
    }
    if(url&&!currentTab.privateMode&&!accountPage(new URL(url))){
      const origin=new URL(url).origin;
      const setting=node('select');setting.setAttribute('aria-label','このサイトのJavaScript');
      for(const [name,value] of [['共通設定','default'],['有効','on'],['無効','off']]){
        setting.add(new Option(name,value,false,(siteScripts.get(origin)||'default')===value));
      }
      setting.onchange=()=>{
        if(setting.value==='default')siteScripts.delete(origin);else siteScripts.set(origin,setting.value);
        hideSheet();readWebsite(new URL(url),false);
      };
      const js=node('label','このサイトのJavaScript','lb-scale');js.append(setting);sheet.append(js);
    }
    const page=reader.firstElementChild;
    if(page?.dataset.sourceBase&&reader.querySelector('.lb-source-code')){
      const enabled=temporaryDatabases.has(page);
      const action=tool(enabled?'一時DBをオフにして再実行':'一時DBでJavaScriptを再実行',async()=>{
        if(!page.isConnected||page!==reader.firstElementChild||!shelf.open)return;
        action.disabled=true;
        let install;
        if(!enabled){
          try{({installPreviewDatabase:install}=await import('./preview-indexeddb.js?v=1'));}
          catch{
            action.textContent='一時DBを読み込めませんでした。再試行';
            action.disabled=false;return;
          }
        }
        if(!browsePanel.open||!shelf.open||!action.isConnected||page!==reader.firstElementChild)return;
        if(enabled)temporaryDatabases.delete(page);else temporaryDatabases.set(page,install);
        hideSheet();
        stopSourceScript();
        startSourceScript();
      });
      sheet.append(action,node('p','IndexedDBが必要なページ用です。元のサイトのデータにはアクセスしません。移動・再読み込み・実行停止でデータは消えます。'));
    }
    const select=node('select');select.setAttribute('aria-label','検索エンジン');
    for(const engine of [yahoo,googleEngine,bingEngine])select.add(new Option(engine.name,engine.name,false,engineChoice===engine.name));
    select.onchange=()=>{engineChoice=select.value;};
    const line=node('label','検索エンジン','lb-scale');line.append(select);
    sheet.append(line,tool('履歴と一時キャッシュを消去',()=>{
      visits.length=closedTabs.length=0;
      videoLibrary.clearHistory?.();
      videoLibrary.seenShorts?.clear();
      try{localStorage.removeItem('lb.youtube.v1.shorts');localStorage.removeItem('lb.youtube.v1.history')}catch{}
      for(const tab of tabs){
        delete tab.previewTheme;
        tab.ytPages?.clear();tab.ytPending=null;tab.recent.clear();tab.styles=null;tab.searchPage=null;
        tab.history=[tab.history[tab.position]];tab.position=0;
      }
      updateTools();hideSheet();browseStatus.textContent='履歴と一時キャッシュを消去しました。';
    }));
  }
  $('browseTools').onclick=pageToolsMenu;
  $('browseNew').onclick=()=>newTab();
  $('browseTabClose').onclick=()=>closeTab(currentTab);
  tabCount.onclick=tabList;
  browsePanel.addEventListener('keydown',e=>{
    if(!currentTab||e.isComposing||e.defaultPrevented||shelf.open)return;
    if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();travel(e.key==='ArrowLeft'?-1:1);return;
    }
    if(!(e.ctrlKey||e.metaKey))return;
    const commands={t:()=>e.shiftKey?reopenTab():newTab(),w:()=>closeTab(currentTab),
      l:()=>{shrinkDock(false);addressField.focus();addressField.select();},
      d:()=>{pageToolsMenu();Array.from(sheet.querySelectorAll('button')).find(b=>b.textContent.includes('ブックマークに追加'))?.click();},
      h:()=>library(visits,'履歴'),j:()=>library(downloads,'ダウンロード')};
    const action=Object.hasOwn(commands,e.key.toLowerCase())&&commands[e.key.toLowerCase()];
    if(action){e.preventDefault();action();}
  });
  function currentEntry(){return currentTab?.history[currentTab.position];}
  function addVisit(url,documentKey={},route=0){
    const entry={url,documentKey,route};
    currentTab.history.splice(currentTab.position+1);
    currentTab.history.push(entry);
    if(currentTab.history.length>40)currentTab.history.shift();
    currentTab.position=currentTab.history.length-1;
    if(url&&!currentTab.privateMode&&!accountPage(new URL(url))){
      const record={url,title:new URL(url).hostname};
      entry.record=record;
      visits.unshift(record);visits.splice(300);
    }
    return entry;
  }
  function rememberScroll(top){
    if(!activeVisit||reader.hidden)return;
    const live=reader.querySelector('.lb-source-runner:not([inert])');
    if(Number.isFinite(top))activeVisit.scroll=Math.max(0,top);
    else if(!live&&!reader.querySelector('.lb-source-code:not([hidden])'))activeVisit.scroll=reader.scrollTop;
  }
  function restoreVisit(entry){
    if(!entry||entry!==activeVisit)return;
    const hash=new URL(entry.url).hash;
    if(reader.querySelector('.lb-source-runner:not([inert])')){
      sendToPage?.({type:'restore',hash,top:entry.scroll,route:entry.route});
      return;
    }
    if(entry.scroll!=null||!hash){reader.scrollTop=entry.scroll||0;return;}
    let id=hash.slice(1);
    try{id=decodeURIComponent(id);}catch{}
    const root=reader.querySelector('.lb-source-page>div')?.shadowRoot||reader;
    const match=root.querySelector('#'+CSS.escape(id))||root.querySelector('[name="'+CSS.escape(id)+'"]');
    if(match){
      for(let el=match.parentElement;el;el=el.parentElement)if(el.localName==='details')el.open=true;
      match.scrollIntoView({block:'start'});
    }
    else if(id.toLowerCase()==='top')reader.scrollTop=0;
  }
  function activateVisit(entry){
    activeVisit=entry;
    addressField.value=entry.url;
    $('browseHost').textContent=new URL(entry.url).hostname;
    if(!original.hidden)original.href=entry.url;
    updateTools();
  }
  function jump(hash,top){
    if(!activeVisit||!hash.startsWith('#')||hash.length>2048)return;
    const target=new URL(activeVisit.url);
    target.hash=hash;
    rememberScroll(top);
    if(target.href!==activeVisit.url){
      activateVisit(addVisit(target.href,activeVisit.documentKey,activeVisit.route));
    }
    delete activeVisit.scroll;
    restoreVisit(activeVisit);
  }
  function updateTools(){
    if(!currentTab)return;
    $('browsePrev').disabled=currentTab.position===0;
    $('browseNext').disabled=currentTab.position===currentTab.history.length-1;
    $('browseRefresh').disabled=browseMode.value!=='source'||!addressField.value.trim();
    dock.classList.toggle('has-url',!!$('browseHost').textContent);
    dock.classList.toggle('direct-link',browseMode.value==='same');
    const open=!reader.hidden;
    const youtube=!!reader.querySelector('.lb-youtube');
    addressField.setAttribute('aria-label',youtube?'YouTubeで検索またはURLを入力':webLabel);
    addressField.placeholder=youtube?'YouTubeで検索またはURLを入力':compact.matches?'検索・URL':widePlaceholder;
    const source=browseMode.value==='source';
    $('sourceGuide').hidden=!source||open||!loadingView.hidden;
    $('browseHome').hidden=!source||(!open&&loadingView.hidden&&$('browseFailure').hidden);
    actions.hidden=!source||!open||!reader.querySelector('.lb-source-code');
    more.disabled=actions.hidden;
    if(actions.hidden){menu(false);closeFind();}
    const running=source&&open&&reader.querySelector('.lb-source-runner');
    const preview=running||(source&&open&&reader.querySelector('.lb-source-page'));
    $('browseFind').textContent=siteSearch?'ページ・サイト内検索':'ページ内検索';
    $('sourceScript').hidden=!(source&&open&&reader.firstElementChild?.dataset.sourceBase);
    $('sourceScript').setAttribute('aria-pressed',String(!!running));
    $('sourceScript').textContent=running?'実行を停止':'JavaScriptを実行';
    $('toggleSource').hidden=!preview||!!(running&&running.hasAttribute('inert'));
    const file=reader.firstElementChild?.dataset.file;
    $('toggleSource').textContent=preview&&preview.hidden?'ページを見る':file?'原文を見る':'HTMLを見る';
    $('copySource').textContent=file?'原文をコピー':'HTMLをコピー';
    $('saveSource').textContent=file?'原文を保存':'テキストで保存';
    browsePanel.querySelector('.lb-new-page').hidden=source||open;
    const submit=$('browseSubmit');
    const caption=addressKind(addressField.value.trim())==='query'?'検索':source?'取得して表示':'アクセス';
    submit.querySelector('span').textContent=caption;
    submit.setAttribute('aria-label',caption);
    const label=$('browseTitle');
    label.textContent=titleOf(currentTab);
    if(currentEntry()?.record)currentEntry().record.title=currentTab.title;
    drawTabs();
    label.title=currentTab.title;
  }
  // Tabs belong to this authenticated page only. Keep its sandbox and
  // navigation stack in memory so reopening does not repeat a request.
  function hideBrowser(){
    if(ownFullscreen&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    ownFullscreen=false;
    if(browsePanel.open)browsePanel.close();
    browsePanel.hidden=true;
  }
  discardBrowserTab=()=>{
    if(!currentTab)return;
    clearWorkspace();
    hideBrowser();
    currentTab=null;
    $('browseHomeQuery').value='';
    addressField.value='';
    $('browseTitle').textContent='';
    $('browseTitle').removeAttribute('title');
    $('browseReason').textContent='';
    resetReader();
  };
  function closeBrowser(){
    if(!currentTab||!browsePanel.open)return;
    hideSheet();menu(false);shrinkDock(false);
    rememberScroll();
    currentTab.top=reader.scrollTop;
    suspendPlayer?.();
    if(!loadingView.hidden){
      // Never start third-party code for a page closed before it arrived.
      currentTab.pending=currentEntry()?.url;
      resetReader();
    }else if(reader.querySelector('.lb-source-runner[inert]')){
      currentTab.restart=true;
      stopSourceScript();
    }else sendToPage?.({type:'tabHidden',hidden:true});
    hideBrowser();
  }
  $('sideBrowsing').addEventListener('click',()=>{
    if(browsePanel.open)return;
    const owner=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(currentTab&&currentTab.owner!==owner)discardBrowserTab();
    if(!owner)return;
    if(!currentTab){
      currentTab=makeTab(owner);
      browseMode.value='source';
    }
    browsePanel.hidden=false;browsePanel.showModal();fitBrowser();updateTools();
    if(!navigator.connection?.saveData)loadYouTube().catch(()=>{});
    const {pending,restart,top}=currentTab;
    currentTab.pending=null;currentTab.restart=false;
    if(pending)readWebsite(new URL(pending),false);
    else{
      if(top!=null)reader.scrollTop=top;
      if(restart)startSourceScript();
      else if(sendToPage){
        sendToPage({type:'tabHidden',hidden:false});
        // Closing the dialog can reset the frame's scroll position in Chromium.
        if(activeVisit?.scroll!=null)restoreVisit(activeVisit);
      }
    }
    if(compact.matches||!reader.hidden)$('browseClose').focus({preventScroll:true});
    else addressField.focus();
  });
  $('browseHomeSearch').onsubmit=event=>{
    event.preventDefault();
    const field=$('browseHomeQuery');
    field.blur();
    navigateWeb(field.value,browseStatus);
  };
  let streamHint;
  function connectForYouTube(){
    if(navigator.connection?.saveData||streamHint?.isConnected)return;
    const hint=document.createElement('link');
    hint.rel='preconnect';
    hint.crossOrigin='anonymous';
    hint.href='https://siatube.com';
    document.head.append(hint);
    streamHint=hint;
    setTimeout(()=>hint.remove(),10000);
  }
  $('sourceGuide').querySelector('[data-site="https://www.youtube.com/"]')?.addEventListener('pointerdown',event=>{
    if(event.isTrusted&&event.button===0&&runOnFetch.checked&&browseMode.value==='source')connectForYouTube();
  });
  for(const link of $('sourceGuide').querySelectorAll('[data-site]')){
    link.onclick=()=>navigateWeb(link.dataset.site,browseStatus);
  }
  $('browseHome').onclick=()=>{
    rememberScroll();
    if(currentEntry()?.url)addVisit('');
    addressField.value='';
    currentTab.title='ホーム';
    resetReader();
    $('sourceGuide').scrollTop=0;
    if(!compact.matches)$('browseHomeQuery').focus({preventScroll:true});
  };
  $('browseClose').onclick=closeBrowser;
  browsePanel.addEventListener('cancel',event=>{event.preventDefault();closeBrowser();});
  $('browseExpand').hidden=!document.fullscreenEnabled||!browsePanel.requestFullscreen;
  $('browseExpand').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else {await document.documentElement.requestFullscreen();ownFullscreen=true;}
    }catch{browseStatus.textContent='この端末ではブラウザの全画面切り替えが使えません。';}
  };
  function travel(step){
    const next=currentTab.position+step;
    if(next<0||next>=currentTab.history.length)return;
    const entry=currentTab.history[next];
    rememberScroll();
    currentTab.position=next;
    if(activeVisit&&!reader.hidden&&(activeVisit.documentKey===entry.documentKey||
      activeVisit.url.split('#')[0]===entry.url.split('#')[0]&&!activeVisit.route&&!entry.route)){
      if(reader.querySelector('.lb-source-code:not([hidden])'))$('toggleSource').click();
      activateVisit(entry);
      restoreVisit(entry);
      return;
    }
    const value=entry.url;
    addressField.value=value;
    if(value)readWebsite(new URL(value),false);
    else {resetReader();currentTab.title='ホーム';updateTools();}
  }
  function showFailure(reason,stopped=false){
    const failure=$('browseFailure');
    failure.hidden=false;
    $('browseHome').hidden=false;
    failure.querySelector('h2').textContent=stopped?'読み込みを中止しました':'ページを開けませんでした';
    $('browseReason').textContent=reason;
    $('browseDirect').hidden=original.hidden;
    browseStatus.textContent='';
  }
  $('browseRetry').onclick=()=>{
    const url=currentEntry()?.url;
    if(url)readWebsite(new URL(url),false);
  };
  $('browseDirect').onclick=()=>{if(!original.hidden)original.click();};
  $('browseStop').onclick=()=>{
    const url=currentEntry()?.url;
    resetReader();
    if(!url)return;
    $('browseHost').textContent=new URL(url).hostname;
    if(!searchEngine(new URL(url))){original.href=url;original.hidden=false;}
    showFailure(new URL(url).hostname,true);
    updateTools();
  };
  $('browsePrev').onclick=()=>travel(-1);
  $('browseNext').onclick=()=>travel(1);
  $('browseRefresh').onclick=()=>{
    if(browseMode.value==='source'){
      currentTab.styles=null;
      browsePanel.querySelector('form').requestSubmit();
    }
  };
  // A public HTML preview has neither the site's cookie jar nor permission
  // to submit forms. Never forward sign-in fields through the HTML bridge.
  function accountPage(url){
    return url.protocol==='https:'&&!url.username&&!url.password&&
      /(?:^|\/)(?:log[-_]?in|sign[-_]?in|sign[-_]?up|register)(?:\.html?)?\/?$/i.test(url.pathname);
  }
  function openPageLink(target,from,trusted){
    if(trusted&&accountPage(target)&&from&&target.origin===new URL(from).origin&&
       target.origin!==location.origin){
      const direct=document.createElement('a');
      direct.href=target.href;
      direct.target='_self';
      direct.rel='noreferrer noopener';
      direct.click();
      return;
    }
    readWebsite(target);
  }
  function showAccountPage(url){
    const section=document.createElement('section');
    section.className='lb-site-links';
    const heading=document.createElement('h2'),note=document.createElement('p'),link=document.createElement('a');
    heading.textContent=url.hostname;
    note.textContent='ログインや登録は、ブラウザでサイトを直接開いて行ってください。';
    link.href=url.href;link.target='_self';link.rel='noreferrer noopener';
    link.textContent=url.hostname+' を開く';
    link.addEventListener('click',event=>event.stopPropagation());
    section.append(heading,note,link);
    reader.replaceChildren(section);reader.hidden=false;
    browseStatus.textContent='';
    updateTools();
  }
  reader.addEventListener('click',event=>{
    if(browseMode.value!=='source')return;
    const link=event.composedPath().find(node=>node.tagName==='A');
    if(!link||!webAddress(link.href,'about:blank'))return;
    event.preventDefault();
    const target=new URL(link.href);
    if(event.isTrusted&&(event.ctrlKey||event.metaKey||event.shiftKey)){
      const tab=makeTab(currentTab.owner,currentTab.privateMode,target.href);
      if(event.shiftKey)switchTab(tab);else drawTabs();
      return;
    }
    const root=reader.firstElementChild?.dataset.sourceBase;
    if(activeVisit&&target.href.includes('#')&&[activeVisit.url.split('#')[0],root].includes(target.href.split('#')[0])){
      jump(target.hash||'#');
      return;
    }
    const fromResults=!!link.closest('.lb-web-results');
    if(fromResults&&currentTab.searchPage)currentTab.searchPage.top=reader.scrollTop;
    if(event.isTrusted&&link.closest('.lb-youtube .lb-yt-card')&&youtubeHost(target)&&target.pathname==='/watch'){
      readWebsite(target,true,true);
      return;
    }
    openPageLink(target,root||activeVisit?.url,event.isTrusted);
  });
  const browserChanges=new MutationObserver(updateTools);
  browserChanges.observe(reader,{attributes:true,attributeFilter:['hidden']});
  function resetReader(){
    closeFind();siteSearch=null;suspendPlayer=null;
    rememberScroll();
    activeVisit=null;
    shrinkDock(false);
    disposeRunner?.();
    reading?.abort();reading=null;
    reader.replaceChildren();reader.hidden=true;
    $('browseFailure').hidden=true;
    original.hidden=true;original.removeAttribute('href');
    browseStatus.textContent='';
    tabIcon(null);
    $('browseHost').textContent='';
    menu(false);
    setLoading(false);
  }
  browseMode.addEventListener('change',()=>{
    if(currentTab){
      delete currentTab.previewTheme;
      currentTab.ytPages?.clear();currentTab.ytPending=null;currentTab.recent.clear();currentTab.styles=null;currentTab.searchPage=null;currentTab.history=[{url:''}];currentTab.position=0;
      currentTab.title=browseMode.value==='source'?'ホーム':'同じタブで開く';
    }
    resetReader();
  });
  // Editing the omnibox must not unload the current document.
  addressField.addEventListener('input',()=>{
    $('browseHost').textContent='';
    updateTools();
  });
  addressField.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.isComposing)return;
    event.preventDefault();event.stopPropagation();
    addressField.value=currentEntry()?.url||'';
    $('browseHost').textContent=addressField.value?new URL(addressField.value).hostname:'';
    addressField.blur();
    updateTools();
  });
  new MutationObserver(()=>{if(!authGate.classList.contains('is-hidden'))discardBrowserTab();})
    .observe(authGate,{attributes:true,attributeFilter:['class']});
  // Shared by detached HTML, search result parsers and the isolated live page.
  // Match explicit ad slots and dedicated ad hosts, never article keywords.
  function filterAds(root,base,watch=false){
    const slots=[
      'ins.adsbygoogle','[data-ad-slot]','[data-ad-client]','[data-ad-unit]','[data-advertisement]',
      '[data-ad-format]','[data-text-ad]','[data-ad="true"]','[data-ad=""]','[id^="div-gpt-ad-"]',
      '[id^="google_ads_iframe_"]','[id^="google_ads_frame"]','.ad','.ads','#ad','#ads','.ad-slot','.ad-container','.ad-banner',
      '.ad-unit','.advertisement','.adsbygoogle','.ad-wrapper','.ad-placement','.ad_box','.ad-box',
      '#ad-banner','#ad-container','#tads','#bottomads','.b_ad','.AdTop','.AdBottom','.sw-Card.Ad',
      '[aria-label="広告"]','[aria-label="スポンサー広告"]','[aria-label="Advertisement" i]',
      '[aria-label="Sponsored" i]','iframe[title="Advertisement" i]'
    ].join(',');
    const resources='script[src],iframe[src],img[src],img[data-src],source[src],link[href],a[href]';
    const network=/(^|\.)(?:doubleclick\.net|googlesyndication\.com|googleadservices\.com|googletagservices\.com|adservice\.google\.com|amazon-adsystem\.com|ads\.yahoo\.com|yads\.yahoo\.co\.jp|yads\.c\.yimg\.jp|ad\.yahoo\.co\.jp|adnxs\.com|criteo\.(?:com|net)|taboola\.com|outbrain\.com|ad-stir\.com|adingo\.jp|microad\.jp|i-mobile\.co\.jp)$/i;
    function filter(node){
      if(node.matches(slots)){node.remove();return;}
      const raw=node.getAttribute('src')||node.getAttribute('data-src')||node.getAttribute('href');
      if(!raw||!/^\s*(?:https?:)?\/\//i.test(raw))return;
      try{
        if(network.test(new URL(raw,base).hostname))node.remove();
      }catch{}
    }
    const candidates=slots+','+resources;
    function scan(node){
      if(node.nodeType===1&&node.matches(candidates))filter(node);
      if(node.childElementCount)for(const item of node.querySelectorAll(candidates))filter(item);
    }
    scan(root);
    if(!watch)return;
    new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='attributes'){
          const el=record.target;
          if(el.isConnected&&el.matches(candidates))filter(el);
        }else for(const node of record.addedNodes)if(node.nodeType===1&&node.isConnected)scan(node);
      }
    }).observe(root,{childList:true,subtree:true,attributes:true,
      attributeFilter:['class','id','src','href','data-src','aria-label','data-ad','data-ad-slot','data-ad-client','data-ad-unit','data-advertisement','data-ad-format','data-text-ad']});
  }
  function webAddress(value,base){
    if(!value)return '';
    try{
      const u=new URL(value,base);
      return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:'';
    }catch{return '';}
  }
  // Rebuild declarations from parsed CSS. Never attach a remote sheet or its imports.
  function readerDeclarations(input,base){
    const result=document.createElement('span').style;
    for(const prop of Array.from(input)){
      if(!/^(?:--[\w-]+|(?:background|border|font|text|line|list-style|flex|grid|column|row|align|justify|place|margin|padding|gap|box|object|outline|overflow|white-space|word|vertical-align|display|color|opacity|letter-spacing|order|aspect-ratio|float|clear|position|top|right|bottom|left|inset|transform|(?:min-|max-)?(?:width|height|inline-size|block-size)|table-layout|caption-side|empty-cells|writing-mode|text-orientation|direction|unicode-bidi|tab-size|hyphens)(?:-[a-z-]+)?)$/.test(prop))continue;
      let value=input.getPropertyValue(prop);
      if(/[\\@]|(?:image-set|image|paint|element|attr|expression|src)\s*\(/i.test(value))continue;
      if(/url\s*\(/i.test(value)){
        const match=prop==='background-image'&&/^url\("([^"]+)"\)$/i.exec(value);
        const url=match&&webAddress(match[1],base);
        if(!url)continue;
        value='url("'+url+'")';
      }
      if(prop==='position'&&!/^(relative|absolute|static)$/.test(value))continue;
      result.setProperty(prop,value,input.getPropertyPriority(prop));
    }
    return result.cssText;
  }
  function readerCSS(text,base){
    const sheet=new CSSStyleSheet();
    sheet.replaceSync(text);
    function rules(list,depth){
      let css='';
      if(depth>5)return css;
      for(const rule of list){
        if(rule.type===4){
          css+='@media '+rule.conditionText+'{'+rules(rule.cssRules,depth+1)+'}';
        }else if(rule.type===12){
          css+='@supports '+rule.conditionText+'{'+rules(rule.cssRules,depth+1)+'}';
        }else if(rule.constructor.name==='CSSLayerBlockRule'){
          css+='@layer '+rule.name+'{'+rules(rule.cssRules,depth+1)+'}';
        }else if(rule.type===1&&!/host|::|[\\{}@]/i.test(rule.selectorText)){
          const declarations=readerDeclarations(rule.style,base);
          if(declarations)css+=rule.selectorText.replace(/:root\b/g,'html')+'{'+declarations+'}';
        }
      }
      return css;
    }
    return rules(sheet.cssRules,0);
  }
  // Some server-rendered pages leave their intro fully transparent until
  // hydration starts. Check only the primary text, never unhide arbitrary nodes.
  // This helper also runs inside the isolated preview.
  function transparentIntro(body,repair){
    const main=body.querySelector('main,[role="main"]')||body.querySelector('article')||body;
    // A stalled splash can cover fully laid-out text. Only consider empty,
    // explicitly marked loaders, never a dialog, consent prompt or media.
    if(main!==body&&main.innerText?.trim()){
      const selector='#loader,#preloader,#loading,.loader,.preloader,.loading-overlay,.loading-screen,.splash-screen,[data-loader]';
      for(const mask of Array.from(body.querySelectorAll(selector)).slice(0,16)){
        if(mask.contains(main)||mask.closest('dialog,[role=dialog],[aria-modal=true],[popover]')||
           mask.textContent.trim()||mask.querySelector('a,button,input,form,video,canvas,iframe,[role=button],[tabindex]'))continue;
        const css=getComputedStyle(mask);
        if(!['fixed','absolute'].includes(css.position)||css.visibility!=='visible'||css.opacity==='0')continue;
        const r=mask.getBoundingClientRect();
        if(!innerWidth||!innerHeight||r.left>1||r.top>1||r.right<innerWidth-1||r.bottom<innerHeight-1)continue;
        if(!repair)return true;
        if(css.display!=='none')mask.style.setProperty('display','none','important');
      }
    }
    const skip='nav,aside,footer,form,dialog,details:not([open]),[role="dialog"],[role="menu"],[role="tabpanel"],[popover],[hidden],[inert],[aria-hidden="true"]';
    function firstText(selector){
      const candidates=main.querySelectorAll(selector);
      for(let i=0;i<Math.min(12,candidates.length);i++){
        const el=candidates[i];
        if(el.closest(skip)||!el.textContent.trim())continue;
        const box=el.getBoundingClientRect();
        if(box.width>=8&&box.height>=6&&getComputedStyle(el).visibility==='visible')return el;
      }
    }
    const lead=firstText('h1')||firstText('h2,p');
    if(!lead)return false;
    const faded=[];
    for(let node=lead;node;node=node.parentElement){
      if(getComputedStyle(node).opacity!=='0')continue;
      if(!repair)return true;
      // Leave live transitions and normal entrance animations in control.
      if(node.getAnimations?.().some(a=>a.playState==='running'))return true;
      faded.push(node);
    }
    for(const node of faded)node.style.setProperty('opacity','1','important');
    return false;
  }
  // Build a detached, filtered copy while CSS is in flight. The original
  // document remains intact for the sandbox and the combined styles.
  function prepareReader(doc,page){
    const base=webAddress(doc.querySelector('base[href]')?.getAttribute('href'),page)||page;
    const host=document.createElement('div'),shadow=host.attachShadow({mode:'open'});
    watchVerticalScroll(shadow,shrinkDock);
    const html=document.createElement('html'),body=document.createElement('body');
    html.append(body);
    const defaults=document.createElement('style');
    defaults.textContent='::highlight(lb-match){color:#1b1c1e;background:#ffcf44}html{display:block;background:white;color:#222;font:16px/1.6 system-ui;overflow-wrap:anywhere}body{display:block;margin:12px}img{max-width:100%;height:auto}pre{white-space:pre-wrap}';
    shadow.append(defaults,html);
    // Rebuild explicit disclosures as native controls, without running site code.
    // Use the same filtered copy for their contents and never reveal unrelated nodes.
    const panels=new Map(),triggers=new Map();
    for(const control of doc.querySelectorAll('button[aria-expanded=false],[role=button][aria-expanded=false]')){
      if(control.form||control.closest('[hidden],[inert],:disabled,a[href],[aria-hidden=true],[aria-disabled=true]'))continue;
      const label=(control.getAttribute('aria-label')||control.textContent).trim().slice(0,120);
      if(!label||pageTools.buttonLink(control,page,base))continue;
      // Some mobile headers omit aria-controls. Only accept a neighbouring
      // navigation element with an explicit menu button, never a random div.
      const id=control.getAttribute('aria-controls');
      const next=control.nextElementSibling;
      const panel=id?doc.getElementById(id):
        next?.matches('nav,[role=navigation]')&&/^(?:(?:open|show|toggle|main|site) )?(?:menu|navigation)|^(?:サイト|メイン)?メニュー/i.test(label)?next:null;
      if(!panel?.matches('div,section,nav,ul,ol,aside,p')||panel.contains(control)||control.contains(panel)||
        panels.has(panel)||panel.closest('[inert],[contenteditable],[role=dialog],dialog,[popover]')||
        panel.querySelector('form,input,select,textarea,[contenteditable]'))continue;
      if(!panel.hidden&&panel.getAttribute('aria-hidden')!=='true'&&panel.style.display!=='none')continue;
      const group=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=label;group.append(summary);
      panels.set(panel,group);triggers.set(control,group);
    }
    let count=0,images=0,limited=false;
    const maxNodes=75000;
    function copy(node,parent,depth){
      if(depth>60||++count>maxNodes){
        limited=true;return;
      }
      if(node.nodeType===3){parent.append(document.createTextNode(node.data));return;}
      if(triggers.has(node)){parent.append(triggers.get(node));return;}
      if(panels.has(node)){
        const content=document.createElement(node.localName);
        if(node.id)content.id=node.id;
        content.style.setProperty('display','block','important');
        panels.get(node).append(content);
        for(const child of node.childNodes){
          if(count>maxNodes)break;
          copy(child,content,depth+1);
        }
        return;
      }
      if(node.nodeType===1&&node.matches('button,input[type=submit i],[role=link],[role=button]')){
        const href=pageTools.buttonLink(node,page,base);
        if(href){
          const link=document.createElement('a');
          link.href=href;link.rel='noreferrer noopener';
          link.textContent=node.textContent.trim()||node.getAttribute('aria-label')||node.value||href;
          parent.append(link);
          return;
        }
      }
      if(node.nodeType!==1||node.matches('select,textarea,button,[contenteditable],input[type=hidden i],script,style,noscript,iframe,object,embed,svg,template,[hidden],dialog:not([open]),[popover],title,head,link,base'))return;
      let dest=parent;
      if(/^(H[1-6]|P|DIV|SECTION|ARTICLE|MAIN|ASIDE|HEADER|FOOTER|NAV|SPAN|FIGURE|FIGCAPTION|UL|OL|LI|DL|DT|DD|BLOCKQUOTE|PRE|CODE|STRONG|EM|B|I|SMALL|SUB|SUP|BR|HR|TABLE|THEAD|TBODY|TFOOT|TR|TD|TH|CAPTION|TIME|MARK|RUBY|RT|RP|BDI|BDO|WBR|S|U|DEL|INS|ABBR|CITE|KBD|SAMP|VAR|DFN|DETAILS|SUMMARY|ADDRESS|Q|HGROUP)$/.test(node.tagName)){
        dest=document.createElement(node.localName);
      }else if(node.tagName==='FORM'){
        dest=document.createElement('div');
      }else if(node.tagName==='CENTER'){
        dest=document.createElement('center');
      }else if(node.tagName==='INPUT'){
        if(!['search','text','submit','button'].includes(node.type))return;
        dest=document.createElement('span');
        const button=['submit','button'].includes(node.type);
        dest.textContent=button?node.getAttribute('value')||'':node.getAttribute('placeholder')||'';
        dest.setAttribute('aria-disabled','true');
        dest.title='入力や送信は元のページで行ってください。';
        dest.style.cssText=button?'display:inline-block;padding:2px 8px;background:#eee;color:#222;border-radius:3px':'display:inline-block;width:min(25em,56vw);max-width:100%;min-height:1.4em;border:1px solid #aaa;vertical-align:middle';
      }else if(node.tagName==='A'){
        const raw=node.getAttribute('href');
        const href=webAddress(raw,raw?.trim().startsWith('#')?page:base);
        if(href){
          dest=document.createElement('a');dest.href=href;dest.rel='noopener noreferrer';
        }
      }else if(node.tagName==='IMG'){
        const photo=pageTools.images.copy(node,base);
        if(!photo)return;
        images++;
        dest=photo.localName==='picture'?photo.querySelector('img'):photo;
        parent.append(photo);
      }
      if(dest!==parent){
        for(const key of ['class','id','dir','lang','width','height','colspan','rowspan','role','aria-hidden','inert']){
          if(node.hasAttribute(key))dest.setAttribute(key,node.getAttribute(key));
        }
        if(node.tagName==='DETAILS')dest.open=node.open;
        if(node.hasAttribute('style'))dest.style.cssText+=readerDeclarations(node.style,base);
        if(/^(left|center|right)$/i.test(node.getAttribute('align')))dest.style.textAlign=node.getAttribute('align');
        if(node.tagName!=='IMG')parent.append(dest);
      }
      for(const child of node.childNodes){
        if(limited&&count>maxNodes)break;
        copy(child,dest,depth+1);
      }
      if(dest!==parent&&dest.tagName==='A'&&node.querySelector('svg')&&!dest.querySelector('img')&&
         (!dest.textContent.trim()||dest.querySelector('.visually-hidden,.sr-only'))){
        const label=node.getAttribute('aria-label')||node.getAttribute('title')||dest.textContent.trim();
        if(label)dest.textContent=label;
      }
    }
    if(doc.body){
      for(const [src,dest] of [[doc.documentElement,html],[doc.body,body]]){
        for(const key of ['class','id','dir','lang'])if(src.hasAttribute(key))dest.setAttribute(key,src.getAttribute(key));
        dest.style.cssText=readerDeclarations(src.style,base);
      }
    }
    for(const child of (doc.body||doc).childNodes)copy(child,body,0);
    if(!body.textContent.trim()&&!images)throw Error();
    if(limited){
      const notice=document.createElement('p');
      notice.textContent='ページの一部を省略しました。「HTMLを見る」で取得したコード全体を確認できます。';
      body.append(notice);
    }
    return {host,shadow,html,body,base};
  }
  async function renderReader(doc,page,controller,output,draft){
    const {host,shadow,html,body,base}=draft||prepareReader(doc,page);
    let partial=false,lastYield=performance.now();
    for(const node of doc.querySelectorAll('style,link[rel~="stylesheet" i]')){
      if(node.localName==='link'){partial=true;continue;} // CSS collection already tried this URL.
      if(performance.now()-lastYield>16){
        // Return control between expensive sheets so a new navigation can cancel.
        await new Promise(resolve=>setTimeout(resolve,0));
        if(controller.signal.aborted)return;
        lastYield=performance.now();
      }
      try{
        const style=document.createElement('style');
        style.media=node.getAttribute('media')||'all';
        style.textContent=readerCSS(node.textContent,base);
        shadow.insertBefore(style,html);
      }catch{partial=true;}
    }
    output.replaceChildren(host);output.hidden=false;
    transparentIntro(body,true);
    return partial;
  }
  function isGoogleHost(url){
    return !url.port&&
      ['google.com','www.google.com','google.co.jp','www.google.co.jp'].includes(url.hostname);
  }
  function isGoogleSearch(url){
    return url.protocol==='https:'&&isGoogleHost(url)&&['/','/webhp','/search'].includes(url.pathname);
  }
  function googleNotice(result){
    const url=new URL(result.base||'https://www.google.com/');
    if(url.hostname.startsWith('consent.google.')||url.pathname.startsWith('/sorry/')||
       /id=["']captcha-form["']|action=["'][^"']*\/sorry\//i.test(result.html))
      return 'Google側で確認が必要です。';
    // A successful HTTP response may only contain a JS bootstrap page.
    // Its noscript block can include styles before the refresh directive.
    if(/\/httpservice\/retry\/enablejs/i.test(result.html)){
      const template=document.createElement('template');
      template.innerHTML=result.html;
      if(!template.content.querySelector('#search h3, #rso h3, a h3, h3 a'))
        return 'Googleから検索結果を取得できませんでした。';
    }
    return '';
  }
  const yahoo={name:'Yahoo! JAPAN',key:'p',url:'https://search.yahoo.co.jp/search'};
  const googleEngine={name:'Google',key:'q',url:'https://www.google.com/search'};
  const bingEngine={name:'Bing',key:'q',url:'https://www.bing.com/search'};
  function searchEngine(url){
    if(['https://bing.com','https://www.bing.com'].includes(url.origin)&&['/','/search','/search/'].includes(url.pathname))return bingEngine;
    if(isGoogleSearch(url))return googleEngine;
    if(['https://www.yahoo.co.jp','https://yahoo.co.jp'].includes(url.origin)&&url.pathname==='/')return yahoo;
    if(url.origin==='https://search.yahoo.co.jp'&&['/','/search','/search/'].includes(url.pathname))return yahoo;
    return null;
  }
  function searchAddress(query,engine=yahoo){
    const url=new URL(engine.url);
    url.searchParams.set(engine.key,query.trim());
    for(const [key,value] of engine.selectedFilters||[])url.searchParams.set(key,value);
    if(url.href.length>2048)throw Error('検索キーワードを短くしてください。');
    return url;
  }
  function submitSearch(query,engine=yahoo){
    if(typeof query!=='string'||!query.trim()||query.length>2048||browseMode.value!=='source')return;
    let url;
    try{url=searchAddress(query,engine);}catch(error){browseStatus.textContent=error.message;return;}
    readWebsite(url);
  }
  function searchForm(target,site){
    const form=document.createElement('form');
    form.className='lb-web-search';
    form.autocomplete='off';
    form.setAttribute('role','search');
    form.innerHTML='<label for="readerWebQuery"></label><div><input id="readerWebQuery" name="q" type="search" enterkeyhint="search" maxlength="2048" placeholder="検索キーワード" required><button type="submit" class="btn primary">検索</button></div>';
    const engine=site||searchEngine(target)||yahoo;
    const field=form.elements.namedItem('q');
    form.querySelector('label').textContent=engine.name+(site?' 内を検索':'で検索');
    field.name=engine.key;
    field.value=target.searchParams.get(engine.key)||'';
    const choices=[];
    for(const filter of site?.filters||[]){
      const control=document.createElement('select');
      control.setAttribute('aria-label',filter.label);
      control.style.cssText='max-width:100%;margin:6px 6px 0 0;font:inherit';
      if(!filter.language)control.add(new Option(filter.label+'を指定しない',''));
      for(const option of filter.options)control.add(new Option(option.label,option.code,false,filter.language&&option.selected));
      choices.push({filter,control});
      form.append(control);
    }
    form.onsubmit=event=>{
      event.preventDefault();
      const selectedFilters=[];
      for(const {filter,control} of choices){
        if(filter.options.some(item=>item.code===control.value))selectedFilters.push([filter.key,control.value]);
      }
      submitSearch(field.value,{...engine,selectedFilters});
    };
    return form;
  }
  function showSearchForm(target,message){
    const saved=currentTab.searchPage;
    if(saved?.url===target.href){
      displaySearchResults(target,saved.items,saved.raw);
      browseStatus.textContent=message+' このタブで前回取得した結果を表示しています。';
      return;
    }
    const form=searchForm(target);
    if(searchEngine(target)===yahoo){
      const box=document.createElement('section');
      box.className='lb-yh';
      box.append(yahooHeader(target,form));
      reader.replaceChildren(box);
    }else reader.replaceChildren(form);
    reader.hidden=false;
    original.hidden=true;
    browseStatus.textContent=message;
    updateTools();
  }
  function googleResultUrl(raw,base){
    const href=webAddress(raw,base);
    if(!href)return '';
    const url=new URL(href);
    if(isGoogleSearch(url))return '';
    if(isGoogleHost(url)&&url.pathname==='/url'){
      const dest=url.searchParams.get('q')||url.searchParams.get('url');
      return dest&&/^https?:\/\//i.test(dest)?webAddress(dest,base):'';
    }
    return url.href;
  }
  // Read only titles, descriptions and HTTP(S) destinations from an inert
  // response. Remote forms, scripts, styles and link targets stay out of this UI.
  function googleResults(result,target){
    const template=document.createElement('template');
    template.innerHTML=result.html;
    const doc=template.content;
    filterAds(doc,target.href);
    const seen=new Set(),items=[];
    const clean=node=>node?.textContent.replace(/\s+/g,' ').trim()||'';
    for(const heading of doc.querySelectorAll('h3,[role="heading"][aria-level="3"],.BNeawe.vvjwJb')){
      if(heading.closest('[hidden],[aria-hidden="true"],[data-text-ad],#tads,#bottomads'))continue;
      const link=heading.closest('a[href]')||heading.querySelector('a[href]');
      if(!link)continue;
      const href=googleResultUrl(link.getAttribute('href'),target.href);
      const title=clean(heading);
      if(!href||!title||seen.has(href))continue;
      const block=heading.closest('div.g,[data-snhf],.MjjYud,.tF2Cxc,.Gx5Zad,.ezO2md')||link.parentElement;
      const snippet=clean(block?.querySelector('[data-sncf],.VwiC3b,.IsZvec,.BNeawe.s3v9rd,.st'));
      items.push({title:title.slice(0,350),href,snippet:snippet.slice(0,650)});
      seen.add(href);
      if(items.length===50)break;
    }
    return items;
  }
  function listResults(result,target,engine=yahoo){
    const template=document.createElement('template');
    template.innerHTML=result.html;
    const doc=template.content;
    filterAds(doc,target.href);
    const seen=new Set(),items=[];
    const clean=node=>node?.textContent.replace(/\s+/g,' ').trim()||'';
    // Yahoo serves an ordered list to a simple HTML client, and richer
    // result cards to other clients. Extract no scripts or tracking attributes.
    const selector=engine===bingEngine?'#b_results .b_algo h2 a[href]':
      '.Algo a.sw-Card__space[href]:has(h3),#web ol>li>a[href],.sw-Card__title a[href],.sw-Card__titleInner[href],#contents h3 a[href],#contents a[href]:has(h3)';
    for(const link of doc.querySelectorAll(selector)){
      if(link.closest('[hidden],[aria-hidden="true"],[data-ad]'))continue;
      const href=webAddress(link.getAttribute('href'),target.href);
      const title=clean(link.querySelector('h3')||link);
      if(!href||!title||seen.has(href)||searchEngine(new URL(href)))continue;
      const block=link.closest('li,.sw-Card,article')||link.parentElement;
      if(engine===yahoo&&block?.matches('li,.sw-Card,article')&&
         (block.matches('.Ad,.Sponsored,[data-sponsored]')||Array.from(block.querySelectorAll('span,small,em,.ad-label')).some(n=>/^(広告|スポンサー|スポンサーリンク|Sponsored|PR)$/i.test(n.textContent.trim())&&!link.contains(n))))continue;
      const snippet=clean(block?.querySelector(engine===bingEngine?'p':'.sw-Card__summary,.sw-Card__description,:scope>div:not(:has(a))'));
      const siteName=engine===yahoo?clean(block?.querySelector('.sw-Cite__textSiteName')).slice(0,100):'';
      const icon=engine===yahoo&&block?.querySelector('.sw-Cite__favicon img')?.getAttribute('src');
      const favicon=icon&&icon.length<32768&&/^data:image\/(?:gif|png|webp|jpeg);base64,[a-z0-9+/]+=*$/i.test(icon)?icon:'';
      items.push({title:title.slice(0,350),href,snippet:snippet.slice(0,650),siteName,favicon});
      seen.add(href);
      if(items.length===50)break;
    }
    return items;
  }
  function yahooHeader(target,form){
    const header=document.createElement('div');
    header.className='lb-yh-head';
    const home=document.createElement('a');
    home.href='https://www.yahoo.co.jp/';
    home.className='lb-yh-logo';
    home.setAttribute('aria-label','Yahoo! JAPAN');
    home.innerHTML='<span>Yahoo!<small>JAPAN</small></span>';
    const logo=new Image();
    logo.alt='Yahoo! JAPAN';logo.referrerPolicy='no-referrer';
    logo.onload=()=>home.replaceChildren(logo);
    logo.src='https://i.yimg.jp/c/logo/f/2.0/yj_r_34.gif';
    const query=target.searchParams.get('p')||'';
    const tabs=document.createElement('div');
    tabs.className='lb-yh-tabs';
    const web=document.createElement('span');
    web.textContent='ウェブ';web.setAttribute('aria-current','page');
    tabs.append(web);
    for(const [label,path] of [['画像','/image/search'],['動画','/video/search'],['知恵袋','https://chiebukuro.yahoo.co.jp/search/'],
        ['地図','https://map.yahoo.co.jp/mapsearch/search'],['リアルタイム','/realtime/search'],['ニュース','https://news.yahoo.co.jp/search/'],['ショッピング','/shopping']]){
      const a=document.createElement('a'),url=new URL(path,yahoo.url);
      url.searchParams.set('p',query);
      a.textContent=label;a.href=url.href;
      tabs.append(a);
    }
    header.append(home,form,tabs);
    return header;
  }
  function yahooExtras(main,doc,target,list){
    const info=doc.querySelector('#inf,.Hits__item,.SearchResult__resultCount,.ResultCount');
    const count=info?.textContent.match(/約?[\d,]+件(?!目)/)?.[0];
    const summary=document.createElement('div');
    summary.className='lb-yh-count';
    const start=Number(target.searchParams.get('b'))||1;
    summary.textContent=(count?count+'　':'')+(1+Math.floor((Math.max(1,start)-1)/10))+'ページ目';
    list.before(summary);
    const related=document.createElement('div'),seen=new Set();
    related.className='lb-yh-related';
    for(const link of doc.querySelectorAll('#rel a[href],.RelatedSearch a[href],.RelatedKeywords a[href],a[href*="&rs="]')){
      const href=webAddress(link.getAttribute('href'),target.href);
      if(!href)continue;
      const url=new URL(href),q=url.searchParams.get('p')?.trim();
      if(searchEngine(url)!==yahoo||!q||q.length>150||seen.has(q)||q===target.searchParams.get('p'))continue;
      const a=document.createElement('a');
      a.textContent=q;a.href=searchAddress(q,yahoo).href;
      related.append(a);seen.add(q);
      if(seen.size===6)break;
    }
    if(related.childElementCount)list.before(related);
  }
  function displaySearchResults(target,items,raw){
    const engine=searchEngine(target);
    const main=document.createElement('section');
    main.className='lb-web-results lb-source-page';
    const form=searchForm(target);
    if(engine===yahoo){
      main.classList.add('lb-yh');
      main.append(yahooHeader(target,form));
    }else main.append(form);
    const list=document.createElement('ol');
    for(const item of items){
      const row=document.createElement('li');
      const site=document.createElement('small'),heading=document.createElement('h3');
      const link=document.createElement('a');
      link.href=item.href;
      link.textContent=item.title;
      const destination=new URL(item.href);
      site.textContent=destination.hostname;
      if(engine===yahoo){
        const name=item.siteName||destination.hostname.replace(/^www\./,'');
        const badge=document.createElement('span'),source=document.createElement('span'),path=document.createElement('span');
        badge.className='lb-yh-badge';badge.setAttribute('aria-hidden','true');
        badge.textContent=Array.from(name)[0]?.toUpperCase()||'';
        if(item.favicon){
          const icon=new Image(18,18);
          icon.alt='';icon.src=item.favicon;
          badge.replaceChildren(icon);
        }
        source.textContent=name;
        path.textContent=destination.origin+destination.pathname.split('/').filter(Boolean).map(part=>{
          try{return ' › '+decodeURIComponent(part);}catch{return ' › '+part;}
        }).join('');
        site.replaceChildren(badge,source,path);
      }
      heading.append(link);
      row.append(site,heading);
      if(item.snippet){
        const description=document.createElement('p');
        description.textContent=item.snippet;
        row.append(description);
      }
      list.append(row);
    }
    main.append(list);
    if(engine===yahoo&&raw){
      const template=document.createElement('template');
      template.innerHTML=raw;
      filterAds(template.content,target.href);
      yahooExtras(main,template.content,target,list);
      const nav=document.createElement('nav');
      nav.setAttribute('aria-label','検索結果のページ');
      for(const direction of ['prev','next']){
        const anchor=template.content.querySelector('a[data-cl-params*="_cl_vmodule:pagination"][data-cl-params*="_cl_link:'+direction+'"],a[rel="'+direction+'"]')||
          template.content.querySelector('a[data-cl-params*="_cl_link:'+direction+'"]');
        const href=webAddress(anchor?.getAttribute('href'),target.href);
        if(!href)continue;
        const url=new URL(href);
        if(searchEngine(url)!==yahoo||url.searchParams.get('p')!==target.searchParams.get('p'))continue;
        const link=document.createElement('a');
        link.href=href;link.textContent=direction==='next'?'次のページ →':'← 前のページ';
        nav.append(link);
      }
      if(nav.childElementCount)main.append(nav);
    }
    const wrap=document.createElement('div');
    if(raw&&browseMode.value==='source'){
      const pre=document.createElement('pre');
      pre.className='lb-source-code';pre.hidden=true;pre.tabIndex=0;pre.textContent=raw;
      wrap.append(pre);
    }
    wrap.append(main);
    reader.replaceChildren(wrap);
    reader.hidden=false;
    reader.scrollTop=0;
    original.hidden=true;
    currentTab.title=target.searchParams.get(engine.key)+' – '+engine.name;
    browseStatus.textContent=engine.name+' 検索結果 ・ '+items.length+'件';
    updateTools();
  }
  function showSource(code,name){
    if(!code.trim())throw Error('HTMLが空です。');
    const pre=document.createElement('pre');
    pre.className='lb-source-code';
    pre.tabIndex=0;
    pre.textContent=code;
    reader.replaceChildren(pre);
    reader.hidden=false;
    reader.scrollTop=0;
    currentTab.title=name;
    browseStatus.textContent=name+' ・ '+code.length.toLocaleString('ja-JP')+'文字';
    updateTools();
  }
  // Only explicit public page previews get a runner. Never execute a saved file,
  // chat attachment, or raw HTML in the admin document.
  const styledPages=new WeakMap();
  // Store the installer only. The data never crosses the preview boundary.
  const temporaryDatabases=new WeakMap();
  // Serialized into the opaque sandbox before the first remote script. No parent
  // storage, cookies, URL, DOM or credentials are copied into the frame.
  function sourceEnvironment(searchKey,primaryKey,searchDescriptor,minimumText,watchVerticalScroll,transparentIntro,installPage,findText,address,imageTools,filterAds,buttonLink,paintTab,installDatabase,searchChoices,initialTheme){
    filterAds(document,address,true);
    imageTools().watch();
    // Only this bootstrap owns the sending end. The sandbox cannot use an
    // ordinary window message to request a URL from the authenticated bridge.
    const channel=new MessageChannel();
    const send=channel.port1.postMessage.bind(channel.port1);
    parent.postMessage('lb-source-events','*',[channel.port2]);
    let pictureTimer;
    function schedulePicture(){
      clearTimeout(pictureTimer);
      pictureTimer=setTimeout(()=>{
        try{
          const canvas=paintTab(document.body,true);
          if(canvas)createImageBitmap(canvas).then(bitmap=>send({type:'tabPicture',bitmap},[bitmap])).catch(()=>{});
        }catch{}
      },180);
    }
    addEventListener('scroll',schedulePicture,true);
    addEventListener('load',schedulePicture);
    addEventListener('resize',schedulePicture);
    setTimeout(schedulePicture,1200);
    watchVerticalScroll(document,small=>{
      if(innerWidth<=700)send({type:'dock',small});
    });
    const visibleField=installPage(channel.port1,send,address,searchKey,findText,buttonLink,searchChoices);
    // A hidden dialog does not send visibilitychange to its iframe.
    let tabHidden=false;
    channel.port1.addEventListener('message',({data})=>{
      if(data?.type!=='tabHidden')return;
      tabHidden=data.hidden;
      if(tabHidden)document.querySelectorAll('audio,video').forEach(media=>media.pause());
      else schedule();
    });
    document.addEventListener('play',event=>{
      if(tabHidden&&event.target instanceof HTMLMediaElement)event.target.pause();
    },true);

    // Opaque origins expose IDBFactory but open() throws synchronously.
    // Let sites that check for support use their no-cache path.
    if(self.origin==='null'){
      try{
        Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined});
        installDatabase?.();
      }catch{}
    }
    for(const name of ['localStorage','sessionStorage']){
      try{if(window[name])continue;}catch{}
      try{
        const data=new Map();
        const storage={
          get length(){return data.size;},
          key(i){return Array.from(data.keys())[Number(i)]??null;},
          getItem(k){return data.get(String(k))??null;},
          setItem(k,v){data.set(String(k),String(v));},
          removeItem(k){data.delete(String(k));},
          clear(){data.clear();}
        };
        Object.defineProperty(window,name,{configurable:true,value:new Proxy(storage,{
          get(target,k){return k in target?target[k]:data.get(k);},
          set(target,k,v){target.setItem(k,v);return true;},
          deleteProperty(target,k){target.removeItem(k);return true;},
          ownKeys(){return Array.from(data.keys());},
          getOwnPropertyDescriptor(target,k){
            if(data.has(k))return {configurable:true,enumerable:true,value:data.get(k)};
          }
        })});
      }catch{}
    }
    // Only a small enum of theme choices can leave the document. Never copy
    // cookie strings, identifiers or credentials into the parent or bridge.
    if(self.origin==='null'){
      const prefs=new Map(),site=new URL(address);
      const folder=site.pathname.slice(0,site.pathname.lastIndexOf('/'))||'/';
      if(initialTheme) prefs.set('/\ntheme',{pair:'theme='+initialTheme.value,path:'/',until:initialTheme.until});
      function entries(){
        const now=Date.now();
        for(const [key,item] of prefs)if(item.until<=now)prefs.delete(key);
        return [...prefs.values()].filter(({path})=>site.pathname===path||
          site.pathname.startsWith(path.endsWith('/')?path:path+'/'));
      }
      try{Object.defineProperty(document,'cookie',{
        get(){return entries().sort((a,b)=>b.path.length-a.path.length).map(item=>item.pair).join('; ');},
        set(input){
          const raw=String(input);
          if(raw.length>4096||/[\x00-\x1f\x7f]/.test(raw))return;
          const [first,...parts]=raw.split(';'),pair=first.trim(),split=pair.indexOf('=');
          const key=pair.slice(0,split).trim();
          if(split<1||!key||/[\s,]/.test(key)||/^__(?:Host-|Secure-|Http-)/i.test(key))return;
          let path=folder,age,until=Infinity;
          for(const part of parts){
            const [attr,...rest]=part.split('='),value=rest.join('=').trim();
            switch(attr.trim().toLowerCase()){
              case 'httponly': return;
              case 'domain': if(value.toLowerCase().replace(/^\./,'')!==site.hostname)return;break;
              case 'path': if(value.startsWith('/'))path=value;break;
              case 'max-age': if(/^-?\d+$/.test(value))age=Number(value);break;
              case 'expires': if(!Number.isNaN(Date.parse(value)))until=Date.parse(value);break;
            }
          }
          if(age!==undefined)until=Date.now()+age*1000;
          const id=path+'\n'+key;
          const value=pair.slice(split+1).trim();
          if(until<=Date.now())prefs.delete(id);
          else{
            if(prefs.size>=64)entries();
            if(!prefs.has(id)&&prefs.size>=64)return;
            prefs.set(id,{pair:key+'='+value,path,until});
          }
          if(key==='theme'&&path==='/'){
            const theme=['light','dark','auto','system'].includes(value)&&until>Date.now()?value:null;
            send({type:'previewTheme',theme,until:Math.min(until,Date.now()+1800000)});
          }
        }
      });}catch{}
    }

    // load fires even for an empty document. Check actual layout instead, also
    // after delayed hydration or a script replacing the initial page.
    let introSince=0,interacted=false;
    addEventListener('error',event=>{
      if(!reported&&event instanceof ErrorEvent)send({type:'startupError'});
    },true);
    addEventListener('unhandledrejection',()=>{
      if(!reported)send({type:'startupError'});
    });
    for(const type of ['pointerdown','keydown'])addEventListener(type,event=>{
      if(event.isTrusted)interacted=true;
    },true);
    // Layout can finish underneath a blank screen. Do not remove overlays
    // or rewrite a site's colors: keep the reader until the live view paints.
    function dark(color){
      const rgb=/^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
      return !!rgb&&Math.max(+rgb[1],+rgb[2],+rgb[3])<=32;
    }
    function covered(body){
      // Only an empty, opaque layer above the page qualifies. A dark surface
      // containing controls, a dialog or media is a valid part of the site.
      for(let el=document.elementFromPoint(innerWidth/2,innerHeight/2);el&&el!==body&&el!==document.documentElement;el=el.parentElement){
        const css=getComputedStyle(el);
        if(!['fixed','absolute'].includes(css.position)||css.opacity!=='1'||
           css.backgroundImage!=='none'||!dark(css.backgroundColor))continue;
        const box=el.getBoundingClientRect();
        if(box.left>1||box.top>1||box.right<innerWidth-1||box.bottom<innerHeight-1)continue;
        if(el.closest('dialog,[role=dialog],[aria-modal=true],[popover]')||
           el.matches('canvas,video,img,svg,button,input,[role=button],[tabindex]')||
           el.querySelector('a,button,form,input,textarea,select,canvas,video,svg,img,iframe,[tabindex],[role=button]')||
           el.innerText?.trim())continue;
        return true;
      }
      return false;
    }
    function hiddenInk(el){
      const css=getComputedStyle(el);
      const color=css.webkitTextFillColor||css.color;
      if(css.textShadow!=='none'||parseFloat(css.webkitTextStrokeWidth)>0)return false;
      if(color==='rgba(0, 0, 0, 0)')return css.backgroundClip!=='text';
      if(!dark(color))return false;
      for(let p=el;p;p=p.parentElement){
        const layer=getComputedStyle(p);
        if(layer.backgroundImage!=='none')return false;
        if(layer.backgroundColor!=='rgba(0, 0, 0, 0)')return dark(layer.backgroundColor);
      }
      return false;
    }
    function painted(){
      const body=document.body;
      if(!body||document.readyState==='loading')return false;
      // Keep the static copy on screen while the live page initializes.
      // Recheck even if a missing module leaves the DOM completely still.
      if((!reported||(!interacted&&performance.now()<6000))&&transparentIntro(body,!!introSince&&performance.now()-introSince>=1200)){
        if(!introSince){
          introSince=performance.now();
          setTimeout(schedule,1250);
        }
        return false;
      }
      introSince=0;
      const startup=!interacted&&!scrollY&&!scrollX&&(!reported||performance.now()<6000);
      if(startup&&covered(body))return false;
      // A header can paint before the primary search form. Keep the usable
      // static form until a matching field can actually receive input.
      if(primaryKey&&!interacted){
        const usable=el=>el.name===primaryKey&&visibleField(el);
        if(searchKey)return Array.from(body.querySelectorAll('input[type=search],input[type=text],input:not([type]),textarea')).some(usable);
        if(searchDescriptor(document,address,document.baseURI,usable))return true;
        // A client-side route can replace a search shell with an article.
        if(!body.querySelector('main p,article p,[role=main] p,main video,main canvas'))return false;
      }
      // A menu or loading indicator must not replace an article already available.
      let compact=false;
      if(minimumText&&!interacted&&(!reported||performance.now()<6000)){
        const main=body.querySelector('main,[role=main]')||body.querySelector('article')||body;
        compact=main.innerText.trim().length<minimumText;
      }
      const main=body.querySelector('main,[role="main"]');
      const content=main&&!main.closest('[hidden],[aria-hidden="true"],[inert]')?main:body;
      const walk=document.createTreeWalker(content,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
      const range=document.createRange();
      for(let node=walk.nextNode();node;node=walk.nextNode()){
        const text=node.nodeType===3;
        const el=text?node.parentElement:node;
        if(text){
          if(!node.data.trim()||el.matches('script,style,noscript,template,title'))continue;
          range.selectNodeContents(node);
        }else if(!el.isContentEditable&&!el.matches('input,button,textarea,select,canvas,svg,video,audio,progress,hr')&&
                 !(el.localName==='img'&&(el.naturalWidth||el.alt))&&!el.shadowRoot)continue;
        if(compact&&!el.isContentEditable&&!el.matches('button:enabled,input:enabled,textarea:enabled,select:enabled,canvas,video')&&!el.shadowRoot)continue;
        const rect=(text?range:el).getBoundingClientRect();
        if(!rect.width||!rect.height)continue;
        if(startup&&(rect.right<=0||rect.bottom<=0||rect.left>=innerWidth||rect.top>=innerHeight))continue;
        if(el.checkVisibility){
          if(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue;
        }else{
          let p=el;
          while(p&&getComputedStyle(p).visibility==='visible'&&getComputedStyle(p).opacity!=='0')p=p.parentElement;
          if(p)continue;
        }
        if(startup&&text&&hiddenInk(el))continue;
        return true;
      }
      return false;
    }
    let reported=false,scheduled=false,recheck;
    const size=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
    let observed;
    function check(){
      scheduled=false;
      if(tabHidden||!innerWidth||!innerHeight)return;
      if(size&&observed!==document.body){
        size.disconnect();
        observed=document.body;
        if(observed)size.observe(observed);
      }
      const visible=painted();
      clearTimeout(recheck);
      // CSSOM edits need not change attributes or the dimensions of the body.
      if(!visible&&performance.now()<60000)recheck=setTimeout(schedule,1000);
      else if(visible&&!interacted&&performance.now()<6000)recheck=setTimeout(schedule,650);
      if(visible===reported)return;
      reported=visible;
      parent.postMessage(visible?'lb-source-visible':'lb-source-empty','*');
    }
    function schedule(){
      if(tabHidden||scheduled)return;
      scheduled=true;
      // An inert frame behind a scrolled static preview may be outside the
      // viewport, where the browser suspends requestAnimationFrame.
      setTimeout(check,reported?180:40);
    }
    new MutationObserver(schedule).observe(document,{childList:true,subtree:true,characterData:true,
      attributes:true});
    document.addEventListener('readystatechange',schedule);
    for(const event of ['load','DOMContentLoaded','resize','transitionend','animationend'])
      addEventListener(event,schedule,true);
    schedule();
  }
  let disposeRunner;
  function stopSourceScript(){
    closeFind();
    const frame=reader.querySelector('.lb-source-runner');
    if(!frame)return;
    const wrap=frame.parentElement;
    shrinkDock(false);
    disposeRunner?.();
    frame.remove();
    const preview=wrap.querySelector('.lb-source-page');
    const code=wrap.querySelector('.lb-source-code');
    if(preview)preview.hidden=false;
    code.hidden=!!preview;
    reader.scrollTop=Number((preview||code).dataset.scroll)||0;
    browseStatus.textContent='JavaScriptを停止しました。'+(preview?'':'元のHTMLを表示しています。');
    updateTools();
  }
  function startSourceScript(){
    const wrap=reader.firstElementChild;
    if(!wrap?.dataset.sourceBase||reader.querySelector('.lb-source-runner'))return;
    const base=new URL(wrap.dataset.sourceBase);
    const code=wrap.querySelector('.lb-source-code');
    const preview=wrap.querySelector('.lb-source-page');
    const frame=document.createElement('iframe');
    if(base.protocol!=='https:'||base.username||base.password||!('sandbox' in frame)||!('srcdoc' in frame)){
      browseStatus.textContent='このページはJavaScript実行に対応していません。';
      return;
    }
    // Recognized engines retain their own search result adapters.
    const engine=searchEngine(base);
    const searchKey=engine&&wrap.dataset.searchKey===engine.key?engine.key:'';
    frame.className='lb-source-runner';
    frame.title='JavaScriptプレビュー ・ '+base.hostname;
    frame.setAttribute('sandbox','allow-scripts');
    frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'; payment 'none'");
    frame.referrerPolicy='no-referrer';
    frame.setAttribute('credentialless','');
    const resourceBase=new URL(wrap.dataset.resourceBase||base.href);
    // Blob workers inherit the preview CSP. No remote worker entry points.
    const policy=[
      "default-src 'none'", "script-src 'unsafe-inline' https:", "style-src 'unsafe-inline' https:",
      "img-src https: data: blob:", "font-src https: data:", "media-src https: blob:",
      "connect-src "+base.origin, "frame-src 'none'", "worker-src blob:", "object-src 'none'",
      "form-action 'none'", "base-uri "+resourceBase.origin
    ].join('; ');
    const baseTag=document.createElement('base');
    baseTag.href=resourceBase.href;
    // A failed hydration sometimes leaves only a navigation bar or error
    // banner. Keep the usable server-rendered body until content is ready.
    const root=preview?.querySelector(':scope > div')?.shadowRoot;
    const main=root?.querySelector('main,[role=main]')||root?.querySelector('article');
    const length=main?.innerText?.trim().length||0;
    const minimumText=preview?.classList.contains('lb-doc')?Math.min(600,Math.ceil(preview.textContent.trim().length*.65)):
      length>=1000?Math.min(480,Math.ceil(length*.16)):0;
    const source=styledPages.get(wrap);
    const installDatabase=temporaryDatabases.get(wrap);
    const tab=currentTab;
    const savedTheme=tab.previewTheme;
    const theme=savedTheme?.origin===base.origin&&savedTheme.until>Date.now()&&!tab.privateMode
      ?{value:savedTheme.value,until:savedTheme.until}:null;
    frame.srcdoc='<!doctype html>'+(source?.head||'')+'<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+
      '"><meta name="referrer" content="no-referrer">'+baseTag.outerHTML+
      '<style>::highlight(lb-match){color:#1b1c1e;background:#ffcf44}</style><script>('+sourceEnvironment.toString()+')('+JSON.stringify(searchKey)+','+JSON.stringify(wrap.dataset.primaryKey||'')+','+pageTools.searchDescriptor.toString()+','+minimumText+','+watchVerticalScroll.toString()+','+transparentIntro.toString()+','+pageTools.installPage.toString()+','+pageTools.findText.toString()+','+JSON.stringify(base.href).replace(/</g,'\\u003c')+','+pageTools.imageTools.toString()+','+filterAds.toString()+','+pageTools.buttonLink.toString()+','+paintTab.toString()+','+(installDatabase?.toString()||'null')+','+pageTools.searchChoices.toString()+','+JSON.stringify(theme)+')<\/script>'+(source?.html||code.textContent);
    const visible=code.hidden?preview:code;
    if(visible)visible.dataset.scroll=String(reader.scrollTop);
    let deadline,events,startupError=false;
    // With no static body, keep a loader in place until the frame paints.
    const pending=preview?null:loadingView.cloneNode(true);
    if(pending){
      pending.removeAttribute('id');
      pending.querySelector('button')?.remove();
      pending.className='lb-pending-page';
      pending.querySelector('small').textContent=base.hostname;
      wrap.append(pending);
    }
    function waitForPaint(){
      frame.setAttribute('inert','');
      if(preview)preview.hidden=false;
      if(pending)pending.hidden=false;
      code.hidden=true;
      reader.scrollTop=Number((preview||code).dataset.scroll)||0;
      browseStatus.textContent=base.hostname+' ・ JavaScriptの描画を待っています…';
      clearTimeout(deadline);
      deadline=setTimeout(()=>{
        if(!frame.isConnected||reader.querySelector('.lb-source-runner')!==frame)return;
        const shell=preview?.querySelector('.lb-site-links .lb-native-open');
        if(shell){
          browseStatus.textContent='本文を表示できていません。元のサイトを新しいタブで開けます。';
          // Keep late hydration possible even after a non-critical script rejects.
          return;
        }
        if(!startupError){
          browseStatus.textContent=preview?'元の表示を維持しています。JavaScriptの描画が完了すると切り替わります。':'まだ描画中です。「実行を停止」で取得したHTMLを表示できます。';
          return;
        }
        stopSourceScript();
        browseStatus.textContent='JavaScriptで本文を表示できなかったため、'+(preview?'元の表示':'取得したHTML')+'に戻しました。';
      },12000);
      updateTools();
    }
    function onRunnerMessage(event){
      if(!browsePanel.open||!frame.isConnected||event.source!==frame.contentWindow||event.origin!=='null'||frame.hidden)return;
      if(event.data==='lb-source-events'&&!events&&event.ports.length===1){
        events=event.ports[0];
        sendToPage=message=>events.postMessage(message);
        events.onmessage=({data})=>{
          if(!browsePanel.open||!frame.isConnected||frame.hidden)return;
          if(data?.type==='previewTheme'){
            if(currentTab!==tab||tab.privateMode||!Number.isFinite(data.until))return;
            if(data.theme===null)delete tab.previewTheme;
            else if(['light','dark','auto','system'].includes(data.theme)){
              tab.previewTheme={origin:base.origin,value:data.theme,until:Math.min(data.until,Date.now()+1800000)};
            }
            return;
          }
          if(frame.hasAttribute('inert')){
            if(data?.type==='startupError')startupError=true;
            return;
          }
          if(data?.type==='tabPicture'){
            const b=data.bitmap;
            if(b instanceof ImageBitmap&&b.width===360&&b.height<=540){
              const picture=document.createElement('canvas');
              picture.width=b.width;picture.height=b.height;
              picture.getContext('2d').drawImage(b,0,0);b.close();
              tabPictures.set(currentTab,{entry:currentEntry(),picture});
            }
            return;
          }
          if(data?.type==='matches')return matches(data);
          if(data?.type==='dock'&&typeof data.small==='boolean'){
            shrinkDock(data.small);
            return;
          }
          if(data?.type==='scroll'&&Number.isFinite(data.top)){
            rememberScroll(data.top);
            return;
          }
          if(document.activeElement!==frame||navigator.userActivation?.isActive===false)return;
          if(data?.type==='findOpen')return openFind();
          if(data?.type==='travel'&&(data.step===-1||data.step===1)){
            rememberScroll(data.top);
            return travel(data.step);
          }
          if(searchKey&&data?.type==='query')return submitSearch(data.query,engine);
          if(data?.type==='anchor'&&typeof data.hash==='string')return jump(data.hash,data.top);
          if(!['link','search','route','background'].includes(data?.type)||typeof data.href!=='string')return;
          if(data.href.length>2048){browseStatus.textContent='URLが長すぎます。';return;}
          const href=webAddress(data.href,base.href);
          if(!href)return;
          const target=new URL(href);
          if(data.type==='background'){
            if(target.protocol!=='https:')return;
            makeTab(currentTab.owner,currentTab.privateMode,target.href);
            drawTabs();
            browseStatus.textContent='新しいタブに追加しました。';
            return;
          }
          if(data.type!=='link'&&target.origin!==base.origin)return;
          rememberScroll(data.top);
          if(data.type==='route'){
            if(!activeVisit||!Number.isSafeInteger(data.route))return;
            if(data.replace){
              activeVisit.url=href;activeVisit.route=data.route;
              activateVisit(activeVisit);
            }else activateVisit(addVisit(href,activeVisit.documentKey,data.route));
            return;
          }
          openPageLink(target,base.href,data.type==='link');
        };
        return;
      }
      if(event.data==='lb-source-empty'){
        if(!frame.hasAttribute('inert'))waitForPaint();
        return;
      }
      if(event.data!=='lb-source-visible'||!frame.hasAttribute('inert'))return;
      clearTimeout(deadline);
      if(preview)preview.hidden=true;
      if(pending)pending.hidden=true;
      code.hidden=true;
      startupError=false;
      frame.removeAttribute('inert');
      if(!findForm.hidden&&findMode.value==='page'&&findTerm.value)locate();
      reader.scrollTop=0;
      if(activeVisit&&(activeVisit.scroll!=null||activeVisit.url.includes('#')))restoreVisit(activeVisit);
      browseStatus.textContent=base.hostname+(installDatabase?' ・ 一時DB使用中':'')+' ・ JavaScript実行中。個人情報を入力しないでください。';
      updateTools();
    }
    disposeRunner=()=>{
      clearTimeout(deadline);
      pending?.remove();
      sendToPage=null;
      events?.close();
      window.removeEventListener('message',onRunnerMessage);
      frame.onload=null;
      disposeRunner=null;
    };
    window.addEventListener('message',onRunnerMessage);
    // A second load can be emitted by the browser while rendering srcdoc.
    // Readiness comes from the bootstrap messages, never from a load count.
    frame.onload=()=>{
      if(!frame.isConnected)return;
      if(frame.hasAttribute('inert')&&!deadline)waitForPaint();
    };
    wrap.append(frame);
    waitForPaint();
  }
  $('sourceScript').onclick=()=>{
    const enabled=!reader.querySelector('.lb-source-runner');
    setScriptPreference(enabled);
    if(enabled)startSourceScript();
    else stopSourceScript();
  };
  let resumeAfterHide=false;
  window.addEventListener('pagehide',event=>{
    suspendPlayer?.();
    resumeAfterHide=event.persisted&&!!reader.querySelector('.lb-source-runner');
    stopSourceScript();
  });
  window.addEventListener('pageshow',event=>{
    if(resumeAfterHide&&event.persisted&&currentTab&&runOnFetch.checked){
      if(browsePanel.open)startSourceScript();
      else currentTab.restart=true;
    }
    resumeAfterHide=false;
  });
  // Each tab owns both views. The raw response is always a text node,
  // never a document in the admin origin.
  $('toggleSource').onclick=()=>{
    closeFind();
    shrinkDock(false);
    const page=reader.querySelector('.lb-source-runner')||reader.querySelector('.lb-source-page'),code=reader.querySelector('.lb-source-code');
    if(!page||!code)return;
    const [leaving,entering]=page.hidden?[code,page]:[page,code];
    leaving.dataset.scroll=String(reader.scrollTop);
    leaving.hidden=true;
    entering.hidden=false;
    reader.scrollTop=Number(entering.dataset.scroll)||0;
    updateTools();
  };
  function showDocument(raw,doc,name,address){
    showSource(raw,doc?.title||name);
    if(!doc)return;
    const wrap=document.createElement('div'),pre=reader.firstElementChild;
    if(address)wrap.dataset.sourceBase=address;
    else wrap.dataset.file='1';
    pre.hidden=true;
    wrap.append(pre,doc.view);
    reader.replaceChildren(wrap);
    updateTools();
  }
  // Start LINK BASE's own modules alongside the GAS request. Never fetch
  // third-party resources until this response identifies its dependencies.
  function loadPreviewModules(){
    return {
      page:import('./browser-page.js?v=12').catch(()=>null),
      css:import('./source-css.js?v=4').catch(()=>null),
      documents:import('./source-documents.js?v=3').catch(()=>null)
    };
  }
  async function previewSource(result,target,controller,runScript,modules){
    const name=result.host||target.hostname;
    const effective=new URL(webAddress(result.base,target.href)||target.href);
    if(effective.origin===target.origin&&effective.pathname===target.pathname&&!effective.search)effective.search=target.search;
    effective.hash='';
    const address=effective.href;
    const engine=searchEngine(target);
    const search=engine&&engine===searchEngine(new URL(address));
    // Classify the response before parsing tags or requesting external styles.
    // Only HTML documents are eligible for the opaque script sandbox.
    const file=result.mime&&!['text/html','application/xhtml+xml'].includes(result.mime);
    const prepared=file?null:new DOMParser().parseFromString(result.html,'text/html');
    if(prepared)filterAds(prepared,address);
    if(accountPage(effective))return showAccountPage(effective);
    tabIcon(effective,prepared?.head);
    if(!file){
      pageTools=await modules.page;
      if(!pageTools)throw Error('ページ表示機能を読み込めませんでした。再読み込みしてください。');
      if(controller.signal.aborted||reading!==controller)return;
    }
    if(file||/embeddedData|application\/(?:ld\+)?json|__NEXT_DATA__/i.test(result.html)){
      let parsedView;
      try{
        const {documentView}=await modules.documents;
        if(controller.signal.aborted)return;
        parsedView=documentView(result,effective,controller.signal,prepared);
      }catch{/* Unknown page formats keep their original rendering path. */}
      if(controller.signal.aborted||reading!==controller)return;
      if(parsedView||file){
        showDocument(result.html,parsedView,name,file?'':address);
        if(parsedView?.article&&runScript)startSourceScript();
        return;
      }
    }
    let styleJob;
    if(prepared.querySelector('link[rel~="stylesheet" i]')||/@import\b/i.test(result.html)){
      const tools=await modules.css;
      if(controller.signal.aborted||reading!==controller)return;
      browseStatus.textContent=name+' ・ CSSを取得しています…';
      if(tools){
        currentTab.styles??=tools.styleCache();
        styleJob=tools.combineStyles(prepared,address,controller.signal,
          urls=>serverCall('fetchPublicCss',urls),currentTab.styles).catch(()=>({count:0,partial:true}));
      }else styleJob={count:0,partial:true};
    }
    const metadata=pageTools.preparePage(prepared,address);
    const nav=pageTools.siteNavigation(prepared,address,metadata.base);
    const site=!search&&pageTools.searchDescriptor(prepared,address,metadata.base);
    siteSearch=search?engine:site;
    let draft;
    if(styleJob&&!nav&&!search){
      try{draft=prepareReader(prepared,address);}catch{/* JS-only pages use the fallback below. */}
    }
    const styles=await styleJob;
    if(controller.signal.aborted||reading!==controller)return;
    showSource(result.html,name);
    const pre=reader.firstElementChild;
    const wrap=document.createElement('div'),preview=document.createElement('div');
    preview.className='lb-source-page';
    if(metadata.title)currentTab.title=metadata.title;
    // The bootstrap creates an implicit head, so the parser ignores the
    // original opening head tag. Preserve initialization metadata before it.
    const head=document.createElement('head');
    for(const {name,value} of prepared.head.attributes){
      if(/^(?:id|class|lang|dir|data-[a-z0-9_.-]+)$/.test(name))head.setAttribute(name,value);
    }
    styledPages.set(wrap,{head:head.outerHTML.slice(0,-7),html:prepared.documentElement.outerHTML});
    wrap.dataset.sourceBase=address;
    wrap.dataset.resourceBase=metadata.base;
    if(search)wrap.dataset.searchKey=engine.key;
    // Site search in a sidebar or header must never block the main article.
    if(!nav&&(search||site)){
      const content=prepared.querySelector('main,[role=main],article')||prepared.body;
      const independent=Array.from(content.querySelectorAll('article,p,li,pre,table,video,canvas,h2')).some(el=>
        !el.closest('nav,header,footer,aside,form,[hidden],[aria-hidden=true]')&&
        (el.matches('video,canvas')||el.textContent.trim()))||
        (content!==prepared.body&&!content.querySelector('form')&&content.textContent.trim());
      if(!independent)wrap.dataset.primaryKey=(site||engine).key;
    }
    wrap.append(pre,preview);
    reader.replaceChildren(wrap);
    const status=browseStatus.textContent+(result.direct?' ・ ブラウザで取得':' ・ GASで取得')+(styles?.count?' ・ CSS '+styles.count+'件を適用':'');
    browseStatus.textContent=status;
    try{
      pre.hidden=true;
      updateTools();
      // Use a trusted form outside remote styles instead of a disabled copy.
      if(search){
        for(const field of prepared.querySelectorAll('form input[name="'+engine.key+'"],form textarea[name="'+engine.key+'"]')){
          field.closest('form').querySelectorAll('input[type="submit"]').forEach(button=>button.remove());
          field.remove();
        }
      }
      let partial=false;
      if(nav){
        const panel=document.createElement('section');
        panel.className='lb-site-links';
        const heading=document.createElement('h2'),status=document.createElement('p');
        heading.textContent=metadata.title||name;
        status.textContent='本文がまだ表示されていません。ページから取得できたリンクを表示しています。';
        panel.append(heading,status);
        if(target.protocol==='https:'&&!target.username&&!target.password){
          const direct=document.createElement('button');
          direct.type='button';
          direct.className='lb-native-open';
          direct.textContent=target.hostname+' をブラウザの新しいタブで開く';
          direct.style.cssText='display:block;padding:12px 16px;margin:12px 0 18px;border:0;border-radius:12px;background:#0865cb;color:white;font:inherit;cursor:pointer';
          const destination=target.href;
          direct.addEventListener('click',event=>{
            if(event.isTrusted)window.open(destination,'_blank','noopener,noreferrer');
          });
          panel.append(direct);
        }
        if(site||search)panel.append(searchForm(target,site));
        const list=document.createElement('nav');
        list.setAttribute('aria-label','このページのリンク');
        for(const [href,text] of nav){
          const link=document.createElement('a');
          link.href=href;link.textContent=text;link.rel='noreferrer noopener';
          list.append(link);
        }
        panel.append(list);
        preview.append(panel);
      }else{
        partial=await renderReader(prepared,address,controller,preview,draft);
        if(controller.signal.aborted||reading!==controller)return;
        if((search||site)&&preview.firstElementChild)preview.prepend(searchForm(target,site));
      }
      if(runScript&&preview.firstElementChild)startSourceScript();
      if(reading===controller&&(partial||styles?.partial)&&browseStatus.textContent===status)
        browseStatus.textContent+='（一部の装飾を省略）';
    }catch{
      if(reading!==controller)return;
      if(search||site){
        preview.replaceChildren(searchForm(target,site));
        pre.hidden=true;
        browseStatus.textContent='キーワードを入力すると、ここに検索結果を表示します。';
        updateTools();
        if(runScript)startSourceScript();
        return;
      }
      preview.remove();
      pre.hidden=false;
      browseStatus.textContent='静的な本文が見つかりません。「JavaScriptを実行」で表示できる場合があります。';
      updateTools();
      if(runScript)startSourceScript();
    }
  }
  $('sourceChoose').onclick=()=>$('sourceFile').click();
  $('sourceFile').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file||browseMode.value!=='source'||!currentTab)return;
    addressField.value='';
    currentTab.ytPages?.clear();currentTab.ytPending=null;currentTab.recent.clear();currentTab.styles=null;currentTab.searchPage=null;currentTab.history=[{url:''}];currentTab.position=0;currentTab.title='HTML取得';
    resetReader();
    const controller=reading=new AbortController();
    setLoading(true,file.name);
    browseStatus.textContent='ファイルを読み込んでいます…';
    try{
      const {readSourceFile}=await import('./html-source.js?v=3');
      if(controller.signal.aborted)return;
      const code=await readSourceFile(file);
      if(controller.signal.aborted)return;
      if(/\.(?:html?|xhtml|webarchive|txt)$/i.test(file.name))return showSource(code,file.name);
      const {documentView}=await import('./source-documents.js?v=3');
      if(controller.signal.aborted)return;
      const url=new URL('file:///'+encodeURIComponent(file.name));
      showDocument(code,documentView({html:code,mime:'text/plain'},url,controller.signal),file.name);
    }catch(error){
      if(!controller.signal.aborted)browseStatus.textContent=error.message||'ファイルを読み取れませんでした。';
    }finally{if(reading===controller)setLoading(false);}
  };
  $('copySource').onclick=async()=>{
    const pre=reader.querySelector('.lb-source-code');
    if(!pre)return;
    try{
      await navigator.clipboard.writeText(pre.textContent);
      if(pre.isConnected)browseStatus.textContent='コピーしました。';
    }catch{
      if(!pre.isConnected)return;
      if(pre.hidden)$('toggleSource').click();
      window.getSelection().selectAllChildren(pre);
      browseStatus.textContent='コードを選択しました。端末のコピー操作を使ってください。';
    }
  };
  $('saveSource').onclick=()=>{
    const pre=reader.querySelector('.lb-source-code');
    if(!pre)return;
    const name=pre.parentElement.dataset.file?'source.txt':'source.html.txt';
    const text=pre.textContent;
    sendFile(name,text);
    if(!currentTab.privateMode){
      downloads.unshift({title:name,url:currentEntry()?.url||currentTab.title,text});
      downloads.splice(10);
    }
  };
  $('clearSource').onclick=()=>{
    addressField.value='';
    browseMode.dispatchEvent(new Event('change'));
  };
  // Keep a short, memory-only back/forward cache while this dialog is open.
  // No query URLs, user files, live DOM, cookies or input values are stored.
  function rememberResponse(url,result){
    if(url.search||result.direct||!result.html||result.html.length>2400000)return;
    const cache=currentTab.recent;
    cache.delete(url.href);
    cache.set(url.href,{time:Date.now(),result});
    let total=0,count=0;
    for(const [key,record] of Array.from(cache).reverse()){
      total+=record.result.html.length;
      if(++count>10||total>4000000)cache.delete(key);
    }
  }
  async function pageRequest(url,historyMove,signal){
    const cached=currentTab.recent.get(url.href);
    if(historyMove&&cached&&Date.now()-cached.time<120000)return cached.result;
    currentTab.recent.delete(url.href);
    try{
      return await serverCall('fetchPublicHtml',url.href);
    }catch(error){
      // Do not retry authorization failures, quota responses or HTTP denials.
      if(signal.aborted||!/GASからサイトに接続できませんでした|取得先が HTTP 50[0234] |HTMLが空です/.test(error.message))throw error;
      const {readPublicPage}=await import('./browser-page.js?v=12');
      const result=await readPublicPage(url,signal).catch(()=>null);
      if(result)return result;
      throw error;
    }
  }
  // Direct MP4s stay in the browser. Never send signed media links to GAS.
  function showMp4(target,controller){
    const wrap=document.createElement('div'),video=document.createElement('video'),message=document.createElement('p');
    wrap.className='lb-mp4-page';
    video.controls=true;video.playsInline=true;video.preload='metadata';
    video.setAttribute('aria-label','MP4 動画');
    message.setAttribute('role','status');
    message.textContent='MP4';
    video.onerror=()=>{message.textContent='MP4を読み込めませんでした。リンクの有効期限と動画の公開設定を確認してください。';};
    suspendPlayer=()=>video.pause();
    controller.signal.addEventListener('abort',()=>{
      video.onerror=null;video.pause();video.removeAttribute('src');video.load();
    },{once:true});
    wrap.append(video,message);
    reader.replaceChildren(wrap);reader.hidden=false;
    currentTab.title=target.pathname.split('/').pop()||'MP4';
    video.src=target.href;
    updateTools();
  }
  function showImagePage(target,controller){
    const view=document.createElement('div'),image=new Image();
    view.className='lb-image-page';
    image.referrerPolicy='no-referrer';
    image.alt=target.pathname.split('/').pop()||target.hostname;
    image.tabIndex=0;
    image.setAttribute('role','button');
    image.setAttribute('aria-label','画像を実寸で表示');
    image.onclick=()=>{
      const natural=view.classList.toggle('natural');
      image.setAttribute('aria-label',natural?'画面に合わせる':'画像を実寸で表示');
    };
    image.onkeydown=event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();image.click();}
    };
    image.onload=()=>{
      if(controller.signal.aborted)return;
      currentTab.title=image.alt+' ('+image.naturalWidth+' × '+image.naturalHeight+')';
      updateTools();
    };
    image.onerror=()=>{
      if(controller.signal.aborted)return;
      reader.replaceChildren();reader.hidden=true;
      showFailure('この画像を読み込めませんでした。');
      updateTools();
    };
    controller.signal.addEventListener('abort',()=>{
      image.onload=image.onerror=null;image.removeAttribute('src');
    },{once:true});
    image.src=target.href;
    view.append(image);reader.replaceChildren(view);reader.hidden=false;
  }
  const youtubeSearch={name:'YouTube',key:'search_query',url:'https://www.youtube.com/results'};
  const youtubeHost=url=>/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(url.hostname);
  const loadYouTube=()=>import('./browser-youtube.js?v=37');
  function rememberCatalog(tab,result){
    const pages=tab.ytPages??=new Map();
    pages.delete(result.catalog);
    pages.set(result.catalog,{result,time:Date.now()});
    if(pages.size>8)pages.delete(pages.keys().next().value);
    tab.searchPage=result;
  }
  function recentCatalog(tab,key,historyMove){
    if(!key)return;
    if(historyMove&&tab.searchPage?.catalog===key)return tab.searchPage;
    const saved=tab.ytPages?.get(key);
    if(saved&&Date.now()-saved.time<60000)return saved.result;
    tab.ytPages?.delete(key);
  }
  function youtubeRequest(tab,url,signal){
    const jobs=tab.ytPending??=new Map();
    const key=url.href;
    let job=jobs.get(key);
    if(!job){
      job=pageRequest(url,false,signal).finally(()=>jobs.delete(key));
      jobs.set(key,job);
    }
    return job;
  }
  async function showYouTube(url,controller,runScript,historyMove,playOnOpen=false){
    const {youtubeRoute,youtubeView,youtubeItems,youtubeWebItems,youtubeCollection,shortMemory}=await loadYouTube();
    const route=youtubeRoute(url);
    if(!route)return false;
    const owner=adminSession.getItem(ADMIN_TOKEN_KEY);
    const stale=()=>controller.signal.aborted||!owner||currentTab?.owner!==owner||adminSession.getItem(ADMIN_TOKEN_KEY)!==owner;
    if(stale())return true;
    const form=searchForm(url,youtubeSearch);
    form.querySelector('label').textContent='YouTubeで検索';
    const tab=currentTab;
    const hit=recentCatalog(tab,route.catalog,historyMove);
    if(hit)tab.searchPage=hit;
    const cached=tab.searchPage;
    const extra={
      channelFeed:async href=>{
        const target=new URL(href);
        const channel=youtubeRoute(target);
        if(stale()||target.origin!=='https://www.youtube.com'||!channel?.catalog||!/^\/(?:@|channel\/|user\/|c\/)/.test(target.pathname))throw Error();
        return youtubeCollection(channel,u=>youtubeRequest(tab,u,controller.signal),stale);
      },
      library:tab.privateMode?(tab.privateLibrary??={}):videoLibrary,
      playOnOpen,privateMode:tab.privateMode, tab:tab.videoTools??={},
      go:target=>{if(!stale()&&currentTab===tab&&youtubeRoute(target))readWebsite(target)}
    };
    if(route.feed||route.short)extra.seen=shortMemory(extra.library,tab.privateMode);
    const {view,render,searchingWeb,suspend}=youtubeView(url,route,form,runScript,controller.signal,cached?.catalog?cached.items:[],currentTab.mediaFiles??=new Map(),extra);
    suspendPlayer=suspend;
    const wrap=document.createElement('div');
    wrap.append(view);
    reader.replaceChildren(wrap);
    reader.hidden=false;
    reader.scrollTop=0;
    const query=url.searchParams.get('search_query')?.trim();
    currentTab.title=query?query+' – YouTube':'YouTube';
    original.href=url.href;original.hidden=false;
    browseStatus.textContent='';
    setLoading(false);
    if(!route.catalog)return true;
    if(route.feed||/^\/(?:@|channel\/|user\/|c\/)/.test(url.pathname)){
      if(route.feed)currentTab.title='ショート – YouTube';
      const remaining=hit&&route.feed?cached.items.filter(item=>!extra.seen.has(item.id)):cached?.items;
      if(hit&&remaining.length){render(remaining)}
      else{
        const {items,issue}=await youtubeCollection(route,target=>youtubeRequest(tab,target,controller.signal),stale,extra.seen);
        if(stale())return true;
        if(items.length)rememberCatalog(tab,{catalog:route.catalog,items});
        render(items,false,issue);
      }
      if(activeVisit?.scroll!=null)reader.scrollTop=activeVisit.scroll;
      return true;
    }
    if(hit){
      render(cached.items,cached.fromWeb,'',cached.source);
    }else{
      let items=[],fromWeb=false,issue='',canSearch=true,source='';
      function report(error){
        const message=String(error?.message||'');
        if(/管理者ログイン|ログインし直|パスワード認証/.test(message)){
          issue='管理者として再ログインしてください';canSearch=false;
        }else if(/取得が集中|取得処理が集中|ロックのタイムアウト|GASブリッジの準備|GASから.*秒以内/.test(message)){
          issue='検索が混み合っています';canSearch=false;
        }else issue='検索先に接続できませんでした';
      }
      try{
        const catalog=new URL(route.catalog);
        if(query&&catalog.pathname==='/results'){
          catalog.searchParams.set('hl','ja');
          catalog.searchParams.set('gl','JP');
          catalog.searchParams.set('app','desktop');
        }
        const response=await youtubeRequest(tab,catalog,controller.signal);
        if(stale())return true;
        const base=new URL(response.base||route.catalog);
        // Only describe the response shape. Do not expose remote HTML, cookies or redirect URLs.
        if(!youtubeRoute(base)||base.pathname!==catalog.pathname){
          source='YouTube の検索ページから別のページに転送されました。';
        }else if(typeof response.html==='string'){
          const html=response.html;
          items=youtubeItems(html);
          const found=items.filter(item=>item.id).length;
          const kind=found?'動画 '+found+' 件':/captcha|unusual traffic|ロボットではない/.test(html)&&!html.includes('ytInitialData')?'確認ページ':
            !html.includes('ytInitialData')?'初期データなし':/videoRenderer|videoWithContextRenderer|lockupViewModel/.test(html)?'未対応の動画データ':'動画データなし';
          source='YouTube 検索 ・ '+kind+'（'+html.length.toLocaleString('ja-JP')+' 文字）';
        }else source='YouTube 検索 ・ HTML なし';
      }catch(error){
        report(error);
        const status=String(error?.message||'').match(/HTTP (\d{3})\b/);
        source='YouTube 検索 ・ '+(status?status[0]:issue);
      }
      if(stale())return true;
      // A successful HTTP response can contain only the YouTube app shell.
      // Preserve real video results, and never forward account URLs, filters or tokens.
      if(query&&url.pathname==='/results'&&canSearch&&!items.some(item=>item.id||item.channelCard)){
        searchingWeb();
        try{
          const search=searchAddress(query+' site:youtube.com/watch');
          const response=await pageRequest(search,false,controller.signal);
          if(stale())return true;
          if(searchEngine(new URL(response.base||search.href))===yahoo&&typeof response.html==='string'){
            const videos=youtubeWebItems(listResults(response,search));
            if(videos.length){items=videos;fromWeb=true;}
            issue='';
          }else issue='検索先で確認が必要です';
        }catch(error){report(error);}
      }
      if(stale())return true;
      render(items,fromWeb,issue,source);
      if(items.length)rememberCatalog(tab,{catalog:route.catalog,items,fromWeb,source});
    }
    if(!stale()&&activeVisit?.scroll!=null)reader.scrollTop=activeVisit.scroll;
    return true;
  }
  async function readWebsite(target,remember=true,playOnOpen=false){
    if(!currentTab)return;
    const js=currentTab.privateMode?null:siteScripts.get(target.origin);
    const runScript=browseMode.value==='source'&&(js?js==='on':runOnFetch.checked);
    if(target.protocol==='http:')target.protocol='https:';
    if(runScript&&youtubeHost(target))connectForYouTube();
    if(currentTab.previewTheme?.origin!==target.origin)delete currentTab.previewTheme;
    const displayUrl=target.href;
    target.hash=''; // Never forward fragment data to the GAS bridge.
    const engine=searchEngine(target);
    const results=engine&&target.pathname.startsWith('/search')&&!!target.searchParams.get(engine.key)?.trim();
    resetReader();
    if(remember&&currentEntry().url!==displayUrl)addVisit(displayUrl);
    activeVisit=currentEntry();
    // A full load gets fresh route state. A previous frame's state is gone.
    activeVisit.documentKey={};
    activeVisit.route=0;
    const visit=activeVisit;
    addressField.blur();
    addressField.value=displayUrl;
    addressField.scrollLeft=0;
    $('browseHost').textContent=target.hostname;
    currentTab.title=target.hostname;
    updateTools();
    if(engine){
      original.hidden=true;
      original.removeAttribute('href');
      if(!remember&&results&&currentTab.searchPage?.url===target.href){
        const saved=currentTab.searchPage;
        tabIcon(target,saved.raw);
        displaySearchResults(target,saved.items,saved.raw);
        reader.scrollTop=saved.top;
        return;
      }
      if(engine===yahoo&&!results&&target.hostname==='search.yahoo.co.jp')return showSearchForm(target,'キーワードを入力すると、ここに検索結果を表示します。');
    }else{
      original.href=displayUrl;original.hidden=false;original.target='_self';
    }
    if(accountPage(target))return showAccountPage(new URL(displayUrl));
    const controller=reading=new AbortController();
    if(!engine&&!youtubeHost(target)&&/\.mp4$/i.test(target.pathname)&&target.protocol==='https:'&&!target.username&&!target.password){
      return showMp4(new URL(displayUrl),controller);
    }
    setLoading(true,target.hostname);
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    browseStatus.textContent=results?engine.name+'で検索しています…':runScript?'HTMLを取得後にJavaScriptを実行します…':'GASでHTMLを取得しています…';
    try{
      if(youtubeHost(target)&&await showYouTube(new URL(displayUrl),controller,runScript,!remember,playOnOpen))return;
      const modules=results?null:loadPreviewModules();
      const result=await pageRequest(target,!remember,controller.signal);
      if(controller.signal.aborted||token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      if(typeof result?.html!=='string'||!result.html.trim())throw Error('HTMLが空です。');
      if(!results&&result.base){
        const finalUrl=new URL(result.base,target.href);
        if(youtubeHost(finalUrl)&&await showYouTube(finalUrl,controller,runScript,false))return;
      }
      if(results)tabIcon(new URL(webAddress(result.base,target.href)||target.href),
        !result.mime||/^(?:text\/html|application\/xhtml\+xml)$/.test(result.mime)?result.html:'');
      if(results&&engine!==searchEngine(new URL(result.base||target.href))){
        return showSearchForm(target,engine.name+'側で確認が必要です。');
      }
      const notice=engine===googleEngine&&googleNotice(result);
      if(notice){
        showSearchForm(target,notice);
        return;
      }
      if(results){
        const items=engine===googleEngine?googleResults(result,target):listResults(result,target,engine);
        if(items.length){
          currentTab.searchPage={url:target.href,items,raw:result.html,top:0};
          return displaySearchResults(target,items,result.html);
        }
        return showSearchForm(target,'この応答には表示できる検索結果がありません。');
      }
      rememberResponse(target,result);
      await previewSource(result,target,controller,runScript,modules);
      if(visit===activeVisit&&!controller.signal.aborted&&(visit.scroll!=null||visit.url.includes('#')))restoreVisit(visit);
    }catch(error){
      if(controller.signal.aborted||token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      const reason=(error.message||'HTMLを取得できませんでした。').replace(/^(?:Exception|Error):\s*/,'');
      if(engine)showSearchForm(target,reason);
      else if(reason.includes('HTML形式またはテキスト形式')&&/\.(png|jpe?g|webp|gif|avif|apng|bmp|ico)$/i.test(target.pathname)){
        browseStatus.textContent='';
        showImagePage(target,controller);
      }else showFailure(reason);
    }finally{
      if(reading===controller)setLoading(false);
    }
  }
  browsePanel.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();
    navigateWeb(addressField.value,browseStatus);
  });

  // Login-screen support is separate from regular direct chats and normal authentication.
  const loginSupportPanel=document.createElement('section');
  loginSupportPanel.id='adminLoginSupportPanel';
  loginSupportPanel.className='lb-login-support-admin';
  loginSupportPanel.innerHTML='<h2>ログイン前チャット</h2><p>指定したブラウザのログイン画面だけに個別チャットを表示します。通常のログイン権限は変更しません。チャットは開始から最長6時間、直近40件までの一時保存です。</p><section class="lb-login-support-presence"><h3>ログイン画面に接続中のブラウザ</h3><p>初めてサイトを開いた人も、こちらから選択できます。表示されるIDはログイン前チャット専用です。</p><label for="adminLoginSupportPresence">接続中のブラウザ</label><div class="lb-login-support-actions"><select id="adminLoginSupportPresence"><option value="">接続中のブラウザを選択</option></select><button type="button" id="adminLoginSupportRefresh">更新</button></div><small id="adminLoginSupportPresenceStatus" role="status"></small></section><form id="adminLoginSupportTarget"><label for="adminLoginSupportBrowser">対象のブラウザID</label><input id="adminLoginSupportBrowser" required maxlength="100" pattern="[A-Za-z0-9_-]{8,100}" autocomplete="off" spellcheck="false"><div class="lb-login-support-actions"><button type="submit">確認</button><button id="adminLoginSupportStart" type="button">チャットを開始</button><button id="adminLoginSupportEnd" class="danger" type="button" disabled>終了する</button></div></form><p id="adminLoginSupportStatus" role="status" aria-live="polite"></p><div id="adminLoginSupportThread" class="lb-login-support-thread" hidden><div id="adminLoginSupportMessages" class="lb-login-support-messages" role="log" aria-label="ログイン前チャット"></div><form id="adminLoginSupportSend" class="lb-login-support-compose"><label for="adminLoginSupportText">メッセージ</label><textarea id="adminLoginSupportText" rows="2" maxlength="500" required placeholder="メッセージを入力"></textarea><button type="submit">送信</button></form></div>';
  mountAdminSettingsPanel(loginSupportPanel,'ログイン前チャット','sideLoginSupport');
  let adminSupport={active:false},adminSupportBusy=false,adminSupportGeneration=0,adminSupportOwner='';
  const supportBrowser=$('adminLoginSupportBrowser'),supportStatus=$('adminLoginSupportStatus');
  const supportSend=$('adminLoginSupportSend'),supportText=$('adminLoginSupportText');


  const supportPresence=$('adminLoginSupportPresence'),supportPresenceStatus=$('adminLoginSupportPresenceStatus');
  let supportPresenceBusy=false,supportPresenceEpoch=0;
  async function refreshAdminSupportPresence(){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(!token||!loginSupportPanel.open||document.hidden||supportPresenceBusy)return;
    const epoch=supportPresenceEpoch;
    supportPresenceBusy=true;
    try{
      const result=await serverCall('listPreLoginSupportBrowsers');
      if(epoch!==supportPresenceEpoch||token!==adminSession.getItem(ADMIN_TOKEN_KEY)||!loginSupportPanel.open)return;
      if(!Array.isArray(result?.browsers))throw Error('一覧の応答形式が不正です。');
      const rows=result.browsers.filter(row=>typeof row?.browserId==='string'&&/^pre-[0-9a-f]{64}$/.test(row.browserId)&&Number.isFinite(row.lastSeen));
      const selected=supportPresence.value;
      supportPresence.replaceChildren(new Option('接続中のブラウザを選択',''),...rows.map(row=>new Option('ID '+row.browserId+' ｜ '+new Date(row.lastSeen).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Tokyo'}),row.browserId)));
      if(rows.some(row=>row.browserId===selected))supportPresence.value=selected;
      supportPresenceStatus.textContent=rows.length?'直近2分以内の接続：'+rows.length+'件':'現在、接続中のブラウザはありません。';
    }catch(error){if(epoch===supportPresenceEpoch&&token===adminSession.getItem(ADMIN_TOKEN_KEY)&&loginSupportPanel.open)supportPresenceStatus.textContent='接続一覧を取得できませんでした。GASの更新を確認してください。';}
    finally{if(epoch===supportPresenceEpoch)supportPresenceBusy=false;}
  }
  $('adminLoginSupportRefresh').addEventListener('click',()=>void refreshAdminSupportPresence());
  supportPresence.addEventListener('change',()=>{
    const value=supportPresence.value;
    if(!value||adminSupportBusy)return;
    supportBrowser.value=value;resetAdminLoginSupport();adminSupportOwner=adminSession.getItem(ADMIN_TOKEN_KEY)||'';
    supportPresence.value=value;void adminLoginSupportAction('read');
  });

  function paintAdminLoginSupport(data){
    adminSupport=data?.active===true&&typeof data.sessionId==='string'?data:{active:false};
    $('adminLoginSupportThread').hidden=!adminSupport.active;
    $('adminLoginSupportEnd').disabled=adminSupportBusy||!adminSupport.active;
    $('adminLoginSupportStart').disabled=adminSupportBusy||adminSupport.active;
    supportPresence.disabled=adminSupportBusy;
    if(!adminSupport.active){const host=$('adminLoginSupportMessages');host.replaceChildren();delete host.dataset.lbSupportMessages;return;}
    window.LinkBaseLoginSupport.render($('adminLoginSupportMessages'),adminSupport.messages,'admin');
  }
  function resetAdminLoginSupport(clearTarget=false){
    adminSupportGeneration++;adminSupportBusy=false;adminSupportOwner='';
    if(clearTarget){supportPresenceEpoch++;supportPresenceBusy=false;supportPresence.replaceChildren(new Option('接続中のブラウザを選択',''));supportPresenceStatus.textContent='';}
    if(clearTarget)supportBrowser.value='';
    supportBrowser.readOnly=false;supportText.value='';supportStatus.textContent='';
    for(const button of loginSupportPanel.querySelectorAll('button'))button.disabled=false;
    paintAdminLoginSupport(null);
  }
  function openAdminLoginSupport(browser=''){
    if(!adminSession.getItem(ADMIN_TOKEN_KEY))return;
    resetAdminLoginSupport();if(browser)supportBrowser.value=browser;
    adminSupportOwner=adminSession.getItem(ADMIN_TOKEN_KEY);
    loginSupportPanel.showModal();
    void refreshAdminSupportPresence();
    if(supportBrowser.checkValidity())void adminLoginSupportAction('read');
  }
  async function adminLoginSupportAction(action){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(!token||!loginSupportPanel.open||adminSupportBusy||!supportBrowser.reportValidity())return;
    const browser=supportBrowser.value,gen=++adminSupportGeneration,expected=adminSupport.sessionId||'';
    const valid=()=>gen===adminSupportGeneration&&token===adminSession.getItem(ADMIN_TOKEN_KEY)&&loginSupportPanel.open&&supportBrowser.value===browser;
    if(action==='send'&&!supportText.value.trim())return;
    if(action==='close'&&!confirm('このブラウザとのログイン前チャットを終了しますか？'))return;
    adminSupportBusy=true;supportBrowser.readOnly=true;
    for(const button of loginSupportPanel.querySelectorAll('button'))button.disabled=true;
    const draft=supportText.value;
    try{
      const result=await serverCall('adminLoginSupport',browser,action,action==='send'?draft:'',expected);
      if(!valid())return;
      if(action==='send'&&supportText.value===draft)supportText.value='';
      paintAdminLoginSupport(result);
      supportStatus.textContent=adminSupport.active?'配信中：対象ブラウザのログイン画面で表示されます。':'チャットは停止しています。';
    }catch(error){if(valid())supportStatus.textContent='操作できませんでした：'+(error.message||'通信エラー');}
    finally{
      if(gen===adminSupportGeneration){adminSupportBusy=false;supportBrowser.readOnly=false;for(const button of loginSupportPanel.querySelectorAll('button'))button.disabled=false;paintAdminLoginSupport(adminSupport);}
    }
  }
  $('sideLoginSupport').addEventListener('click',()=>openAdminLoginSupport());
  $('adminLoginSupportTarget').addEventListener('submit',event=>{event.preventDefault();void adminLoginSupportAction('read');});
  $('adminLoginSupportStart').addEventListener('click',()=>void adminLoginSupportAction('start'));
  $('adminLoginSupportEnd').addEventListener('click',()=>void adminLoginSupportAction('close'));
  supportSend.addEventListener('submit',event=>{event.preventDefault();void adminLoginSupportAction('send');});
  supportBrowser.addEventListener('input',()=>{supportPresence.value='';resetAdminLoginSupport();adminSupportOwner=adminSession.getItem(ADMIN_TOKEN_KEY)||'';});
  const adminSupportObserver=new MutationObserver(()=>{if(loginSupportPanel.hidden)resetAdminLoginSupport(true);});
  adminSupportObserver.observe(loginSupportPanel,{attributes:true,attributeFilter:['hidden']});
  setInterval(()=>{
    if(!loginSupportPanel.open||document.hidden)return;
    if(adminSupportOwner!==(adminSession.getItem(ADMIN_TOKEN_KEY)||'')){resetAdminLoginSupport(true);return;}
    if(adminSupport.active)void adminLoginSupportAction('read');
  },5000);
  setInterval(()=>{if(loginSupportPanel.open&&!document.hidden)void refreshAdminSupportPresence();},15000);

  // Settings use the existing Finder navigation and keep the original controls and listeners.
  const adminSettingsPanel=$('adminSettingsPanel');
  mountAdminSettingsPanel(adminSettingsPanel,'設定','sidebarSettingsFolder');
  $('sidebarSettingsFolder').addEventListener('click',()=>{
    if(adminSession.getItem(ADMIN_TOKEN_KEY))adminSettingsPanel.showModal();
  });
  for(const [panelId,title,triggerId] of [
    ['displayModeDialog','表示設定','displayModeSettings'],
    ['lbDeviceChatDialog','通知設定','lbDeviceChatSettings'],
    ['staffBrowserDialog','サブブラウザを設定','staffBrowserSettings'],
    ['adminHelp','管理者機能の使い方','openAdminHelp'],
    ['adminSidebarCustomizePage','サイドバーのカスタマイズ','adminSidebarCustomize'],
    ['adminBulkLogoutPage','一括ログアウト','adminBulkLogoutSettings']
  ]){
    const panel=$(panelId);
    mountAdminSettingsPanel(panel,title,triggerId);
    const show=panel.showModal;
    panel.showModal=()=>{
      if(!adminSession.getItem(ADMIN_TOKEN_KEY))return;
      show();
      $('sidebarSettingsFolder').classList.add('selected');
      panel.querySelector('input:not([disabled]):not([hidden]),button:not([disabled]):not([hidden])')?.focus({preventScroll:true});
    };
    // Programmatic closes during logout must never reopen an authenticated screen.
    panel.close=()=>{if(panel.hidden)return;panel.hidden=true;panel.classList.remove('open');};
    panel.querySelectorAll('form[data-lb-settings-complete]').forEach(form=>form.addEventListener('submit',event=>{
      event.preventDefault();
      if(adminSession.getItem(ADMIN_TOKEN_KEY))adminSettingsPanel.showModal();
    }));
  }
  $('adminBulkLogoutSettings').addEventListener('click',()=>$('adminBulkLogoutPage').showModal());




  const pageGroupsPanel=document.createElement('section');pageGroupsPanel.id='pageGroupsPanel';
  pageGroupsPanel.innerHTML='<h2>同じページの集計設定</h2><p>URLが違っても同じページを開くリンクを選び、共通の集計ページ名を設定します。過去のログ分析にも適用します。</p><p>例：リンクAが3回、Bが5回なら、同じページとして8回に合算します。クリック履歴やリンク先URLは変更しません。</p><div class="page-group-toolbar"><label>リンクを検索<input id="pageGroupSearch" type="search" placeholder="タイトル・URL・集計ページ名"></label><button id="pageGroupsReload" type="button">再読み込み</button></div><div id="pageGroupFilters"><button type="button" data-group-filter="all" aria-pressed="true">すべて</button><button type="button" data-group-filter="ungrouped" aria-pressed="false">未設定</button><button type="button" data-group-filter="grouped" aria-pressed="false">設定済み</button><button type="button" data-group-filter="selected" aria-pressed="false">選択中だけ</button></div><div class="page-group-editor"><label>集計ページ名<input id="pageGroupName" maxlength="80" list="pageGroupNames" placeholder="例：いつものゲーム"><datalist id="pageGroupNames"></datalist></label><button id="pageGroupSave" type="button">選択したリンクをまとめる</button><button id="pageGroupRemove" type="button">選択したリンクの設定を解除</button><button id="pageGroupClear" type="button">選択をクリア</button></div><p id="pageGroupStatus" role="status"></p><p id="pageGroupSelected"></p><div class="page-group-table-wrap"><table><thead><tr><th><input id="pageGroupSelectVisible" type="checkbox" aria-label="検索結果のリンクを選択"></th><th>リンク</th><th>集計ページ名</th><th>個別の閲覧数</th></tr></thead><tbody id="pageGroupRows"></tbody></table></div><h3>ページごとの累計閲覧数</h3><p>下の件数は保存済みの閲覧数の合計です。ログ分析のランキングは直近30日のクリックで集計します。</p><div id="pageGroupTotals"></div>';
  mountAdminSettingsPanel(pageGroupsPanel,'同じページの集計設定','sidePageGroups');
  let pageGroupLinks=[],pageGroupSelected=new Set(),pageGroupBusy=false,pageGroupLoad=0,pageGroupFilter='all';
  document.querySelectorAll('[data-group-filter]').forEach(button=>button.onclick=()=>{pageGroupFilter=button.dataset.groupFilter;document.querySelectorAll('[data-group-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));paintPageGroups();});
  function filteredPageGroupLinks(){
    const q=$('pageGroupSearch').value.trim().toLowerCase();
    return pageGroupLinks.filter(link=>[link.title,link.url,link.group,link.id].join(' ').toLowerCase().includes(q)&&(pageGroupFilter==='all'||pageGroupFilter==='ungrouped'&&!link.group||pageGroupFilter==='grouped'&&!!link.group||pageGroupFilter==='selected'&&pageGroupSelected.has(link.id))).sort((a,b)=>String(a.group||'').localeCompare(String(b.group||''),'ja')||String(a.title).localeCompare(String(b.title),'ja'));
  }
  function syncPageGroupSelection(){
    $('pageGroupSelected').textContent='選択中：'+pageGroupSelected.size+'件（1回につき200件まで）'+(pageGroupSelected.size?' — '+pageGroupLinks.filter(link=>pageGroupSelected.has(link.id)).slice(0,5).map(link=>link.title).join('・')+(pageGroupSelected.size>5?' ほか':'' ):'');
    const visible=filteredPageGroupLinks(),selected=visible.filter(link=>pageGroupSelected.has(link.id)).length;
    $('pageGroupSelectVisible').checked=visible.length>0&&selected===visible.length;
    $('pageGroupSelectVisible').indeterminate=selected>0&&selected<visible.length;
    for(const id of ['pageGroupSave','pageGroupRemove'])$(id).disabled=pageGroupBusy||!pageGroupSelected.size;
  }
  function paintPageGroups(){
    const host=$('pageGroupRows');host.replaceChildren();
    for(const link of filteredPageGroupLinks()){
      const row=document.createElement('tr'),select=document.createElement('td'),check=document.createElement('input');
      check.type='checkbox';check.checked=pageGroupSelected.has(link.id);check.disabled=pageGroupBusy;check.setAttribute('aria-label',link.title+'を選択');
      check.onchange=()=>{if(check.checked&&pageGroupSelected.size>=200){check.checked=false;$('pageGroupStatus').textContent='一度に選択できるのは200件までです。';return;}if(check.checked)pageGroupSelected.add(link.id);else pageGroupSelected.delete(link.id);syncPageGroupSelection();};
      select.append(check);row.onclick=e=>{if(e.target.closest('input,button,a')||pageGroupBusy)return;check.checked=!check.checked;check.dispatchEvent(new Event('change'));};
      const title=document.createElement('td'),name=document.createElement('strong'),url=document.createElement('small');name.textContent=link.title||'名称未設定';url.textContent=link.url||'元のリンクは削除されています';title.append(name,url);
      const group=document.createElement('td');group.textContent=link.group||'個別に集計';
      const count=document.createElement('td');count.textContent=Number(link.count||0).toLocaleString('ja-JP')+'回';row.append(select,title,group,count);host.append(row);
    }
    if(!host.childElementCount){const row=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=4;cell.textContent='対象リンクがありません。';row.append(cell);host.append(row);}
    syncPageGroupSelection();
    const totals=new Map();
    for(const link of pageGroupLinks){
      const key=link.group?'group:'+link.group:'link:'+link.id;
      const item=totals.get(key)||{key,name:link.group||link.title,count:0,members:0};
      item.count+=Number(link.count)||0;item.members++;totals.set(key,item);
    }
    const totalHost=$('pageGroupTotals');totalHost.replaceChildren();
    for(const item of Array.from(totals.values()).sort((a,b)=>b.count-a.count)){
      const row=document.createElement('div');row.className='page-group-total';
      const name=document.createElement('button');name.type='button';name.textContent=item.name+'（'+item.members+'リンク）';name.title='この集計ページのリンクを選択';name.onclick=()=>{if(pageGroupBusy)return;pageGroupSelected.clear();for(const link of pageGroupLinks.filter(link=>(link.group?'group:'+link.group:'link:'+link.id)===item.key).slice(0,200))pageGroupSelected.add(link.id);$('pageGroupName').value=item.name;pageGroupFilter='all';document.querySelectorAll('[data-group-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.groupFilter==='all')));$('pageGroupSearch').value='';paintPageGroups();$('pageGroupName').focus();};
      const count=document.createElement('strong');count.textContent=item.count.toLocaleString('ja-JP')+'回';row.append(name,count);totalHost.append(row);
    }
  }
  function setPageGroupBusy(on){
    pageGroupBusy=on;
    for(const id of ['pageGroupsReload','pageGroupSearch','pageGroupName','pageGroupClear','pageGroupSelectVisible'])$(id).disabled=on;
    document.querySelectorAll('#pageGroupRows input').forEach(input=>input.disabled=on);
    syncPageGroupSelection();
  }
  async function loadPageGroups(){
    if(pageGroupBusy)return;
    const request=++pageGroupLoad;setPageGroupBusy(true);$('pageGroupStatus').textContent='リンクと集計設定を読み込み中…';
    try{
      const result=await serverCall('getLinkPageGroups');if(request!==pageGroupLoad)return;
      pageGroupLinks=Array.isArray(result.links)?result.links:[];
      pageGroupSelected=new Set(Array.from(pageGroupSelected).filter(id=>pageGroupLinks.some(link=>link.id===id)));
      $('pageGroupNames').replaceChildren(...(result.groups||[]).map(name=>{const option=document.createElement('option');option.value=name;return option;}));
      paintPageGroups();$('pageGroupStatus').textContent='同じ集計ページ名を付けたリンクを合算します。';return true;
    }catch(error){$('pageGroupStatus').textContent=error.message||'読み込めませんでした。';return false;}
    finally{if(request===pageGroupLoad)setPageGroupBusy(false);}
  }
  $('sidePageGroups').onclick=()=>{pageGroupsPanel.showModal();void loadPageGroups();};
  $('pageGroupsReload').onclick=()=>void loadPageGroups();
  $('pageGroupSearch').oninput=paintPageGroups;
  $('pageGroupClear').onclick=()=>{pageGroupSelected.clear();paintPageGroups();};
  $('pageGroupSelectVisible').onchange=()=>{
    const selected=$('pageGroupSelectVisible').checked;
    for(const link of filteredPageGroupLinks()){if(selected){if(pageGroupSelected.size>=200)break;pageGroupSelected.add(link.id);}else pageGroupSelected.delete(link.id);}
    paintPageGroups();
  };
  async function savePageGroup(remove){
    if(pageGroupBusy||!pageGroupSelected.size)return;
    const group=remove?'':$('pageGroupName').value.trim(),ids=Array.from(pageGroupSelected);
    if(!remove&&!group){$('pageGroupStatus').textContent='集計ページ名を入力してください。';$('pageGroupName').focus();return;}
    if(!confirm(ids.length+'件のリンクを'+(remove?'個別の集計に戻しますか？':'「'+group+'」として合算しますか？')))return;
    setPageGroupBusy(true);$('pageGroupStatus').textContent='保存中…';
    try{
      const result=await serverCall('setLinkPageGroup',ids,group);if(!result?.ok)throw new Error('保存を確認できませんでした。');
      pageGroupSelected.clear();setPageGroupBusy(false);const loaded=await loadPageGroups();if(loaded)$('pageGroupStatus').textContent='保存しました。ログ分析を開き直すと、過去の記録にも適用されます。';
    }catch(error){$('pageGroupStatus').textContent=error.message||'保存できませんでした。';}
    finally{setPageGroupBusy(false);}
  }
  $('pageGroupSave').onclick=()=>void savePageGroup(false);$('pageGroupRemove').onclick=()=>void savePageGroup(true);

  const warningSettings=document.createElement('section');warningSettings.id='visitorWarningSettings';warningSettings.innerHTML='<form id="visitorWarningForm"><h2>⚠️ 利用者に警告</h2><p>対象のブラウザIDを指定してください。ログインの失敗だけで不正アクセスと断定する機能ではありません。</p><label>ブラウザID<input id="warningBrowserId" required pattern="[A-Za-z0-9_-]{8,100}" maxlength="100" autocomplete="off"></label><label>警告文<textarea id="warningMessage" required maxlength="500" rows="4">ログインの失敗が繰り返されています。パスワードの推測や不正な操作は行わないでください。心当たりがない場合やログインできない場合は、管理者に確認してください。</textarea></label><p id="warningSettingsStatus" role="status"></p><button type="button" id="warningCheck">現在の警告を確認</button><button type="submit" id="warningSend">⚠️ 警告</button><button type="button" id="warningClear">警告を解除</button><button type="button" id="warningSettingsClose">閉じる</button></form>';mountAdminSettingsPanel(warningSettings,'警告','sideVisitorWarning');
  const identityPanel=document.createElement('section');identityPanel.id='visitorIdentityRecoveryPanel';
  identityPanel.innerHTML='<h2>ブラウザ識別情報の復旧</h2><p>利用者の画面に表示された復旧コードを入力してください。本人とブラウザIDを確認してから承認します。</p><form id="identityRecoveryForm"><label>復旧コード<input id="identityRecoveryCode" required pattern="[0-9a-f]{32}" maxlength="32" autocomplete="off" spellcheck="false"></label><button type="submit">申請を確認</button></form><p id="identityRecoveryStatus" role="status" aria-live="polite"></p><div id="identityRecoveryReview" hidden><p>対象ブラウザID: <strong id="identityRecoveryBrowser"></strong></p><p>承認すると、このブラウザIDの個人トークを新しい識別情報に紐づけ直します。以前の端末からは再ログインが必要になります。</p><button id="identityRecoveryApprove" type="button">本人を確認して承認</button></div><button id="identityRecoveryClose" type="button">閉じる</button>';
  mountAdminSettingsPanel(identityPanel,'ブラウザ識別情報の復旧','sideIdentityRecovery');
  const identityRecoveryTrigger=$('sideIdentityRecovery');
  if(identityRecoveryTrigger)identityRecoveryTrigger.onclick=()=>identityPanel.showModal();
  $('identityRecoveryClose').onclick=()=>identityPanel.close();
  let reviewedRecoveryCode='';
  $('identityRecoveryCode').addEventListener('input',()=>{reviewedRecoveryCode='';$('identityRecoveryReview').hidden=true;});
  $('identityRecoveryForm').addEventListener('submit',async event=>{
    event.preventDefault();const code=$('identityRecoveryCode').value.trim().toLowerCase();
    const button=event.submitter;button.disabled=true;reviewedRecoveryCode='';$('identityRecoveryReview').hidden=true;
    $('identityRecoveryStatus').textContent='申請を確認中…';
    try{const request=await serverCall('getVisitorIdentityRecovery',code);
      if($('identityRecoveryCode').value.trim().toLowerCase()!==code)return;
      $('identityRecoveryBrowser').textContent=request.browserId;reviewedRecoveryCode=code;
      $('identityRecoveryReview').hidden=false;$('identityRecoveryStatus').textContent='本人とブラウザIDを確認してください。';
    }catch(error){$('identityRecoveryStatus').textContent=error.message||'申請を確認できませんでした。';}
    finally{button.disabled=false;}
  });
  $('identityRecoveryApprove').onclick=async event=>{
    const code=reviewedRecoveryCode;if(!code||$('identityRecoveryCode').value.trim().toLowerCase()!==code)return;
    if(!confirm('対象ブラウザIDの本人確認は済んでいますか？ 個人トークの識別情報を更新します。'))return;
    const button=event.currentTarget;button.disabled=true;$('identityRecoveryStatus').textContent='復旧中…';
    try{await serverCall('approveVisitorIdentityRecovery',code);reviewedRecoveryCode='';
      $('identityRecoveryReview').hidden=true;$('identityRecoveryStatus').textContent='復旧しました。利用者に再ログインしてもらってください。';
    }catch(error){$('identityRecoveryStatus').textContent=error.message||'復旧できませんでした。';}
    finally{button.disabled=false;}
  };
  $('sideVisitorWarning').onclick=()=>{if(!warningSettings.open){$('warningSettingsStatus').textContent='';warningSettings.showModal();}};
  $('warningSettingsClose').onclick=()=>warningSettings.close();
  let warningBusy=false;
  async function warningAction(action){
    if(warningBusy)return;
    const id=$('warningBrowserId').value.trim();if(!/^[A-Za-z0-9_-]{8,100}$/.test(id)){$('warningSettingsStatus').textContent='ブラウザIDを8〜100文字で入力してください。';return;}
    if(action==='send'&&!confirm('ブラウザID '+id+' に警告画面を表示しますか？'))return;
    warningBusy=true;for(const key of ['warningCheck','warningSend','warningClear','warningBrowserId','warningMessage'])$(key).disabled=true;$('warningSettingsStatus').textContent='処理中…';
    try{
      const result=action==='check'?await serverCall('getVisitorWarning',id):await serverCall('setVisitorWarning',id,$('warningMessage').value,action==='send');
      $('warningSettingsStatus').textContent=action==='check'?(result.warning?'警告中：'+result.warning.message:'有効な警告はありません。'):action==='send'?'警告を設定しました。対象者の画面は通常30秒以内、または次回アクセス時に表示されます。':'警告を解除しました。';
    }catch(error){$('warningSettingsStatus').textContent=error.message||'処理できませんでした。';}
    finally{warningBusy=false;for(const key of ['warningCheck','warningSend','warningClear','warningBrowserId','warningMessage'])$(key).disabled=false;}
  }
  $('visitorWarningForm').onsubmit=event=>{event.preventDefault();void warningAction('send');};
  $('warningCheck').onclick=()=>void warningAction('check');$('warningClear').onclick=()=>void warningAction('clear');

  const downtimeDialog=document.createElement('section');downtimeDialog.id='downtimeSettingsDialog';downtimeDialog.className='chat-profile-dialog';downtimeDialog.innerHTML='<form id="downtimeForm"><h2>利用者の休止時間</h2><p id="downtimePerson"></p><div id="downtimeProfileAction"></div><p>毎日、指定した時間帯はLINK BASEを利用できません。日本時間で設定します。</p><label><input id="downtimeEnabled" type="checkbox"> 休止時間を有効にする</label><label>開始時刻<input id="downtimeStart" type="time" required value="22:00"></label><label>終了時刻<input id="downtimeEnd" type="time" required value="07:00"></label><p>例：22:00〜07:00は翌朝7時まで。開始と終了を同じ時刻にはできません。</p><p id="downtimeSaveStatus" role="status"></p><button type="submit" id="downtimeSave">保存</button><button type="button" id="downtimeCancel">利用者選択に戻る</button></form>';mountAdminSettingsPanel(downtimeDialog,'休止時間','sideVisitorDowntime');downtimeDialog.dataset.lbHistoryRoute='downtimeDetail';

  const downtimePeople=document.createElement('section');downtimePeople.id='downtimePeopleDialog';downtimePeople.className='chat-profile-dialog';downtimePeople.innerHTML='<h2>休止時間を設定する利用者</h2><label>利用者を検索<input type="search" id="downtimeSearch" placeholder="名前・ブラウザID・学校名"></label><p id="downtimePeopleStatus" role="status"></p><div id="downtimePeopleRows"></div><button type="button" id="downtimePeopleClose">閉じる</button>';mountAdminSettingsPanel(downtimePeople,'休止時間','sideVisitorDowntime');
  let downtimeUsers=[],downtimeUsersToken='';
  $('downtimePeopleClose').onclick=()=>downtimePeople.close();
  function paintDowntimeUsers(){
    const host=$('downtimePeopleRows'),q=$('downtimeSearch').value.trim().toLowerCase();host.replaceChildren();
    for(const log of downtimeUsers.filter(item=>[item.browserName,item.browserId,item.school].join(' ').toLowerCase().includes(q))){
      const row=document.createElement('div');row.className='downtime-visitor-row';
      const button=document.createElement('button');button.type='button';button.className='btn downtime-visitor-name';button.textContent=(log.browserName||log.nickname||'名前未設定')+' / '+log.browserId;button.onclick=()=>{if(downtimeUsersToken!==adminSession.getItem(ADMIN_TOKEN_KEY))return;downtimePeople.close();void openDowntimeSettings(log);};row.append(button);
      appendVisitorProfileShortcut(row,log,()=>downtimePeople.open&&downtimeUsersToken===adminSession.getItem(ADMIN_TOKEN_KEY),message=>{$('downtimePeopleStatus').textContent=message;});host.append(row);
    }
    if(!host.childElementCount)host.textContent='該当する利用者がいません。';
  }
  $('downtimeSearch').oninput=paintDowntimeUsers;
  $('sideVisitorDowntime').onclick=async event=>{
    const button=event.currentTarget;if(button.disabled)return;button.disabled=true;downtimePeople.showModal();$('downtimePeopleRows').replaceChildren();$('downtimePeopleStatus').textContent='利用者を読み込み中…';
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);downtimeUsers=[];downtimeUsersToken='';
    try{const result=await serverCall('getVisitorDirectory',{downtimeList:true});if(!token||token!==adminSession.getItem(ADMIN_TOKEN_KEY)||!downtimePeople.open)return;downtimeUsers=result.logs||[];downtimeUsersToken=token;$('downtimeSearch').value='';paintDowntimeUsers();$('downtimePeopleStatus').textContent='利用者を選ぶと、休止時間の確認・変更ができます。';}
    catch(error){$('downtimePeopleStatus').textContent=error.message||'取得できませんでした。';}
    finally{button.disabled=false;}
  };

  let downtimeBrowser='',downtimeRequest=0,downtimeSaveRequest=0;
  $('downtimeCancel').onclick=()=>downtimePeople.showModal();

  async function openDowntimeSettings(log){
    const request=++downtimeRequest;downtimeBrowser=log.browserId;
    const current=()=>request===downtimeRequest&&downtimeBrowser===log.browserId&&downtimeDialog.open;
    $('downtimePerson').textContent=(log.browserName||'利用者')+' / ID: '+log.browserId;
    const profileAction=$('downtimeProfileAction');
    profileAction.replaceChildren();
    appendVisitorProfileShortcut(profileAction,log,()=>current(),message=>{$('downtimeSaveStatus').textContent=message;});
    $('downtimeSaveStatus').textContent='読み込み中…';$('downtimeSave').disabled=true;
    for(const id of ['downtimeEnabled','downtimeStart','downtimeEnd'])$(id).disabled=true;
    downtimeDialog.showModal();
    try{
      const result=await serverCall('getVisitorDowntime',log.browserId);
      if(!current())return;
      $('downtimeEnabled').checked=!!result.config.enabled;
      $('downtimeStart').value=result.config.start;$('downtimeEnd').value=result.config.end;
      $('downtimeSaveStatus').textContent=result.state.invalid?'保存されている時刻を読み取れません。開始・終了時刻を入力して保存し直してください。':result.state.active?'現在、休止時間中です。':'';
      $('downtimeSave').disabled=false;
    }catch(error){if(current())$('downtimeSaveStatus').textContent=error.message||'取得できませんでした。';}
    finally{if(current())for(const id of ['downtimeEnabled','downtimeStart','downtimeEnd'])$(id).disabled=false;}
  }
  $('downtimeForm').onsubmit=async event=>{
    event.preventDefault();const button=$('downtimeSave');if(button.disabled)return;
    const request=++downtimeSaveRequest,target=downtimeBrowser,editRequest=downtimeRequest;
    const current=()=>request===downtimeSaveRequest&&editRequest===downtimeRequest&&downtimeBrowser===target&&downtimeDialog.open;
    const enabled=$('downtimeEnabled').checked,start=$('downtimeStart').value,end=$('downtimeEnd').value;
    button.disabled=true;$('downtimeSaveStatus').textContent='保存中…';
    try{
      const result=await serverCall('saveVisitorDowntime',target,enabled,start,end);
      if(!current())return;
      if(!result?.ok)throw new Error('保存を確認できませんでした。');
      $('downtimeSaveStatus').textContent='保存しました。'+(result.config.enabled?' 毎日 '+result.config.start+'〜'+result.config.end+'（日本時間）':' 休止時間は無効です。');
    }catch(error){if(current())$('downtimeSaveStatus').textContent=error.message||'保存できませんでした。';}
    finally{if(current())button.disabled=false;}
  };

  const viewsDialog=document.createElement('section');viewsDialog.id='linkViewsDialog';viewsDialog.innerHTML='<div class="views-heading"><h2>閲覧数・公開設定</h2><button type="button" data-close>閉じる</button></div><p>利用者がリンクを開いた回数です。公開をOFFにすると、利用者には件数を返しません。</p><div id="linkViewsSummary" class="views-overview"></div><p>閲覧数が多い順に表示しています。ここでの公開設定は「閲覧数」の表示だけを変更します。</p><label>サイトを検索 <input type="search" id="linkViewsSearch" placeholder="サイト名"></label><p id="linkViewsStatus" role="status"></p><div class="views-table-head"><span>サイト</span><span>閲覧数 ↓</span><span>閲覧数の公開</span></div><div id="linkViewsRows"></div>';mountAdminSettingsPanel(viewsDialog,'閲覧数・公開設定','linkViewsSettings');
  viewsDialog.querySelector('[data-close]').onclick=()=>viewsDialog.close();
  let adminViewItems=[];
  let adminViewCountsToken='',adminViewCountsAt=0,adminViewCountsPending=null,adminLinkSortMode='popular';
  const adminViewCounts=new Map();
  function syncAdminViewCountSession(){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY)||'';
    if(token!==adminViewCountsToken){
      adminViewCountsToken=token;adminViewCountsAt=0;adminViewCountsPending=null;adminViewCounts.clear();adminViewItems=[];adminLinkSortMode='popular';
    }
    return token;
  }

  // Count every link once per ancestor; descendants are included in their parent folder.
  function adminFolderViewTotals(links,counts){
    const totals=new Map();
    const add=(key,id)=>{
      const total=totals.get(key)||{count:0,known:true};
      const value=counts.get(String(id));
      if(Number.isFinite(value)&&value>=0)total.count+=value;
      else total.known=false;
      totals.set(key,total);
    };
    for(const link of links){
      const parts=folderParts(link.category);
      if(!parts.length){add('__uncategorized__',link.id);continue;}
      let path='';
      for(const part of parts){path=path?path+'/'+part:part;add(path,link.id);}
    }
    return totals;
  }

  function paintAdminCardViewCounts(){
    const token=syncAdminViewCountSession();
    const list=$('list'),cards=list.querySelectorAll('.lc-link-card[data-id]');
    for(const card of cards){
      const count=token?adminViewCounts.get(card.dataset.id):undefined;
      let node=card.querySelector('.admin-view-count');
      if(!Number.isFinite(count)){node?.remove();continue;}
      if(!node){
        const media=card.querySelector('.lc-card-media');if(!media)continue;
        node=document.createElement('div');node.className='admin-view-count';media.append(node);
      }
      const label='閲覧数 '+count.toLocaleString('ja-JP')+'回';
      if(node.textContent!==label)node.textContent=label;
    }
    const folders=list.querySelectorAll('[data-folder-views]');
    if(folders.length){
      const totals=adminFolderViewTotals(state.links,token?adminViewCounts:new Map());
      for(const node of folders){
        const total=totals.get(node.dataset.folderViews);
        const label=total?.known?'閲覧数 '+total.count.toLocaleString('ja-JP')+'回':'閲覧数 —';
        if(node.textContent!==label)node.textContent=label;
      }
    }
    if(token&&state.view!=='recent'&&cards.length>1)reorderLinkCards(list,visibleLinks(),'id');
  }
  function fetchAdminViewCounts(force=false){
    const token=syncAdminViewCountSession();
    if(!token)return Promise.resolve([]);
    if(adminViewCountsPending)return adminViewCountsPending;
    if(!force&&Date.now()-adminViewCountsAt<300000)return Promise.resolve(adminViewItems);
    if($('lbCountStatus')&&!adminViewCountsAt)$('lbCountStatus').textContent='閲覧数を読み込み中…';
    const request=serverCall('getLinkViewCounts').then(result=>{
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||token!==adminViewCountsToken)return [];
      if(!Array.isArray(result?.links))throw new Error('閲覧数の応答形式が不正です。');
      adminViewItems=result.links;
      adminLinkSortMode=['popular','least','newest','oldest','title'].includes(result.sortMode)?result.sortMode:'popular';
      adminViewCounts.clear();
      for(const item of adminViewItems)if(Number.isFinite(item.count))adminViewCounts.set(String(item.id),item.count);
      adminViewCountsAt=Date.now();paintAdminCardViewCounts();if(typeof $==='function'&&$('lbCountStatus'))$('lbCountStatus').textContent='閲覧数更新 '+new Date(adminViewCountsAt).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'});
      return adminViewItems;
    }).catch(error=>{if(token===adminSession.getItem(ADMIN_TOKEN_KEY)&&typeof $==='function'&&$('lbCountStatus'))$('lbCountStatus').textContent=adminViewCountsAt?'閲覧数：最終取得 '+new Date(adminViewCountsAt).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'}):'閲覧数を取得できません';throw error;}).finally(()=>{if(adminViewCountsPending===request)adminViewCountsPending=null;});
    adminViewCountsPending=request;
    return request;
  }
  function refreshAdminCardViewCounts(){
    if(document.hidden||document.querySelector('.workspace')?.hidden||!$('list').querySelector('.lc-link-card[data-id], [data-folder-views]'))return;
    void fetchAdminViewCounts().catch(()=>{});
  }
  setInterval(refreshAdminCardViewCounts,30000); // Only fetch after the five-minute cache expires.
  document.addEventListener('visibilitychange',refreshAdminCardViewCounts);
  function paintAdminViews(){
    const host=$('linkViewsRows'),q=$('linkViewsSearch').value.trim().toLowerCase();host.replaceChildren();
    const items=adminViewItems.filter(item=>[item.title,item.url].join(' ').toLowerCase().includes(q)).sort((a,b)=>Number(b.count||0)-Number(a.count||0)||String(a.title).localeCompare(String(b.title),'ja'));
    const summary=$('linkViewsSummary');summary.replaceChildren();for(const [value,label] of [[adminViewItems.length,'登録サイト'],[adminViewItems.reduce((sum,item)=>sum+Number(item.count||0),0),'合計閲覧数'],[adminViewItems.filter(item=>item.public).length,'閲覧数を公開中']]){const box=document.createElement('span'),num=document.createElement('b');num.textContent=value.toLocaleString('ja-JP');box.append(num,document.createTextNode(label));summary.append(box);}
    if(!items.length){host.textContent='該当するサイトがありません。';return;}
    for(const item of items){
      const row=document.createElement('div');row.className='link-view-row';
      const title=document.createElement('strong');title.textContent=item.title;const url=document.createElement('small');url.textContent=item.url||'';title.append(url);
      const count=document.createElement('span');count.textContent=item.count.toLocaleString('ja-JP')+'回';
      const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=item.public;check.setAttribute('aria-label',item.title+'の閲覧数を公開');label.append(check,document.createTextNode(' 利用者に公開'));
      check.onchange=async()=>{const previous=item.public;check.disabled=true;$('linkViewsStatus').textContent='公開設定を保存中…';try{const result=await serverCall('setLinkViewVisibility',item.id,check.checked);if(!result?.ok)throw new Error('保存を確認できませんでした。');item.public=result.public;paintAdminViews();$('linkViewsStatus').textContent='保存しました。';}catch(error){check.checked=previous;$('linkViewsStatus').textContent=error.message||'保存できませんでした。';}finally{check.disabled=false;}};
      row.append(title,count,label);host.append(row);
    }
  }
  $('linkViewsSearch').oninput=paintAdminViews;
  $('linkViewsSettings').onclick=async event=>{
    const button=event.currentTarget;if(button.disabled)return;button.disabled=true;viewsDialog.showModal();$('linkViewsRows').replaceChildren();$('linkViewsStatus').textContent='閲覧数を読み込み中…';
    try{const token=adminSession.getItem(ADMIN_TOKEN_KEY);await fetchAdminViewCounts(true);if(!token||token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;paintAdminViews();$('linkViewsStatus').textContent='現存する過去のクリック履歴も初回集計に含みます。履歴削除で累計閲覧数は減りません。';}
    catch(error){$('linkViewsStatus').textContent=error.message||'取得できませんでした。';}finally{button.disabled=false;}
  };

  $('logoutAllBrowsers').addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.disabled || !confirm('管理者・利用者を含む全ブラウザをログアウトしますか？\n承認済みの管理者チャット専用アプリはログインを維持します。')) return;
    button.disabled = true;
    try {
      const result = await serverCall('logoutAllBrowsers');
      if (!result || result.ok !== true) throw new Error('完了を確認できませんでした。');
      await globalThis.LinkBaseChatDeviceNotifications?.reset();
      adminSession.removeItem(ADMIN_TOKEN_KEY);
      adminSession.removeItem(AUTH_KEY);
      location.reload();
    } catch (error) {
      alert('一括ログアウトの結果を確認できませんでした。' + error.message);
    } finally {
      button.disabled = false;
    }
  });

  let counterRequest = 0;
  function clearAdminCounter() {
    counterRequest++;
    $('adminCounterToday').textContent = '—';
    $('adminCounterTotal').textContent = '—';
    $('adminCounterStatus').textContent = '';
    $('adminCounterRefresh').disabled = false;
  }
  async function refreshAdminCounter() {
    if(!canUse('dashboard'))return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token) return;
    const request = ++counterRequest;
    const current = () => request === counterRequest && token === adminSession.getItem(ADMIN_TOKEN_KEY);
    const button = $('adminCounterRefresh'), status = $('adminCounterStatus');
    button.disabled = true;
    status.textContent = '集計中…';
    try {
      const stats = await serverCall('getVisitorCounterStats');
      if (!current()) return;
      if (!Number.isSafeInteger(stats?.today) || !Number.isSafeInteger(stats?.total)) throw Error();
      $('adminCounterToday').textContent = stats.today.toLocaleString('ja-JP') + '人';
      $('adminCounterTotal').textContent = stats.total.toLocaleString('ja-JP') + '人';
      status.textContent = '日本時間・1ブラウザにつき1日1回';
    } catch {
      if (current()) status.textContent = '来客数を取得できませんでした。「更新」で再試行できます。';
    } finally {
      if (current()) button.disabled = false;
    }
  }
  $('adminCounterRefresh').addEventListener('click', refreshAdminCounter);

  let resumeLinkEdit = false;
  function showAdminReauthentication(message) {
    staffDesk?.init(null);
    resetAdminLoginSupport(true);
    globalThis.LinkBaseChatDeviceNotifications?.reset();
    clearAdminCounter();
    adminVisitorDirectChat.close();
    adminChatRealtime?.stop();
    $('adminHelp').close();
    $('staffBrowserDialog').close();
    $('staffNicknameDialog').close();
    $('staffNicknameBadge').textContent = '名前を取得中…';
    $('staffNicknameBadge').removeAttribute('title');
    $('staffBrowserCode').value = '';
    accessEpoch++;
    auditEntry.remove();
    $('staffAuditInfo').textContent = '';
    $('staffAuditPassword').value = '';
    $('staffLinkedAudit').hidden = true;
    $('staffLinkedAuditList').replaceChildren();
    $('staffNickname').value = '';
    $('staffBrowserLink').value = '';
    stopAdminExpiry();
    resetVisitorDirectory();
    visitorDirectoryCorrections.clear();
    $('otherHistoryRows').replaceChildren();
    adminSession.removeItem(ADMIN_EXPIRY_KEY);
    const dialog = $('dlg');
    if (dialog.open) {
      resumeLinkEdit = true;
      dialog.close();
    }
    adminSession.removeItem(ADMIN_TOKEN_KEY);
    adminSession.removeItem(AUTH_KEY);
    staffAuthRealtime?.stop();
    if (staffAuthClient) void staffAuthClient.then(client => client.auth.signOut({scope:'local'})).catch(console.warn);
    chatOverlay.classList.remove('open');
    $('staffChatOverlay').classList.remove('open');
    $('staffChatNotice').hidden = true;
    lastVisitorChatMessages = [];
    adminUnreadCount = 0;
    updateAdminChatBadge();
    $('staffUnreadCount').hidden = true;
    chatMessages.replaceChildren();
    visitorChatRenderKey = '';
    adminVisitorPreviews.clear();
    staffImagePreviews.clear();
    staffOutgoing.clear();
    staffBubbleCache.clear();
    staffMessageCache = [];
    staffRenderKey = '';
    staffOpenGeneration++;
    staffVisibleLimit = STAFF_RECENT_BATCH;
    staffNextCursor = null;
    $('staffChatMessages').replaceChildren();
    $('staffChatInput').value = '';
    adminVisitorReply?.clear();
    staffReply?.clear();
    closeIntegratedMemos();
    memoFrame.src = 'about:blank';
    document.body.classList.add('auth-locked');
    authGate.classList.remove('is-hidden');
    authTitle.textContent = '管理者ログイン';
    authDescription.textContent = 'ログインの有効期限が切れました。管理者パスワードを再入力してください。';
    authError.textContent = message || '管理者ログインの有効期限が切れました。再ログインしてください。';
    authField.value = '';
    authSubmit.disabled = false;
    authField.disabled = false;
    authField.focus();
  }

  authForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (/^https?:/i.test(authField.value.trim()))return navigateWeb(authField.value,authError,true);
    if (!staffAuthPilot && authField.value === 'MoriLinks') {
      location.assign('https://ea-deta.onrender.com/');
      return;
    }
    authError.textContent = '認証中…';
    authSubmit.disabled = true;

    const loginStartedAt = performance.now();
    const loginStartedAtEpoch = Date.now();
    let authResult;
    try {
      if (staffAuthPilot && !authField.value.startsWith('K:')) {
        const client = await getStaffAuthClient();
        const {data, error} = await client.auth.signInWithPassword({
          email: $('authEmail').value.trim(), password: authField.value
        });
        if (error?.name === 'AuthRetryableFetchError') {
          const status = Number(error.status);
          if (status >= 500) throw new Error('Supabaseの認証APIが応答エラーを返しました（HTTP ' + status + '）。');
          const detail = String(error.message || '').match(/Load failed|Failed to fetch|NetworkError|AbortError/i)?.[0];
          throw new Error('Supabaseの認証APIからHTTP応答を受け取れませんでした' + (detail ? '（' + detail + '）' : '') + '。');
        }
        if (error) throw new Error('Supabaseログインに失敗しました（' + (error.code || error.status || error.name) + '）。');
        if (!data.session) throw new Error('Supabaseからログイン情報を受け取れませんでした。');
        authResult = await serverCall('authenticateAdminWithSupabase', data.session.access_token, {browserId:originalStaffBrowserId||staffBrowserId,identityId:staffBrowserId,supportsAuditLogin:true});
      } else {
        authResult = await serverCall('authenticateAdmin', authField.value, true, {browserId:originalStaffBrowserId||staffBrowserId,identityId:staffBrowserId,supportsAuditLogin:true});
      }
      if (!authResult || !authResult.token) throw new Error('認証トークンを受け取れませんでした。');
      if (handoffAdminAuditSession(authResult,loginStartedAtEpoch)) return;
      const expiry = loginSessionDeadline(authResult,loginStartedAtEpoch);
      if(!(expiry>Date.now()))throw Error('認証に時間がかかりました。もう一度ログインしてください。');
      adminSession.setItem(ADMIN_EXPIRY_KEY, String(expiry));
      adminSession.setItem(ADMIN_TOKEN_KEY, authResult.token);
      adminSession.setItem(ADMIN_ROLE_PROTOCOL_KEY, '2');
      stopAdminExpiry();
      stopAdminExpiry = watchSessionExpiry(expiry, () => reloadAfterAdminLogout(false));
      adminSession.setItem(AUTH_KEY, 'yes');
    } catch (error) {
      adminSession.removeItem(ADMIN_TOKEN_KEY);
      adminSession.removeItem(AUTH_KEY);
      renderAdminAuthError(error);
      authField.select();
      authSubmit.disabled = false;
      return;
    }

    // 旧GAS版や初回一覧の取得エラー時は、認証後に一覧だけを再取得する。
    document.body.classList.remove('auth-locked');
    if (authGate) authGate.classList.add('is-hidden');
    authField.value = '';

    setBusy(true);
    setStatus('認証完了。リンクを読み込んでいます…', '');

    try {
      // Start all link-count reads at initial login, in parallel with the link list.
      void fetchAdminViewCounts().catch(()=>{});
      const hasInitialLinks = Array.isArray(authResult.links) && Array.isArray(authResult.categories);
      const result = hasInitialLinks ? authResult : await serverCall('getLinks');
      if (!result || !Array.isArray(result.links) || !Array.isArray(result.categories)) {
        throw new Error('GASの応答形式が想定と異なります。GASのデプロイ版を確認してください。');
      }
      const renderStartedAt = performance.now();
      staffDesk.init(result.staffAccess);
      restoreMainAccess();
      apply(result);
      scheduleAdminSecondaryReads();
      const renderMs = performance.now() - renderStartedAt;
      const fetchMs = renderStartedAt - loginStartedAt;
      const seconds = value => (value / 1000).toFixed(2);
      const server = result._performance || null;
      const serverSummary = server
        ? '｜サーバー ' + seconds(server.serverTotalMs) + '秒（認証 ' + seconds(server.authMs) +
          '・キャッシュ ' + seconds(server.cacheReadMs) + '・シート ' + seconds(server.sheetReadMs) +
          '・キャッシュ保存 ' + seconds(server.cacheWriteMs) + '・絞込 ' + seconds(server.filterMs) +
          '秒／' + (server.cacheHit ? 'HIT' : 'MISS') + '）'
        : '';
      setStatus('読み込み完了（' + result.links.length + '件）｜認証・取得 ' + seconds(fetchMs) +
        '秒・描画 ' + seconds(renderMs) + '秒' + serverSummary, '');
      console.info('[LINK BASE 性能計測・認証後読み込み]', {
        fetchMs: Math.round(fetchMs),
        renderMs: Math.round(renderMs),
        server: server,
        linkCount: result.links.length
      });
    } catch (error) {
      setStatus('読み込みに失敗しました：' + (error && error.message ? error.message : String(error)), 'error');
      console.error('[LINK BASE] 認証後のリンク読み込みに失敗しました', error);
    } finally {
      setBusy(false);
      if (resumeLinkEdit && adminSession.getItem(ADMIN_TOKEN_KEY)) {
        resumeLinkEdit = false;
        $('dlg').showModal();
      }
    }
  });


document.getElementById('authSubmit').disabled = false;
  document.getElementById('authError').textContent = '';
    function esc(text) {
    return String(text).replace(/[&<>"']/g, ch => (
      { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]
    ));
  }

  // 保存済みでも、表示時に http / https 以外は無効化する。
  function safeHref(url) {
    return /^https?:\/\//i.test(url) ? url : '#';
  }

  function host(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return url; }
  }

  function setStatus(text, kind) {
    const el = $('status');
    el.textContent = text || '';
    el.className = kind || '';
    const retryButton = $('retryLoadButton');
    if (retryButton) retryButton.style.display = kind === 'error' ? 'inline-block' : 'none';
  }
  $('retryLoadButton').addEventListener('click', () => location.reload());

  function setBusy(value) {
    state.busy = value;
    $('addBtn').disabled = value;
    $('saveBtn').disabled = value;
  }

  function apply(data) {
    state.thumbnailSupportVersion=data.thumbnailSupportVersion||0;
    if(data.publicationRulesVersion===1){state.publicationRulesReady=true;state.publicationFilters=Array.isArray(data.publicationFilters)?data.publicationFilters:[];}

    state.links = data.links;window.LinkBaseChatLinks?.setLinks(state.links);
    state.categories = data.categories;
    if(state.links.some(link=>!adminViewCounts.has(String(link.id))))adminViewCountsAt=0;
    if (state.category === '__uncategorized__') {
      if (!state.links.some(link => !folderPath(link.category))) state.category = '';
    } else if (state.category) {
      const paths = state.categories.map(folderPath);
      while (state.category && !paths.some(path => path === state.category || path.startsWith(state.category + '/'))) {
        state.category = folderParent(state.category);
      }
    }
    updateSidebar();
    render();
  }

  function folderParts(path) { return String(path || '').split('/').map(part => part.trim()).filter(Boolean); }
  function folderParent(path) { const parts = folderParts(path); parts.pop(); return parts.join('/'); }
  function folderPath(path) { return folderParts(path).join('/'); }
  function childFolders(path, sourceLinks) {
    const prefix = path ? path + '/' : '';
    const counts = new Map();
    for (const link of sourceLinks) {
      const category = folderPath(link.category);
      if (!category.startsWith(prefix)) continue;
      const name = category.slice(prefix.length).split('/')[0];
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.keys()).sort((a, b) => a.localeCompare(b, 'ja')).map(name => ({
      name, key: prefix + name, count: counts.get(name)
    }));
  }
  function recentPublishedLinks(items){const now=Date.now();return items.filter(x=>{const time=Date.parse(x.firstPublishedAt||'');return x.visibleToVisitors===true&&Number.isFinite(time)&&time<=now&&now-time<7*86400000;}).sort((a,b)=>Date.parse(b.firstPublishedAt)-Date.parse(a.firstPublishedAt));}
function sortLinksByPopularity(items, counts, mode='popular') {
   const rank = value => Number.isFinite(value) ? Math.max(0,value) : null;
   const stamp = link => String(link.createdAt||'');
   return items.slice().sort((a,b) => {
    const newest = stamp(b).localeCompare(stamp(a));
    let primary=0;
    if(mode==='newest')primary=newest;
    else if(mode==='oldest')primary=Number(!stamp(a))-Number(!stamp(b))||stamp(a).localeCompare(stamp(b));
    else if(mode==='title')primary=String(a.title||'').localeCompare(String(b.title||''),'ja',{numeric:true});
    else {
     const av=rank(counts.get(String(a.id))),bv=rank(counts.get(String(b.id)));
     // Unknown and hidden counts stay last in both count orders.
     primary=Number(av===null)-Number(bv===null)||(mode==='least'?(av??0)-(bv??0):(bv??0)-(av??0));
    }
    return primary||newest||String(a.id).localeCompare(String(b.id));
   });
  }
  function reorderLinkCards(list, orderedLinks, idKey) {
   const cards = Array.from(list.children).filter(card =>
    card.classList.contains('lc-link-card') && card.dataset[idKey] !== undefined);
   if(cards.length < 2 || cards.length !== orderedLinks.length) return;
   const byId = new Map(cards.map(card => [card.dataset[idKey],card]));
   const desired = orderedLinks.map(link => byId.get(String(link.id)));
   if(desired.some(card=>!card) || new Set(desired).size!==cards.length ||
      desired.every((card,i)=>card===cards[i])) return;
   // Reuse existing cards: no image reload, expanded-description loss or full redraw.
   const focused = document.activeElement;
   let next = cards[cards.length-1].nextSibling;
   for(let i=desired.length-1;i>=0;i--){
    const card = desired[i];
    if(card.nextSibling!==next) list.insertBefore(card,next);
    next=card;
   }
   if(focused && list.contains(focused) && document.activeElement!==focused)
    focused.focus({preventScroll:true});
  }
  function visibleLinks() {
    const q = state.query.trim().normalize('NFKC').toLowerCase();
    const items = state.links
      .filter(link => state.category === '__uncategorized__' ? !folderPath(link.category) : (!state.category || folderPath(link.category) === state.category))
      .filter(link => !q || [link.title, link.url, link.memo, link.category].some(text => String(text || '').normalize('NFKC').toLowerCase().includes(q)));
    if(state.view==='recent')return recentPublishedLinks(items);
    syncAdminViewCountSession();
    return sortLinksByPopularity(items,adminViewCounts,adminLinkSortMode);
  }

  let renderedLinks, renderedCategories, renderedCategory;
  function render() {
    if($('lbListSort'))$('lbListSort').textContent='並び順：'+(state.view==='recent'?'初回公開日が新しい順':({popular:'閲覧数が多い順',least:'閲覧数が少ない順',newest:'追加日が新しい順',oldest:'追加日が古い順',title:'名前順'})[adminLinkSortMode]||'閲覧数順');
    $('list').setAttribute('aria-busy', 'false');
    $('list').classList.remove('loading-skeleton');
    const folderIcon = "<svg class=\"folder-icon\" viewBox=\"0 0 64 52\" aria-hidden=\"true\"><path d=\"M4 10a5 5 0 0 1 5-5h17l7 7h22a5 5 0 0 1 5 5v4H4z\" fill=\"currentColor\" opacity=\".72\"/><path d=\"M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v27a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z\" fill=\"currentColor\"/><path d=\"M4 22h56\" stroke=\"#fff\" stroke-opacity=\".35\" stroke-width=\"2\"/></svg>";
    const folderButton = (name, key, count) => `<div class="folder-card"><div class="folder-card-open" data-open-folder="${esc(key)}"><button type="button" class="folder-icon-open" data-open-folder="${esc(key)}" aria-label="${esc(name)}を開く">${folderIcon}</button><span class="folder-title-row">${key==='__uncategorized__'?'':`<button class="folder-card-rename" type="button" data-rename-folder="${esc(key)}" aria-label="${esc(name)}の名前を変更" title="フォルダ名を変更"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15l-1 5z"/></svg></button>`}<span class="folder-card-name">${esc(name)}</span></span><span class="folder-card-count">${count} 個のリンク</span><span class="folder-card-views" data-folder-views="${esc(key)}">閲覧数 —</span></div></div>`;
    if (renderedLinks !== state.links || renderedCategories !== state.categories || renderedCategory !== state.category) {
      $('catList').innerHTML = state.categories.map(c => `<option value="${esc(c)}">`).join('');
      renderedLinks = state.links;
      renderedCategories = state.categories;
      renderedCategory = state.category;
    }
    if (!state.category && (state.view === 'desktop' || state.view === 'all') && !state.query.trim()) {
      const folders = childFolders('', state.links);
      const uncategorized = state.links.filter(link => !folderPath(link.category)).length;
      if (uncategorized) folders.push({name:'未分類',key:'__uncategorized__',count:uncategorized});
      $('viewTitle').textContent = 'My Desktop';
      $('resultCount').textContent = folders.length + ' フォルダ';
      $('list').innerHTML = folders.length ? folders.map(folder => folderButton(folder.name, folder.key, folder.count)).join('') : '<div class="empty">フォルダがありません。「リンクを追加」から登録できます。</div>';
      paintAdminCardViewCounts();
      refreshAdminCardViewCounts();
      return;
    }
    const links = visibleLinks();
    const folderChildren = state.category && state.category !== '__uncategorized__' ? childFolders(state.category, state.links) : [];
    const folderName = state.category === '__uncategorized__' ? '未分類' : state.category;
    const titles = { recent: '最近追加された項目' };
    $('viewTitle').textContent = folderName || titles[state.view] || 'My Desktop';
    const back = state.category ? `<div class="folder-toolbar"><button type="button" data-folder-back>‹ ${state.category !== '__uncategorized__' && folderParent(state.category) ? '親フォルダーに戻る' : 'フォルダー一覧に戻る'}</button><span>My Desktop　›　${esc(state.category === '__uncategorized__' ? '未分類' : state.category.split('/').join('　›　'))}</span></div>` : '';
    const childHtml = folderChildren.map(folder => folderButton(folder.name, folder.key, folder.count)).join('');
    const linkHtml = links.map(link => {
      const href = safeHref(link.url);
      return `
      <div class="item lc-link-card ${link.visibleToVisitors === true ? 'visitor-visible' : 'visitor-hidden'}" data-id="${esc(link.id)}" data-thumbnail-url="${esc(link.thumbnailUrl||'')}">
        <div class="lc-link-info lc-card-heading"><div class="lc-link-main"><a class="title" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(link.title)}</a></div></div>
        <div class="lc-card-media"><span class="lc-thumbnail-placeholder">サムネイル未設定</span></div>
        ${link.memo ? `<div class="lc-card-description"><div class="memo">${esc(link.memo)}</div><button type="button" class="lc-description-toggle" data-description-toggle aria-expanded="false" hidden>もっと見る</button></div>` : ''}
        <div class="lc-card-footer"><div class="meta">${esc(host(link.url))}${link.category ? ` · ${esc(link.category)}` : ''}</div></div>
        <div class="lc-link-actions"><button type="button" class="edit">編集</button><button type="button" class="del">削除</button></div>
      </div>`;
    }).join('');
    $('resultCount').textContent = folderChildren.length + ' フォルダー / ' + links.length + ' 件';
    $('list').innerHTML = back + childHtml + linkHtml + (!folderChildren.length && !links.length ? '<div class="empty">このフォルダーは空です。</div>' : '');
    paintAdminCardViewCounts();
    refreshAdminCardViewCounts();
    
  }

  async function run(label, task, doneText) {
    if (state.busy) return;
    setBusy(true);
    setStatus(label);
    try {
      apply(await task());
      setStatus(doneText, '');
    } catch (error) {
      setStatus(label.replace('…', '') + 'に失敗しました：' + error.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function syncPublicationControls(){
    const ready=!!state.publicationRulesReady,visible=$('fVisible').checked,except=$('fPublicationScope').value==='except';
    $('fPublicationScope').disabled=!ready||!visible;$('excludedFilterFields').hidden=!except;
    for(const id of ['fExcludedFilters','fCustomFilter','addExcludedFilter'])$(id).disabled=!ready||!visible||!except;
    $('publicationStatus').textContent=!ready?'フィルター別の公開設定には、最新のCode.gsへの更新とGAS再デプロイが必要です。':except&&visible?'選択したフィルター以外の利用者へ公開します。':'';
  }
  function fillPublicationControls(link){
    const selected=Array.isArray(link?.excludedFilters)?link.excludedFilters:[];
    const names=[...new Set([...(state.publicationFilters||[]),...selected])].sort((a,b)=>a.localeCompare(b,'ja'));
    $('fExcludedFilters').replaceChildren(...names.map(name=>{const option=new Option(name,name);option.selected=selected.includes(name);return option;}));
    $('fPublicationScope').value=selected.length?'except':'all';$('fCustomFilter').value='';syncPublicationControls();
  }
  $('fVisible').addEventListener('change',syncPublicationControls);$('fPublicationScope').addEventListener('change',syncPublicationControls);
  $('addExcludedFilter').addEventListener('click',()=>{const name=$('fCustomFilter').value.trim();if(!name)return;let option=[...$('fExcludedFilters').options].find(o=>o.value===name);if(!option){option=new Option(name,name);$('fExcludedFilters').append(option);}option.selected=true;$('fCustomFilter').value='';});
  const thumbnailEditor=window.createLinkBaseThumbnailEditor(base64=>serverCall('uploadLinkThumbnail',base64));
  $('dlg').addEventListener('close',()=>thumbnailEditor.close());
  let editingUpdatedAt=null;
function openForm(link) {
    if (state.busy) return;
    $('form').reset();
  editingUpdatedAt=link?String(link.updatedAt||''):null;
    $('linkSaveStatus').textContent = '';
    $('fId').value = link ? link.id : '';
    $('fTitle').value = link ? link.title : '';
    $('fUrl').value = link ? link.url : '';
    $('fCat').value = link ? link.category : (state.category === '__uncategorized__' ? '' : state.category);
    $('fMemo').value = link ? link.memo : '';
    $('fNew').checked = link ? link.isNew === true : false;
    $('fVisible').checked = link ? link.visibleToVisitors === true : false;
    fillPublicationControls(link);
    thumbnailEditor.open(link,state.thumbnailSupportVersion===1);
    $('dlgTitle').textContent = link ? 'リンクを編集' : 'リンクを追加';
    $('saveBtn').textContent = link ? '変更を保存' : '保存する';
    $('dlg').showModal();
    $('fTitle').focus();
  }

  $('addBtn').addEventListener('click', () => openForm(null));
  $('cancelBtn').addEventListener('click', () => $('dlg').close());

  $('dlg').addEventListener('cancel', event => {
    if (state.busy) event.preventDefault();
  });

  $('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (state.busy) return;
    const except=$('fPublicationScope').value==='except';
    const excludedFilters=except?[...$('fExcludedFilters').selectedOptions].map(option=>option.value):[];
    if(except&&!state.publicationRulesReady){$('linkSaveStatus').textContent='先にGASを更新して再デプロイしてください。';return;}
    if(except&&$('fVisible').checked&&!excludedFilters.length){$('linkSaveStatus').textContent='除外するフィルターを1つ以上選んでください。';return;}
    const saveToken=adminSession.getItem(ADMIN_TOKEN_KEY);
    const idField = $('fId');
    // 通信が途切れても、再試行時は同じ行に保存する。
    if (!idField.value) idField.value = (crypto.randomUUID && crypto.randomUUID()) || ('link-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    const input = {
      id: idField.value,
      expectedUpdatedAt:editingUpdatedAt,
      title: $('fTitle').value,
      url: $('fUrl').value,
      category: $('fCat').value,
      memo: $('fMemo').value,
      isNew: $('fNew').checked,
      visibleToVisitors: $('fVisible').checked,
      ...(state.publicationRulesReady?{excludedFilters}:{}),
      openMode: 'external'
    };
    const editingLink = input.id ? state.links.find(function(link){ return link.id===input.id; }) : null;
    const canonicalUrl = normalizeUrlForCompare(input.url);
    if (canonicalUrl && (!editingLink || normalizeUrlForCompare(editingLink.url)!==canonicalUrl)) {
      const existing = state.links.find(function(link){ return link.id!==input.id && normalizeUrlForCompare(link.url)===canonicalUrl; });
      if (existing && !confirm('同じURLのリンクが既にあります。\n「'+(existing.title||'（タイトルなし）')+'」（'+(existing.category||'未分類')+'）\nこのまま保存しますか？')) {
        return;
      }
    }
    setBusy(true);
    const fields = $('form').querySelectorAll('input, textarea, select, #cancelBtn, #addExcludedFilter, #removeThumbnail');
    fields.forEach(field => { field.disabled = true; });
    const status = $('linkSaveStatus');
    status.textContent = '保存中…';
    try {
      const thumbnailUrl=await thumbnailEditor.prepare();
      if(saveToken!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      if(thumbnailUrl!==undefined)input.thumbnailUrl=thumbnailUrl;
      status.textContent='リンクを保存中…';
      const saved=await serverCall('saveLink', input);
      if(!Array.isArray(saved?.links)||!saved.links.some(l=>String(l.id)===String(input.id)))throw new Error('保存結果を確認できませんでした。入力内容は保持されています。');
      if(saveToken!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      editingUpdatedAt=String(saved.links.find(l=>String(l.id)===String(input.id)).updatedAt||'');
      apply(saved);
      $('dlg').close();
      setStatus('保存しました。', '');
    } catch (error) {
      if(saveToken===adminSession.getItem(ADMIN_TOKEN_KEY))status.textContent = '保存に失敗しました：' + error.message;
    } finally {
      fields.forEach(field => { field.disabled = false; });
      setBusy(false);syncPublicationControls();thumbnailEditor.sync();
    }
  });

  (function(){
    const search = $('search');
    function blurSearchOutside(event) {
      if (document.activeElement !== search) return;
      const target = event.target;
      if (target === search || (target && target.closest && target.closest('.toolbar-search'))) return;
      search.blur();
    }
    document.addEventListener('touchstart', blurSearchOutside, {capture:true, passive:true});
    document.addEventListener('pointerdown', blurSearchOutside, true);
    document.addEventListener('click', blurSearchOutside, true);
    search.addEventListener('keydown', event => {
      if (event.key === 'Escape') search.blur();
    });
  })();

  let searchFrame = 0;
  $('search').addEventListener('input', event => {
    state.query = event.target.value;
    if (!searchFrame) searchFrame = requestAnimationFrame(() => { searchFrame = 0; render(); });
  });

  function updateSidebar() {
    document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('selected', button.dataset.view === state.view && !state.category));
    const trashButton = $('sideTrash');
    if (trashButton) trashButton.classList.toggle('selected', !$('trashPanel').hidden);
    const diagnosisButton = $('sideDiagnosis');
    if (diagnosisButton) diagnosisButton.classList.toggle('selected', !$('diagnosisPanel').hidden);
  }
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    hideMainChats();
    state.query = ''; $('search').value = '';
    state.view = button.dataset.view;
    state.category = '';
    const isOfficial = state.view === 'official';
    $('viewTitle').textContent = state.view === 'recent' ? '最近追加された項目' : 'My Desktop';
    // officialPanel is inside finder-content; hide only the workspace, never its parent.
    document.querySelector('.workspace').hidden = isOfficial;
    $('clickLogPanel').hidden = true;
    $('trashPanel').hidden = true;
    $('diagnosisPanel').hidden = true;
    $('officialPanel').classList.toggle('active', isOfficial);
    document.querySelector('.finder-toolbar').classList.toggle('official-toolbar', isOfficial);
    $('addBtn').style.display = isOfficial ? 'none' : '';
    $('sideAdd').disabled = false;
    $('search').disabled = isOfficial;
    $('search').placeholder = isOfficial ? '公式リンクページ' : '検索';
    updateSidebar();
    render();
    if (isOfficial && !officialCloudReady) loadOfficialCloud();
  }));
  
  // Shared visitor chat; the server determines the author from the authenticated token.
  const chatOverlay=$('chatOverlay'),chatMessages=$('chatMessages'),chatForm=$('chatForm'),chatInput=$('chatInput'),chatSend=$('chatSend');
  let chatLoading = false, adminUnreadCount = 0;
  const VISITOR_CHAT_READ_KEY = 'linkCoreAdminVisitorChatReadV1';
  let readVisitorChatIds;
  let visitorChatReadLoading;
  async function loadVisitorChatRead(){
    if(readVisitorChatIds)return;
    if(visitorChatReadLoading)return visitorChatReadLoading;
    visitorChatReadLoading=(async()=>{
      const token=adminSession.getItem(ADMIN_TOKEN_KEY);
      const result=await serverCall('getAdminVisitorChatRead',staffBrowserId);
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      readVisitorChatIds=new Set(Array.isArray(result.ids)?result.ids:[]);
      let legacy=[];
      try{legacy=JSON.parse(adminSession.getItem(VISITOR_CHAT_READ_KEY)||'[]')}catch(_){}
      if(Array.isArray(legacy)){
        const missing=legacy.filter(id=>typeof id==='string'&&!readVisitorChatIds.has(id)).slice(-200);
        if(missing.length){const saved=await serverCall('markAdminVisitorChatRead',staffBrowserId,missing);readVisitorChatIds=new Set(saved.ids||[]);}
      }
    })().finally(()=>{visitorChatReadLoading=null});
    return visitorChatReadLoading;
  }
  let lastVisitorChatMessages = [];
  function buildChatBubbles(messages, decorate, {groupIncoming = false, showRead = false, cache = null, nextCache = null} = {}) {
    let previousDay = '';
    let previousMessage;
    return messages.flatMap(item => {
      const date = new Date(item.createdAt || NaN);
      const validDate = !Number.isNaN(date.getTime());
      const day = validDate ? date.toLocaleDateString('ja-JP') : '';
      const newDay = day !== previousDay;
      const continuation = !!previousMessage && !newDay && (item.own && previousMessage.own ||
        groupIncoming && !item.own && !previousMessage.own && item.author === previousMessage.author);
      previousDay = day;
      previousMessage = item;
      // Reuse unchanged message nodes and their event handlers and previews.
      const signature = cache && JSON.stringify([item, newDay, continuation]);
      const previous = cache?.get(item.id);
      if (previous && previous.signature === signature) {
        nextCache.set(item.id, previous);
        return previous.nodes;
      }
      const separator = newDay && day ? document.createElement('div') : null;
      if (separator) {
        separator.className = 'staff-message-day';
        separator.textContent = date.toLocaleDateString('ja-JP', {month: 'long', day: 'numeric', weekday: 'short'});
      }
      const card = document.createElement('article');
      card.className = item.own ? 'staff-message is-own' : 'staff-message';
      if (continuation) card.classList.add('is-continuation');
      if (item.own) {
        card.setAttribute('aria-label', '自分のメッセージ');
      } else if (!continuation) {
        const author = document.createElement('strong');
        author.className = 'staff-message-author';
        author.textContent = item.author || '管理者';
        card.append(author);
      }
      const bubble = document.createElement('div');
      bubble.className = 'staff-message-bubble';
      if (item.message) {
        const body = document.createElement('div');
        body.className = 'staff-message-body';
        window.LinkBaseChatLinks.render(body,item.message);
        bubble.append(body);
      }
      const line = document.createElement('div');
      line.className = 'staff-message-line';
      line.append(bubble);
      card.append(line);
      const meta = document.createElement('div');
      meta.className = 'staff-message-meta';
      const time = document.createElement('time');
      time.textContent = '日時不明';
      if (validDate) {
        time.dateTime = date.toISOString();
        time.textContent = date.toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
        time.title = date.toLocaleString('ja-JP');
      }
      meta.append(time);
      const read = document.createElement('span');
      read.textContent = '既読 ' + (item.readCount || 0) + ' 件';
      if (showRead) meta.append(read);
      card.append(meta);
      decorate(item, card, bubble, line);
      const nodes = separator ? [separator, card] : [card];
      if (nextCache) nextCache.set(item.id, {signature, nodes});
      return nodes;
    });
  }

  const adminVisitorReply = window.createChatReply?.(chatInput);

  const adminVisitorPreviews = window.createChatImagePreviews();
  const staffImagePreviews = window.createChatImagePreviews();

  function decorateVisitorBubble(item, card, bubble, line) {
    if (!item.own && !item.private && item.author !== '管理者') {
      const author=card.querySelector('.staff-message-author');
      const label=author?.textContent||item.author||'利用者';
      const button=visitorProfileShortcut(null,()=>chatOverlay.classList.contains('open')&&lastVisitorChatMessages.some(message=>message.id===item.id&&!message.private&&message.author!=='管理者'),message=>{$('visitorChatStatus').textContent=message;},label,item.id);
      if(button){
        button.classList.add('visitor-chat-profile-trigger','visitor-profile-name');
        button.title='利用者プロフィールを開く';button.setAttribute('aria-label',label+'のプロフィールを開く');
        if(author)author.replaceChildren(button);else card.prepend(button);
      }
    }
    if (adminVisitorReply) window.bindChatReply(bubble, item, adminVisitorReply, true, card);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn danger';
    remove.textContent = '削除';
    remove.addEventListener('click', async () => {
      const token = adminSession.getItem(ADMIN_TOKEN_KEY);
      if (!token || remove.disabled) return;
      closeStaffMessageActions(true);
      if (!confirm('このメッセージを削除しますか？')) return;
      remove.disabled = true;
      try {
        const result = await serverCall('deleteVisitorChatMessage', item.id, false);
        if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
        if (!result?.ok) throw new Error('削除完了を確認できませんでした。');
        visitorChatRevision++;
        lastVisitorChatMessages = lastVisitorChatMessages.filter(message=>message.id!==item.id);
        visitorChatRenderKey = '';
        card.remove();
        if (!chatMessages.querySelector('.staff-message')) renderChatMessages([]);
        $('visitorChatStatus').textContent = 'メッセージを削除しました。';
        await refreshAdminChat();
      } catch (error) {
        if (token === adminSession.getItem(ADMIN_TOKEN_KEY)) {
          $('visitorChatStatus').textContent = '削除に失敗しました：' + (error.message || '通信エラー');
        }
      } finally {
        remove.disabled = false;
      }
    });
    const actions = document.createElement('div');
    actions.append(remove);
    addChatReplyAction(actions, adminVisitorReply, item);
    attachChatMessageActions(line, actions);

    if (item.hasScreenshot) {
      const preview = adminVisitorPreviews.create(item.id, '共有されたスクリーンショット', async () => {
        const token = adminSession.getItem(ADMIN_TOKEN_KEY);
        if (!token) return null;
        const result = await serverCall('getChatScreenshot', item.id);
        return token === adminSession.getItem(ADMIN_TOKEN_KEY) ? result?.image : null;
      });
      bubble.append(preview.button, preview.image);
    }
  }

  let visitorChatRenderKey = '';
  let visitorChatRevision = 0;
  let visitorChatScrollOnOpen = false;
  function scrollVisitorChatToLatest() {
    if (!chatOverlay.classList.contains('open')) return;
    const area = chatMessages.closest('.chat-table-wrap');
    if (area) area.scrollTop = area.scrollHeight;
  }
  function renderChatMessages(messages) {
    const key = JSON.stringify(messages);
    if (key === visitorChatRenderKey) {
      if (visitorChatScrollOnOpen) {scrollVisitorChatToLatest(); visitorChatScrollOnOpen = false;}
      return;
    }
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (holdChatRenderWhileMenuOpen(chatMessages, () => {
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY) && chatOverlay.classList.contains('open')) {
        renderChatMessages(messages);
        updateVisitorChatUnread(messages);
      }
    })) return;
    visitorChatRenderKey = key;
    adminVisitorPreviews.keep(messages.filter(item => item.hasScreenshot).map(item => item.id));
    if (chatMessages.contains(openStaffMessageActions?.trigger)) closeStaffMessageActions();
    const scrollArea = chatMessages.closest('.chat-table-wrap');
    const nearBottom = scrollArea.scrollHeight - scrollArea.scrollTop - scrollArea.clientHeight < 100;
    if (messages.length) {
      const items = messages.map(item => ({...item, own: item.author === '管理者'}));
      chatMessages.replaceChildren(...buildChatBubbles(items, decorateVisitorBubble));
    } else {
      const notice = document.createElement('p');
      notice.className = 'staff-message-notice';
      notice.textContent = 'まだメッセージはありません。';
      chatMessages.replaceChildren(notice);
    }
    if (nearBottom || visitorChatScrollOnOpen) {
      scrollVisitorChatToLatest();
      if (chatOverlay.classList.contains('open')) visitorChatScrollOnOpen = false;
    }
  }
  function updateAdminChatBadge() {
    const badge = $('chatUnreadBadge');
    const notice = $('visitorChatNotice');
    const count = adminUnreadCount;
    badge.hidden = count === 0;
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.setAttribute('aria-label', count + '件の未読メッセージ');
    $('visitorChatNoticeText').textContent = '未読メッセージ ' + count + ' 件';
    notice.hidden = count === 0 || chatOverlay.classList.contains('open') || !adminSession.getItem(ADMIN_TOKEN_KEY);
  }

  function updateVisitorChatUnread(messages) {
    if (!readVisitorChatIds) return;
    const incoming = messages.filter(item => item.id && !item.private && item.author !== '管理者');
    if (chatOverlay.classList.contains('open') && !document.hidden &&
        !chatMessages.contains(openStaffMessageActions?.trigger)) {
      const missing = incoming.map(item=>item.id).filter(id=>!readVisitorChatIds.has(id));
      if(missing.length){
        missing.forEach(id=>readVisitorChatIds.add(id));
        void serverCall('markAdminVisitorChatRead',staffBrowserId,missing.slice(-200)).then(result=>{
          readVisitorChatIds=new Set(result.ids||[]);
        }).catch(error=>{
          missing.forEach(id=>readVisitorChatIds.delete(id));
          console.warn('利用者チャットの既読を保存できませんでした',error);
          adminUnreadCount=incoming.filter(item=>!readVisitorChatIds.has(item.id)).length;
          updateAdminChatBadge();
        });
      }
    }
    adminUnreadCount = incoming.filter(item => !readVisitorChatIds.has(item.id)).length;
    updateAdminChatBadge();
  }

  async function refreshAdminChat() {
    if(!canUse('publicChat'))return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (chatLoading || !token || document.hidden) return;
    const revision = visitorChatRevision;
    chatLoading = true;
    try {
      await loadVisitorChatRead();
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||revision!==visitorChatRevision)return;
      if(!chatOverlay.classList.contains('open')){
        const summary=await serverCall('getChatMessages',{summary:true});
        if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||revision!==visitorChatRevision)return;
        if(!chatOverlay.classList.contains('open')){
          // Older GAS returns full messages. Never put summary rows in the transcript.
          const incoming=Array.isArray(summary.incomingIds)?summary.incomingIds.map(id=>({id})):summary.messages;
          if(Array.isArray(incoming))updateVisitorChatUnread(incoming);
          return;
        }
      }
      const fallback = () => serverCall('getChatMessages');
      const result = await (adminChatRealtime?.read({chat_type:'visitor'}, fallback) ?? fallback());
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY) || revision !== visitorChatRevision) return;
      const messages = Array.isArray(result.messages) ? result.messages.filter(item => !item.private) : [];
      lastVisitorChatMessages = messages;
      // Keep unread state current without building hidden message elements.
      if (!document.hidden && chatOverlay.classList.contains('open')) renderChatMessages(messages);
      updateVisitorChatUnread(messages);
      $('visitorChatStatus').textContent = '';
    } catch (error) {
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||revision!==visitorChatRevision)return;
      if (chatOverlay.classList.contains('open')) $('visitorChatStatus').textContent = '読み込みに失敗しました：' + (error.message || '通信エラー');
    } finally {
      chatLoading = false;
    }
  }
  function hideMainChats() {
    closeVisitorProfile();
    document.querySelectorAll('.admin-settings-page').forEach(panel=>{panel.hidden=true;panel.classList.remove('open');});
    for(const id of ['sideVisitorWarning','sideVisitorDowntime','linkViewsSettings','sidePageGroups','sideImprovementRequests','sidebarSettingsFolder','sideLoginSupport','sideBrowsing'])$(id)?.classList.remove('selected');
    $('adminSettingsPanel')?.querySelectorAll('.lb-settings-row.selected').forEach(row=>row.classList.remove('selected'));
    $('chatOverlay').classList.remove('open');
    $('staffChatOverlay').classList.remove('open');
    adminVisitorDirectChat?.close();
  }
  function openMainChat(panel, title) {
    leaveClickLogs();
    leaveTrash();
    leaveDiagnosis();
    hideMainChats();
    document.querySelector('.workspace').hidden = true;
    $('officialPanel').classList.remove('active');
    document.querySelector('.finder-toolbar').classList.remove('official-toolbar');
    $('addBtn').style.display = 'none';
    $('search').disabled = true;
    $('search').placeholder = title;
    document.querySelectorAll('[data-view]').forEach(button => button.classList.remove('selected'));
    panel.classList.add('open');
  }
  function closeMainChat() {
    hideMainChats();
    document.querySelector('[data-view="all"]').click();
  }
  function openAdminChat(){if(!adminSession.getItem(ADMIN_TOKEN_KEY)){alert('先に管理者ログインをしてください。');return;}visitorChatScrollOnOpen=true;openMainChat(chatOverlay, '利用者チャット');renderChatMessages(lastVisitorChatMessages);scrollVisitorChatToLatest();requestAnimationFrame(scrollVisitorChatToLatest);void loadVisitorChatRead().then(()=>{updateVisitorChatUnread(lastVisitorChatMessages);void refreshAdminChat()}).catch(error=>{$('visitorChatStatus').textContent='既読の取得に失敗しました：'+error.message});}
  $('sideChat').addEventListener('click',openAdminChat);
  $('visitorChatNotice').addEventListener('click', openAdminChat);
  const clickLogPanel=$('clickLogPanel');
  let clickLogsLoaded=false,clickLogsLoading=false,clickBrowserNameSaving=false;
  function historyBrowserCell(log, missingLabel, statusId, viewId, refresh) {
  const browserCell=document.createElement('td');
  browserCell.className='log-browser-id';
  const browserId=document.createElement('div');
  browserId.textContent=log.browserId||missingLabel;
  browserCell.append(browserId);
  if (/^[A-Za-z0-9_-]{8,100}$/.test(log.browserId)) {
    const nameButton=document.createElement('button');
    nameButton.type='button';
    nameButton.className='btn click-browser-name';
    function showName(name) {
      nameButton.dataset.browserName=name;
      nameButton.textContent=name||'名前をつける';
      nameButton.setAttribute('aria-label', name ? name+'の名前を編集（ブラウザID '+log.browserId+'）' : 'ブラウザID '+log.browserId+'に名前をつける');
    }
    if (log.browserId && typeof log.browserName === 'string') visitorBrowserNames.set(log.browserId, log.browserName);
    showName(log.browserName || '');
    nameButton.disabled=!canUse('correction');
    nameButton.addEventListener('click',async()=>{
      if (clickBrowserNameSaving) return;
      const input=window.prompt('ブラウザIDに付ける名前（最大40文字・空欄で解除）',nameButton.dataset.browserName);
      if(input===null || input.trim()===nameButton.dataset.browserName)return;
      const name=input.trim();
      if(name.length>40){$(statusId).textContent='名前は40文字以内で入力してください。';return;}
      clickBrowserNameSaving=true;
      nameButton.disabled=true;
      try{
        const result=await serverCall('setClickBrowserName',log.browserId,name);
        if(!result?.ok)throw new Error('保存完了の応答がありません。');
        visitorBrowserNames.set(log.browserId, name);
        adminVisitorDirectChat.setBrowserName(log.browserId, name);
        clickLogsLoaded=false;
        if (!clickLogPanel.hidden && !$(viewId).hidden) await refresh();
      }catch(error){
        $(statusId).textContent='名前を保存できませんでした：'+(error.message||'通信エラー');
      }finally{
        clickBrowserNameSaving=false;
        nameButton.disabled=false;
      }
    });
    browserCell.prepend(nameButton);
    // The directory already has its own profile button in the actions column.
    const sourceHistory=activeHistory;
    if(viewId==='clickLogView'||sourceHistory?.key==='visitorLogins'){
      appendVisitorProfileShortcut(browserCell,log,()=>!clickLogPanel.hidden&&!$(viewId).hidden&&(viewId==='clickLogView'||activeHistory===sourceHistory),message=>{$(statusId).textContent=message;});
    }
  }
    return browserCell;
  }
  const visitorBrowserNames = new Map();
  let clickHistoryLogs = [];
  let clickLogsCursor = null;
  let clickLogsRevision = 0;
  const clickHistoryPageSize = 100;
  let clickHistoryPage = 0, clickHistoryFiltered = [], clickHistorySearchTimer;
  const clickHistoryPager = document.createElement('nav');
  clickHistoryPager.className = 'click-log-actions';
  clickHistoryPager.setAttribute('aria-label', 'クリック履歴のページ');
  const clickHistoryPrevious = document.createElement('button'), clickHistoryNext = document.createElement('button'), clickHistoryPageLabel = document.createElement('span');
  clickHistoryPrevious.type = clickHistoryNext.type = 'button';
  clickHistoryPrevious.className = clickHistoryNext.className = 'btn';
  clickHistoryPrevious.textContent = '前の100件'; clickHistoryNext.textContent = '次の100件';
  clickHistoryPageLabel.setAttribute('aria-live', 'polite');
  clickHistoryPager.append(clickHistoryPrevious, clickHistoryPageLabel, clickHistoryNext);
  $('clickLogRows').closest('.click-log-table-wrap').after(clickHistoryPager);
  function showClickHistoryPage() {
    const pages = Math.max(1, Math.ceil(clickHistoryFiltered.length / clickHistoryPageSize));
    clickHistoryPage = Math.max(0, Math.min(clickHistoryPage, pages - 1));
    const start = clickHistoryPage * clickHistoryPageSize;
    renderClickLogs(clickHistoryFiltered.slice(start, start + clickHistoryPageSize), false);
    clickHistoryPrevious.disabled = clickHistoryPage === 0;
    clickHistoryNext.disabled = clickHistoryPage >= pages - 1;
    clickHistoryPageLabel.textContent = clickHistoryFiltered.length ? (start + 1) + '〜' + Math.min(start + clickHistoryPageSize, clickHistoryFiltered.length) + '件 ／ ' + clickHistoryFiltered.length + '件' : '0件';
    clickHistoryPager.hidden = clickHistoryFiltered.length <= clickHistoryPageSize;
  }
  function moveClickHistoryPage(delta) {
    clickHistoryPage += delta; showClickHistoryPage();
    const wrap = $('clickLogRows').closest('.click-log-table-wrap');
    wrap.scrollTop = 0; wrap.scrollIntoView({block:'start'});
  }
  clickHistoryPrevious.addEventListener('click', () => moveClickHistoryPage(-1));
  clickHistoryNext.addEventListener('click', () => moveClickHistoryPage(1));
  function updateClickHistory() {
    const query = $('clickHistorySearch').value.trim().toLocaleLowerCase();
    const period = $('clickHistoryPeriod').value;
    const japanDay = value => {
      const date = new Date(value);
      return Number.isFinite(date.getTime()) ? Math.floor((date.getTime() + 9 * 3600000) / 86400000) : null;
    };
    const today = japanDay(Date.now());
    const visible = clickHistoryLogs.filter(log => {
      const day = japanDay(log.clickedAt);
      const matchesPeriod = period === 'all' || (day !== null && day <= today && day >= today - (period === 'week' ? 6 : 0));
      return matchesPeriod && [log.title,log.url,log.browserName,log.browserId].some(value => String(value || '').toLocaleLowerCase().includes(query));
    });
    clickHistoryFiltered = visible;
    showClickHistoryPage();
    const browsers = new Set(visible.map(log => log.browserId).filter(Boolean));
    const links = new Set(visible.map(log => log.url).filter(Boolean));
    $('clickHistorySummary').textContent = visible.length + '件のクリック ／ ' + browsers.size + 'ブラウザ ／ ' + links.size + 'リンク';
  }
  $('clickHistorySearch').addEventListener('input', () => {
    clearTimeout(clickHistorySearchTimer);
    clickHistorySearchTimer = setTimeout(() => {clickHistoryPage = 0; updateClickHistory();}, 180);
  });
  $('clickHistoryPeriod').addEventListener('change', () => {clearTimeout(clickHistorySearchTimer); clickHistoryPage = 0; updateClickHistory();});
  const clickHistoryDateFormat = new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit'});
  const clickHistoryTimeFormat = new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});

  function estimatedVisitLabel(log) {
    if(!Number.isFinite(log.estimatedViewSeconds))return '推定閲覧：未確定';
    const seconds=Math.max(0,Math.round(log.estimatedViewSeconds));
    return '推定閲覧：約'+(seconds>=3600?Math.floor(seconds/3600)+'時間'+Math.floor(seconds%3600/60)+'分':seconds>=60?Math.floor(seconds/60)+'分'+seconds%60+'秒':seconds+'秒');
  }

  function renderClickLogs(logs, remember = true){
    if (remember) { clickHistoryLogs = logs; updateClickHistory(); return; }
    const body=$('clickLogRows');body.replaceChildren();
    const fragment = document.createDocumentFragment();
    if(!logs.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=4;td.className='click-log-empty';td.textContent=clickHistoryLogs.length?'条件に一致する履歴はありません。':'まだクリック履歴はありません。';tr.appendChild(td);body.appendChild(tr);return;}
    logs.forEach(log=>{
      const tr=document.createElement('tr');tr.className='click-entry';const time=document.createElement('td');time.dataset.label='クリック日時';const date=new Date(log.clickedAt);
      time.className = 'click-entry-time';
      if (Number.isNaN(date.getTime())) {
        time.textContent = '日時不明';
      } else {
        const day = document.createElement('span');
        day.textContent = clickHistoryDateFormat.format(date);
        const clock = document.createElement('time');
        clock.dateTime = date.toISOString();
        clock.textContent = clickHistoryTimeFormat.format(date);
        time.append(day, clock);
      }
      const duration=document.createElement('small');duration.className='click-estimated-duration';duration.textContent=estimatedVisitLabel(log);duration.title='LINK BASEから離れて戻るまでの推定時間です。別タブ・アプリの利用時間を含む場合があります。戻っていない記録や過去の記録は未確定です。';time.append(duration);
      const title = document.createElement('td');
      title.dataset.label = 'リンク';
      title.className = 'click-entry-title';
      const titleText = log.title || '（タイトルなし）';
      let url;
      try {
        const parsed = new URL(log.url || '');
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') url = parsed;
      } catch (_) {}
      const titleGroup = document.createElement('div');
      const titleName = document.createElement(url ? 'a' : 'span');
      titleName.textContent = titleText;
      if (url) {
        titleName.href = url.href;
        titleName.target = '_blank';
        titleName.rel = 'noopener noreferrer';
        titleName.title = url.href;
      }
      titleGroup.append(titleName);
      if (url) {
        const domain = document.createElement('small');
        domain.textContent = url.hostname;
        titleGroup.append(domain);
      }
      title.append(titleGroup);
      const browserCell=historyBrowserCell(log, '旧データ（未識別）', 'clickLogStatus', 'clickLogView', refreshClickLogs);browserCell.dataset.label='利用者';
      if (log.banned) {
        const badge = document.createElement('span');
        badge.className = 'click-history-banned';
        badge.textContent = '利用停止中';
        browserCell.append(badge);
      }
      const actionCell = document.createElement('td');
      actionCell.className = 'click-log-action';
      actionCell.dataset.label = '操作';
      const actionMenu = document.createElement('details');
      const actionLabel = document.createElement('summary');
      actionLabel.textContent = '詳細・操作';
      actionLabel.setAttribute('aria-label', titleText + 'の詳細・操作');
      actionMenu.append(actionLabel);
      if (log.url) {
        const fullUrl = document.createElement('div');
        fullUrl.className = 'click-history-full-url';
        fullUrl.textContent = log.url;
        actionMenu.append(fullUrl);
      }
      actionCell.append(actionMenu);
      if (/^[A-Za-z0-9_-]{8,100}$/.test(log.browserId)) {
        const direct = document.createElement('button');
        direct.type = 'button';
        direct.className = 'btn';
        direct.classList.add('lb-direct-action');direct.textContent = '個人トーク';
        direct.addEventListener('click', () => adminVisitorDirectChat.open(log.browserId,
          browserCell.querySelector('.click-browser-name')?.dataset.browserName || log.browserName || ''));
        actionMenu.append(direct);
      }
      const remove=document.createElement('button');remove.type='button';remove.className='btn danger click-log-delete-one';remove.textContent='削除';remove.addEventListener('click',async()=>{
        if(!confirm('「'+(log.title||'（タイトルなし）')+'」のクリック履歴を1件削除しますか？'))return;
        remove.disabled=true;
        try{const result=await serverCall('deleteClickLog',log.id);if(!result||!result.ok)throw new Error('削除完了の応答がありません。');clickLogsRevision++;clickHistoryLogs=clickHistoryLogs.filter(item=>item.id!==log.id);updateClickHistory();$('clickLogStatus').textContent='履歴を1件削除しました。';}
        catch(error){remove.disabled=false;$('clickLogStatus').textContent='削除に失敗しました：'+(error.message||'通信エラー');}
      });
      actionMenu.append(remove);
      if (/^[A-Za-z0-9_-]{8,100}$/.test(log.browserId)) {
        const ban=document.createElement('button');ban.type='button';ban.className='btn click-ban-button'+(log.banned?'':' danger');ban.textContent=log.banned?'BAN解除':'BAN';
        ban.setAttribute('aria-label',(log.banned?'BAN解除':'BAN')+'：ブラウザID '+log.browserId);
        ban.addEventListener('click',async()=>{
          const blocked=!log.banned;
          if(!confirm('ブラウザID '+log.browserId+' を'+(blocked?'BANしますか？ このブラウザのログイン済みセッションも無効になります。':'BAN解除しますか？')))return;
          ban.disabled=true;
          try{await serverCall('setVisitorBan',log.browserId,blocked);clickLogsLoaded=false;await refreshClickLogs();}
          catch(error){$('clickLogStatus').textContent='BAN設定に失敗しました：'+(error.message||'通信エラー');ban.disabled=false;}
        });
        actionMenu.append(ban);
      }
      tr.append(title,browserCell,time,actionCell);fragment.appendChild(tr);
    });
    body.appendChild(fragment);
  }
  async function refreshClickLogs(addMore = false){
    addMore = addMore === true;
    if (clickLogsLoading || (addMore && !clickLogsCursor)) return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token || clickLogPanel.hidden || $('clickLogView').hidden) return;
    clickLogsLoading = true;
    const revision = ++clickLogsRevision;
    const button = $('refreshClickLogs'), moreButton = $('loadMoreClickLogs');
    const status = $('clickLogStatus');
    const isCurrent = () => token === adminSession.getItem(ADMIN_TOKEN_KEY) && revision === clickLogsRevision;
    const isVisible = () => !clickLogPanel.hidden && !$('clickLogView').hidden;
    button.disabled = true;
    moreButton.disabled = true;
    moreButton.hidden = true;
    status.textContent = addMore ? '以前の履歴を読み込んでいます…' : '履歴を読み込んでいます…';
    if (!addMore) clickHistoryPage = 0;
    let cursor = addMore ? clickLogsCursor : null;
    let restarted = false;
    try {
      do {
        const result = await serverCall('getClickLogs', cursor ? {cursor} : {});
        if (!isCurrent()) return;
        if (result?.resetRequired) {
          if (restarted) throw new Error('履歴の更新が続いています。「再読み込み」で最新から取得してください。');
          restarted = true;
          cursor = null;
          clickLogsLoaded = false;
          continue;
        }
        if (result?.pageSize !== 500 || !Array.isArray(result.logs)) throw new Error('GASのCode.gsを最新版に置き換え、デプロイを更新してください。');
        if (cursor && result.nextCursor && cursor.beforeRow === result.nextCursor.beforeRow &&
            cursor.anchor === result.nextCursor.anchor) throw new Error('履歴の取得位置が進みませんでした。');
        const ids = new Set(cursor ? clickHistoryLogs.map(log => log.id) : []);
        const page = result.logs.filter(log => {
          if (ids.has(log.id)) return false;
          ids.add(log.id);
          return true;
        });
        renderClickLogs(cursor ? [...clickHistoryLogs, ...page] : page);
        cursor = result.nextCursor || null;
        clickLogsCursor = cursor;
        clickLogsLoaded = true;
        status.textContent = clickHistoryLogs.length + '件を取得済み' +
          (cursor ? ' · 以前の履歴を自動取得中…' : ' · すべて取得しました');
        if (cursor && isVisible()) await new Promise(resolve => setTimeout(resolve, 0));
      } while ((cursor || restarted && !clickLogsLoaded) && isCurrent() && isVisible());
    } catch(error) {
      if (isCurrent()) {
        status.textContent = '読み込みに失敗しました：' + (error.message || '通信エラー');
        moreButton.hidden = !clickLogsCursor;
      }
    } finally {
      clickLogsLoading = false;
      button.disabled = false;
      moreButton.disabled = false;
    }
  }
  $('loadMoreClickLogs').addEventListener('click', () => refreshClickLogs(true));
  function openClickLogs(history){
    hideMainChats();
    if(!adminSession.getItem(ADMIN_TOKEN_KEY)){alert('先に管理者ログインをしてください。');return;}
    leaveDiagnosis();
    document.querySelector('.workspace').hidden=true;$('officialPanel').classList.remove('active');
    document.querySelector('.finder-toolbar').classList.remove('official-toolbar');
    clickLogPanel.hidden=false;$('trashPanel').hidden=true;$('addBtn').style.display='none';$('search').disabled=true;$('search').placeholder='クリック履歴';$('viewTitle').textContent='クリック履歴';
    document.querySelectorAll('[data-view]').forEach(button=>button.classList.remove('selected'));
    const other = history && history.api ? history : null;
    $('clickLogView').hidden = !!other;
    $('otherHistoryView').hidden = !other;
    $('visitorDirectoryTools').hidden = other?.key !== 'visitorDirectory';
    $('otherHistoryView').classList.toggle('visitor-directory-view', other?.key === 'visitorDirectory');
    resetVisitorDirectory();
    $('visitorDirectorySearch').value = '';
    if($('visitorDirectoryState'))$('visitorDirectoryState').value='';
    $('deleteVisitorLoginLogs').hidden = other?.key !== 'visitorLogins';
    clickLogPanel.setAttribute('aria-label', other ? other.title : 'クリック履歴');
    if (!other && (!clickLogsLoaded || clickLogsCursor)) void refreshClickLogs(clickLogsLoaded);
  }
  $('sideClickLogs').addEventListener('click',openClickLogs);
  let filterAccessPanel = null;
  document.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target || target === $('sideFilterAccess') || !target.closest('.finder-sidebar, .sidebar')) return;
    if(filterAccessPanel){filterAccessPanel.remove();filterAccessPanel=null;document.querySelector('.workspace').hidden=false;}
    $('sideFilterAccess').classList.remove('selected');
    $('sideSchoolAccess')?.classList.remove('selected');
  }, true);
  function createAccessPanel(title,sidebarId){
    document.querySelector('[data-view="all"]').click();
    hideMainChats();
    filterAccessPanel?.remove();
    const panel = document.createElement('section');
    panel.className = 'filter-access-dialog filter-access-panel click-log-panel';
    panel.setAttribute('aria-label', title);
    const heading = document.createElement('h2');
    heading.textContent = title;
    panel.append(heading);
    Object.defineProperty(panel, 'open', {get: () => panel.isConnected && !panel.hidden});
    document.querySelector('.workspace').hidden = true;
    document.querySelector('.finder-content').append(panel);
    filterAccessPanel = panel;
    document.querySelectorAll('.side-item.selected').forEach(item => item.classList.remove('selected'));
    $(sidebarId).classList.add('selected');
    $('viewTitle').textContent = title;
    return panel;
  }
  async function editReportedLink(id){
    if(state.busy)throw new Error('別の処理が完了するまでお待ちください。');
    const token=adminSession.getItem(ADMIN_TOKEN_KEY),panel=filterAccessPanel;
    if(!token)throw new Error('管理者ログインが必要です。');
    setBusy(true);let link;
    try{const data=await serverCall('getLinks');if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||!panel?.open)return null;
      state.links=data.links;window.LinkBaseChatLinks?.setLinks(state.links);state.categories=data.categories;link=state.links.find(item=>String(item.id)===String(id));
      if(!link)throw new Error('このリンクは削除されています。報告一覧を更新してください。');
    }finally{setBusy(false);}
    if(!link)return null;
    return await new Promise(resolve=>{const dialog=$('dlg');dialog.addEventListener('close',()=>resolve(token===adminSession.getItem(ADMIN_TOKEN_KEY)?state.links.find(item=>String(item.id)===String(id)):null),{once:true});openForm(link);});
  }
  window.setupAdminFilterAccess($('sideFilterAccess'),(method,...args)=>serverCall(method,...args),()=>createAccessPanel('フィルター別アクセス状況','sideFilterAccess'),{onEdit:editReportedLink});
  window.setupAdminFilterAccess($('sideSchoolAccess'),(method,...args)=>serverCall(method,...args),()=>createAccessPanel('学校別アクセス状況','sideSchoolAccess'),{mode:'school'});
  window.LinkBaseAdminVisitorSession?.serve(async(browser,secret)=>{
    if(!adminSession.getItem(ADMIN_TOKEN_KEY))return null;
    return serverCall('authenticateVisitorFromAdmin',browser,secret);
  },()=>!!adminSession.getItem(ADMIN_TOKEN_KEY)&&Number(adminSession.getItem(ADMIN_EXPIRY_KEY))>Date.now());
  const otherHistories = [
    {key:'logDashboard',side:'sideLogDashboard',api:'getLogDashboard',title:'ログ分析',description:'直近30日の利用状況とセキュリティ検知をグラフで確認できます。',columns:['ログの集計']},
    {key:'securityEvents',side:'sideSecurityEvents',api:'getSecurityEvents',title:'セキュリティ検知',description:'認証失敗・試行制限・権限のない操作・識別情報の不一致を表示します。期限切れや入力ミスも含むため、不正アクセスの確定を示すものではありません。同じ種類・対象・匿名識別子の記録は10分間隔にまとめます。直近200件。本人確認済みの関連利用者がある記録のみプロフィールを表示します。',columns:['日時','重要度','対象','検知内容','匿名識別子・関連利用者','失敗回数']},
    {key:'visitorDirectory',side:'sideVisitorDirectory',api:'getVisitorDirectory',title:'利用者一覧',description:'ブラウザIDごとに表示します。ログイン日数は保存されている履歴を日本時間で集計します。',columns:['利用者・登録情報','状態・最終ログイン','操作・詳細']},
  {key:'banAppeals', side:'sideBanAppeals', api:'getBanAppeals', title:'異議申し立て', description:'利用停止の見直しを希望する利用者から届いた申し立てです（直近200件）。', columns:['受信日時','ブラウザID','理由','現在の状態','操作']},
  {key:'linkReports', side:'sideLinkReports', api:'getLinkReports', title:'リンク報告', description:'利用者から届いたリンクです。対応済みにチェックすると通知件数が減ります。チェックを外すと未対応に戻せます。', columns:['日時','URL','ブラウザID','状態']},
  {
    "key": "linkOperations",
    "side": "sideLinkOperations",
    "api": "getLinkOperationLogs",
    "title": "リンク操作履歴",
    "description": "通常リンクの追加・編集・削除の記録です（直近200件）。",
    "columns": [
      "日時",
      "操作",
      "リンク名"
    ]
  },
  {
    "key": "visitorLogins",
    "side": "sideVisitorLogins",
    "api": "getVisitorLoginLogs",
    "title": "利用者ログイン履歴",
    "description": "利用者のログイン成功の記録です（直近200件）。学校名・フィルターは現在の登録情報で、ログイン当時の設定ではありません。",
    "columns": [
      "ログイン日時",
      "ブラウザID",
      "学校名（現在）",
      "フィルター（現在）",
      "BAN状態",
      "操作"
    ]
  }
];
  let activeHistory = null;
  let historyRequest = 0;

  function addHistoryBanButton(cell, log, history) {
    if (typeof log.banned !== 'boolean' || !/^[A-Za-z0-9_-]{8,100}$/.test(log.browserId)) return;
    const button = document.createElement('button');
    const nextBanned = !log.banned;
    const label = nextBanned ? 'BAN' : 'BAN解除';
    button.type = 'button';
    button.className = 'btn lb-ban-action' + (nextBanned ? ' danger' : '');
    button.textContent = label;
    button.addEventListener('click', async () => {
      const token = adminSession.getItem(ADMIN_TOKEN_KEY);
      if (!token || activeHistory !== history || $('otherHistoryView').hidden || clickLogPanel.hidden) return;
      if (!confirm((log.browserName || log.browserId) + '（' + log.browserId + '）を' + label + 'しますか？')) return;
      const sameView = () => token === adminSession.getItem(ADMIN_TOKEN_KEY) && activeHistory === history &&
        !$('otherHistoryView').hidden && !clickLogPanel.hidden;
      button.disabled = true;
      try {
        const result = await serverCall('setVisitorBan', log.browserId, nextBanned);
        if (!result?.ok || result.banned !== nextBanned) throw new Error('変更を確認できませんでした。');
        clickLogsLoaded = false;
        if (sameView()) await refreshOtherHistory(history.key === 'visitorDirectory');
      } catch (error) {
        if (sameView()) $('otherHistoryStatus').textContent = label + 'に失敗しました：' + error.message;
      } finally {
        button.disabled = false;
      }
    });
    cell.append(button);
  }

  // Keep the full directory as plain data, not a DOM row for each visitor.
  const VISITOR_DIRECTORY_PAGE_SIZE = 30;
  let visitorDirectoryEntries = [], visitorDirectoryFiltered = [];
  let visitorDirectoryPage = 0, visitorDirectorySearchTimer = 0, visitorDirectoryToken = '';
  const visitorDirectoryCorrections = new Map();

  function isVisitorDirectoryCurrent() {
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    return !!token && token === visitorDirectoryToken && activeHistory?.key === 'visitorDirectory' &&
      !$('otherHistoryView').hidden && !clickLogPanel.hidden;
  }

  function resetVisitorDirectory() {
    closeVisitorProfile();
    clearTimeout(visitorDirectorySearchTimer);
    visitorDirectorySearchTimer = 0;
    visitorDirectoryEntries = [];
    visitorDirectoryFiltered = [];
    visitorDirectoryPage = 0;
    visitorDirectoryToken = '';
    for (const position of ['Top','Bottom']) {
      $('visitorDirectoryPager'+position).hidden = true;
      $('visitorDirectoryPage'+position).textContent = '';
      $('visitorDirectoryPrev'+position).disabled = true;
      $('visitorDirectoryNext'+position).disabled = true;
    }
  }

  function visitorDirectoryPageData(entries, query, page) {
    const normalized = String(query || '').trim().toLowerCase();
    const filtered = normalized ? entries.filter(entry => entry.search.includes(normalized)) : entries;
    const pages = Math.max(1, Math.ceil(filtered.length / VISITOR_DIRECTORY_PAGE_SIZE));
    const index = Math.max(0, Math.min(page, pages - 1));
    const start = index * VISITOR_DIRECTORY_PAGE_SIZE;
    return {filtered, pages, index, start, items:filtered.slice(start,start+VISITOR_DIRECTORY_PAGE_SIZE)};
  }

  function showVisitorDirectoryPage() {
    if (!isVisitorDirectoryCurrent()) return;
    const result = visitorDirectoryPageData(visitorDirectoryFiltered, '', visitorDirectoryPage);
    visitorDirectoryPage = result.index;
    const status = $('otherHistoryStatus');
    const rows = result.items.map(entry => buildVisitorDirectoryRow(entry.log,activeHistory,status));
    if (!rows.length) {
      const row = document.createElement('tr'), cell = row.insertCell();
      cell.colSpan = activeHistory.columns.length;
      cell.className = 'click-log-empty';
      cell.textContent = visitorDirectoryEntries.length ? '条件に一致する利用者はいません。' : 'まだ利用者の記録はありません。';
      rows.push(row);
    }
    $('otherHistoryRows').replaceChildren(...rows);
    const total = visitorDirectoryEntries.length, matched = visitorDirectoryFiltered.length;
    const range = matched ? (result.start+1)+'〜'+(result.start+result.items.length)+'件' : '0件';
    const query = $('visitorDirectorySearch').value.trim();
    status.textContent = (query||$('visitorDirectoryState')?.value) ? matched+'件一致 ／ 全'+total+'件（'+range+'を表示中）' : total+'件のブラウザ（'+range+'を表示中）';
    for (const position of ['Top','Bottom']) {
      $('visitorDirectoryPager'+position).hidden = result.pages <= 1;
      $('visitorDirectoryPrev'+position).disabled = result.index === 0;
      $('visitorDirectoryNext'+position).disabled = result.index >= result.pages-1;
      $('visitorDirectoryPage'+position).textContent = (result.index+1)+' / '+result.pages+'ページ';
    }
  }

  function filterVisitorDirectory(resetPage = true) {
    if (!isVisitorDirectoryCurrent()) return;
    clearTimeout(visitorDirectorySearchTimer);
    visitorDirectorySearchTimer = 0;
    const mode=$('visitorDirectoryState')?.value||'';
    const eligible=visitorDirectoryEntries.filter(({log})=>mode==='banned'?!!log.banned:mode==='active'?!log.banned:mode==='online'?!!log.lastSeen:mode==='offline'?!log.lastSeen:true);
    const result = visitorDirectoryPageData(eligible,$('visitorDirectorySearch').value,resetPage?0:visitorDirectoryPage);
    visitorDirectoryFiltered = result.filtered;
    visitorDirectoryPage = result.index;
    showVisitorDirectoryPage();
  }

  function setVisitorDirectoryLogs(logs, token) {
    closeVisitorProfile();
    visitorDirectoryToken = token;
    visitorDirectoryEntries = logs.map(log => {
      if (log.browserId && typeof log.browserName === 'string') visitorBrowserNames.set(log.browserId,log.browserName);
      return {log,search:[log.browserName,log.nickname,log.browserId,log.members,log.memberNames,log.school,log.filter,log.deviceInfo?.device,log.deviceInfo?.browser].join(' ').toLowerCase()};
    });
    filterVisitorDirectory(false);
  }

  function moveVisitorDirectoryPage(delta) {
    if (!isVisitorDirectoryCurrent()) return;
    if (visitorDirectorySearchTimer) filterVisitorDirectory(true);
    visitorDirectoryPage += delta;
    showVisitorDirectoryPage();
    const wrap = $('otherHistoryRows').closest('.click-log-table-wrap');
    if (wrap) {wrap.scrollTop = 0;wrap.scrollIntoView({block:'start',behavior:'instant'});}
  }
  for (const position of ['Top','Bottom']) {
    $('visitorDirectoryPrev'+position).addEventListener('click',()=>moveVisitorDirectoryPage(-1));
    $('visitorDirectoryNext'+position).addEventListener('click',()=>moveVisitorDirectoryPage(1));
  }
  $('visitorDirectorySearch').addEventListener('input', () => {
    if (!isVisitorDirectoryCurrent()) return;
    clearTimeout(visitorDirectorySearchTimer);
    visitorDirectorySearchTimer = setTimeout(()=>filterVisitorDirectory(true),100);
  });

  $('visitorDirectoryState')?.addEventListener('change',()=>filterVisitorDirectory(true));
  // A single transient profile, using the already authorized directory snapshot.
  let visitorProfileDialog = null;
  // A profile shortcut resolves the exact browser from an authenticated directory
  // response, never a partial history row, display name or anonymous security actor.
  let visitorProfileRequest = 0;
  function visitorProfileShortcut(log, visible, status, label='プロフィール', publicMessageId='') {
    const byMessage=!!publicMessageId;
    if(byMessage?!/^[0-9a-f-]{36}$/i.test(publicMessageId):!/^[A-Za-z0-9_-]{8,100}$/.test(String(log?.browserId||'')))return null;
    const id=log?.browserId,token=adminSession.getItem(ADMIN_TOKEN_KEY);
    const button=document.createElement('button');
    button.type='button';button.className='btn visitor-profile-shortcut';
    button.textContent=label;button.setAttribute('aria-haspopup','dialog');
    const valid=()=>!!token&&adminSession.getItem(ADMIN_TOKEN_KEY)===token&&visible();
    button.addEventListener('click',async()=>{
      if(!valid()||button.disabled)return;
      closeVisitorProfile();
      const request=++visitorProfileRequest;
      button.disabled=true;button.textContent='読み込み中…';
      try{
        const result=await serverCall('getVisitorDirectory',byMessage?{profilePublicMessageId:publicMessageId}:{profileLookupBrowserId:id});
        if(request!==visitorProfileRequest||!valid())return;
        if(byMessage&&result?.profileMessageId!==publicMessageId){status('利用者チャットのプロフィール表示にはGASの更新が必要です。');return;}
        const target=byMessage?result.profileBrowserId:id;
        if(byMessage&&!/^[A-Za-z0-9_-]{8,100}$/.test(String(target||''))){status('この投稿は送信者の識別情報が記録されていません。');return;}
        const profile=Array.isArray(result?.logs)?result.logs.find(item=>item.browserId===target||item.members?.includes(target)):null;
        if(!profile){status('この利用者のプロフィール記録はありません。');return;}
        openVisitorProfile(profile,null,valid);
      }catch(error){
        if(request===visitorProfileRequest&&valid())status('プロフィールを取得できませんでした：'+(error.message||'通信エラー'));
      }finally{button.disabled=false;button.textContent=label;}
    });
    return button;
  }
  function appendVisitorProfileShortcut(host,log,visible,status,label){
    const button=visitorProfileShortcut(log,visible,status,label);
    if(button)host.append(button);
    return button;
  }


  function closeVisitorProfile() {
    visitorProfileRequest++;
    const dialog = visitorProfileDialog;
    visitorProfileDialog = null;
    if (!dialog) return;
    if (dialog.open) dialog.close();
    dialog.remove();
  }

  function openVisitorProfile(log, history, externalGuard) {
    const sourceCurrent=typeof externalGuard==='function'?externalGuard:()=>isVisitorDirectoryCurrent()&&activeHistory===history&&visitorDirectoryEntries.some(entry=>entry.log===log);
    if (!sourceCurrent()) return;
    closeVisitorProfile();
    const make = (tag, className, value) => {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (value !== undefined) element.textContent = String(value);
      return element;
    };
    const plain = value => typeof value === 'string' && value.trim() ? value : '未登録';
    const count = (value, unit) => typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? value.toLocaleString('ja-JP') + unit : '記録なし';
    const date = value => value && Number.isFinite(new Date(value).getTime()) ? directoryDate(value) : '記録なし';
    const flag = value => value === true ? '再入力待ち' : value === false ? '要求なし' : '未取得';
    const alias = plain(log.browserName);
    const displayName = log.browserName || log.nickname || '名前未設定の利用者';
    const dialog = make('dialog','visitor-profile-dialog');
    dialog.id = 'visitorProfileDialog';
    dialog.setAttribute('aria-labelledby','visitorProfileTitle');
    const header = make('header','vp-header');
    const heading = make('div','vp-heading');
    heading.append(make('p','vp-kicker','利用者一覧 / プロフィール'));
    const title = make('h2','', '利用者プロフィール');
    title.id = 'visitorProfileTitle';
    heading.append(title);
    const close = make('button','btn vp-close','閉じる');
    close.type = 'button';
    close.addEventListener('click',closeVisitorProfile);
    header.append(heading,close);

    const scroll = make('div','vp-scroll');
    const hero = make('section','vp-hero');
    const avatar = make('div','vp-avatar',Array.from(String(displayName).trim())[0] || '利');
    avatar.setAttribute('aria-hidden','true');
    const identity = make('div','vp-identity');
    identity.append(make('h3','vp-name',displayName));
    identity.append(make('p','vp-subtitle', 'ブラウザ単位の登録プロフィール'));
    const badges = make('div','vp-badges');
    badges.append(make('span', log.lastSeen ? 'vp-badge is-online' : 'vp-badge',log.lastSeen?'オンライン':'オフライン'));
    const banBadge=make('span',log.banned?'vp-badge is-blocked':'vp-badge',typeof log.banned==='boolean'?(log.banned?'利用停止中':'利用停止なし'):'BAN状態未取得');
    badges.append(banBadge);
    if (log.schoolCorrectionRequired || log.filterCorrectionRequired) badges.append(make('span','vp-badge is-pending','登録情報の再入力待ち'));
    identity.append(badges);
    hero.append(avatar,identity);
    scroll.append(hero);

    const metrics = make('div','vp-metrics');
    for (const [label,value] of [
      ['ログイン日数',count(log.loginDays,'日')],['ログイン回数',count(log.loginCount,'回')],
      ['連続ログイン',count(log.loginStreak,'日')],['リンククリック',count(log.clickCount,'回')]
    ]) {
      const metric = make('div','vp-metric');
      metric.append(make('span','vp-label',label),make('strong','vp-value',value));
      metrics.append(metric);
    }
    scroll.append(metrics);
    const cards = make('div','vp-grid');
    const basicFields=new Map();
    function section(title, facts, wide = false) {
      const card = make('section',wide?'vp-card vp-wide':'vp-card');
      card.append(make('h3','',title));
      const list = make('dl','vp-facts');
      for (const [label,value] of facts) {
        const row = make('div','vp-fact');
        const field=make('dd','',value);
        row.append(make('dt','',label),field);
        basicFields.set(label,field);
        list.append(row);
      }
      card.append(list);
      cards.append(card);
    }
    section('基本情報',[
      ['管理者が設定した名前',alias],
      ['利用者のニックネーム',typeof log.nickname === 'string' ? plain(log.nickname) : '未取得'],
      ['学校名',plain(log.school)],['フィルター',plain(log.filter)],
      ['ブラウザID',plain(log.browserId)],['登録情報の更新',plain(log.profileUpdatedAt)]
    ]);
    section('端末・接続',[
      ['端末の種類',plain(log.deviceInfo?.device)],['ブラウザ',plain(log.deviceInfo?.browser)],
      ['現在の接続状態',log.lastSeen?'オンライン':'オフライン'],
      ['オンライン時の最終確認',date(log.lastSeen)]
    ]);
    section('ログイン・利用状況',[
      ['初回ログイン',date(log.firstLogin)],['最終ログイン',date(log.lastLogin)],
      ['初回ログインから',log.loginDayNumber>0?count(log.loginDayNumber,'日目'):'記録なし'],
      ['ログイン日数',count(log.loginDays,'日')],['ログイン回数',count(log.loginCount,'回')],
      ['連続ログイン',count(log.loginStreak,'日')],['リンククリック数',count(log.clickCount,'回')],
      ['最終クリック日時',date(log.lastClick)],['最終クリックしたリンク',plain(log.lastClickTitle)]
    ]);
    section('サポート・管理状況',[
      ['利用停止（BAN）',typeof log.banned==='boolean'?(log.banned?'利用停止中':'利用停止なし'):'未取得'],
      ['学校名の再入力',flag(log.schoolCorrectionRequired)],['フィルターの再入力',flag(log.filterCorrectionRequired)],
      ['リンク報告',count(log.reports,'件')],['異議申し立て',count(log.appeals,'件')],
      ['必須返信待ち',count(log.requiredReplies,'件')]
    ]);
    scroll.append(cards);
    scroll.append(make('p','vp-note','既存の利用者一覧の記録を表示しています。ログイン日数などは保存されている履歴を日本時間で集計しています。未取得の項目は推測しません。同じ人が別端末を使用すると、別のブラウザの記録になる場合があります。'));

    // Additional history is loaded only for the selected profile. Existing GAS
    // deployments may not yet implement the option; use their scoped APIs where possible.
    const extra = make('div','vp-grid vp-extra');
    const loadStatus = make('p','vp-note','追加の利用者情報を読み込み中…');
    loadStatus.setAttribute('role','status');
    scroll.append(loadStatus,extra);
    function detailSection(title,facts){
      const card=make('section','vp-card');
      card.append(make('h3','',title));
      const list=make('dl','vp-facts');
      for(const [label,value] of facts){
        const row=make('div','vp-fact');
        row.append(make('dt','',label),make('dd','',value));
        list.append(row);
      }
      card.append(list);extra.append(card);return card;
    }
    const duration=seconds=>{
      if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0)return '未計測';
      const s=Math.round(seconds),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
      return (h?h+'時間 ':'')+(m?m+'分 ':'')+(s%60)+'秒';
    };
    const current=()=>visitorProfileDialog===dialog&&dialog.open&&sourceCurrent();
    const historyDefinitions={
      logins:['ログイン履歴',r=>[date(r.date),'ログイン']],
      clicks:['リンククリック履歴',r=>[date(r.date),[plain(r.title),'推定閲覧 '+duration(r.seconds),'戻った時刻 '+date(r.returnedAt)].join(' ／ ')]],
      reports:['リンク報告履歴',r=>[date(r.date),[plain(r.url),r.checked?'確認済み '+date(r.checkedAt):'未確認'].join(' ／ ')]],
      appeals:['異議申し立て履歴',r=>[date(r.date),plain(r.message)]],
      filterReports:['フィルター報告履歴',r=>[date(r.date),[plain(r.title),r.result==='allowed'?'閲覧可能':'閲覧制限',plain(r.filter),plain(r.school)].join(' ／ ')]],
      consents:['利用規約の同意履歴',r=>[date(r.date),'バージョン '+plain(r.version)]],
      noticeReads:['お知らせの既読記録',r=>[date(r.date),'お知らせID '+plain(r.noticeId)]],
      sidebarDays:['右サイドバーの日別利用時間',r=>[plain(r.date),duration(r.ms/1000)]]
    };
    function historyCard(kind,historyPage,legacy=false){
      const definition=historyDefinitions[kind];if(!definition||!historyPage||!Array.isArray(historyPage.items))return;
      const [label,format]=definition;
      const card=make('section','vp-card vp-history-card');
      const details=make('details','vp-history-details');
      details.append(make('summary','',label+'（'+(legacy?'取得分 ':'')+historyPage.total+'件）'));
      const list=make('dl','vp-facts');
      function paint(page){
        for(const item of page.items){
          const [time,value]=format(item);
          const row=make('div','vp-fact');row.append(make('dt','',time),make('dd','',value));list.append(row);
        }
      }
      paint(historyPage);
      if(!historyPage.items.length)list.append(make('p','vp-note','記録はありません。'));
      details.append(list);
      const more=make('button','btn','以前の記録を表示');more.type='button';
      let next=historyPage.nextOffset;more.hidden=next==null||legacy;
      more.addEventListener('click',async()=>{
        if(!current()||next==null||more.disabled)return;
        more.disabled=true;
        try{
          const result=await serverCall('getVisitorDirectory',{profileBrowserId:log.browserId,profileHistory:kind,offset:next});
          if(!current())return;
          const page=result?.histories?.[kind];
          if(result.browserId!==log.browserId||!page||!Array.isArray(page.items))throw Error('履歴を確認できません。');
          paint(page);next=page.nextOffset;more.hidden=next==null;
        }catch(_){if(current())more.textContent='取得に失敗しました。再試行';}
        finally{more.disabled=false;}
      });
      details.append(more);card.append(details);extra.append(card);
    }
    function renderExtra(data,legacy=false){
      if(!current())return;
      extra.replaceChildren();
      if(data.members?.length)detailSection('結合したブラウザ（履歴は合算）',data.members.map((m,i)=>[
        (i===0?'代表 • ':'')+m.id,[m.nickname,m.school,m.filter,m.device,m.browser].filter(Boolean).join(' / ')||'未登録'
      ]));
      if(data.registration){
        const r=data.registration;
        for(const [key,value] of [['利用者のニックネーム',r.nickname],['学校名',r.school],['フィルター',r.filter],['端末の種類',r.deviceInfo?.device],['ブラウザ',r.deviceInfo?.browser],['登録情報の更新',r.updatedAt]]){
          const field=basicFields.get(key);if(field)field.textContent=plain(value);
        }
      }
      const ca=data.clickActivity;
      if(ca){
        detailSection('閲覧時間・アクセス統計',[
          ['推定閲覧時間の合計',ca.measured?duration(ca.totalSeconds):'未計測'],
          ['計測済みクリック',count(ca.measured,'件')],['平均推定閲覧時間',duration(ca.averageSeconds)],
          ['今日のクリック',count(ca.today,'回')],['直近30日のクリック',count(ca.last30Days,'回')],['利用したリンクの種類',count(ca.distinctLinks,'件')]
        ]);
        if(ca.topLinks?.length)detailSection('よく利用したリンク（上位10件）',ca.topLinks.map((r,i)=>[(i+1)+'. '+plain(r.title),count(r.count,'回')]));
      }
      if(data.loginActivity)detailSection('最近のログイン',[
        ['今日',count(data.loginActivity.today,'回')],['直近30日',count(data.loginActivity.last30Days,'回')],['直近30日の利用日数',count(data.loginActivity.activeDays30,'日')]
      ]);
      if('sidebar' in data){const r=data.sidebar;detailSection('右サイドバー利用時間',r?[
        ['累計表示時間',duration(r.totalMs/1000)],['今日の表示時間',duration(r.todayMs/1000)],['直近30日',duration(r.last30DaysMs/1000)],['計測日数',count(r.activeDays,'日')]
      ]:[['記録','個別計測された記録なし']]);}
      if('sidebar30' in data)detailSection('右サイドバー利用時間（直近30日の集計）',data.sidebar30?[
        ['今日の表示時間',duration(data.sidebar30.todayMs/1000)],['直近30日の表示時間',duration(data.sidebar30.last30DaysMs/1000)],['計測日数',count(data.sidebar30.activeDays,'日')]
      ]:[['記録','個別計測された記録なし']]);
      if(data.terms)detailSection('利用規約',[
        ['現在のバージョン',plain(data.terms.version)],['同意状態',data.terms.accepted?'同意済み':'同意記録なし'],['同意日時',date(data.terms.acceptedAt)],['同意の要求',data.terms.accepted?'不要':log.loginDayNumber>=4?'必要':'開始前']
      ]);
      if(data.downtime)detailSection('利用休止時間',[
        ['設定',data.downtime.enabled?'有効':'無効'],['開始（日本時間）',plain(data.downtime.start)],['終了（日本時間）',plain(data.downtime.end)],
        ['現在',data.downtime.invalid?'設定不正':data.downtime.active?'休止時間中':'休止時間外']
      ]);
      if('warning' in data)detailSection('警告',data.warning?[
        ['状態','有効'],['警告文',plain(data.warning.message)],['発行日時',plain(data.warning.issuedAt)]
      ]:[['状態','有効な警告なし']]);
      if(data.filterActivity)detailSection('フィルター報告集計',[
        ['閲覧可能',count(data.filterActivity.allowed,'件')],['閲覧制限',count(data.filterActivity.blocked,'件')]
      ]);
      if(typeof data.uncheckedReports==='number')detailSection('リンク報告の対応状況',[['未確認',count(data.uncheckedReports,'件')]]);
      for(const kind of Object.keys(historyDefinitions))historyCard(kind,data.histories?.[kind],legacy);
      loadStatus.textContent=legacy?'追加情報の一部を既存APIから取得しました。全項目を表示するにはGASの更新が必要です。':'追加情報を取得しました。履歴は展開すると閲覧でき、50件ずつ追加表示できます。閲覧時間は記録された推定値です。';
      if(data.errors?.length)loadStatus.textContent+=' 取得できなかった項目：'+data.errors.join('、')+'。';
    }
    async function loadExtras(){
      try{
        const data=await serverCall('getVisitorDirectory',{profileBrowserId:log.browserId});
        if(!current())return;
        if(data?.browserId===log.browserId&&data.histories){renderExtra(data);return;}
      }catch(_){if(!current())return;}
      // Before the matching GAS is deployed, still show the existing per-browser
      // warnings, downtime and paged click data, without treating missing fields as zero.
      const items=await Promise.allSettled([
        serverCall('getVisitorDowntime',log.browserId),
        serverCall('getVisitorWarning',log.browserId),
        serverCall('getClickLogs',{browserId:log.browserId}),
        serverCall('getVisitorLoginLogs'),
        serverCall('getLinkReports',{}),
        serverCall('getBanAppeals'),
        serverCall('getFilterAccessSummary'),
        serverCall('getLogDashboard')
      ]);
      if(!current())return;
      const data={histories:{},errors:[]};
      const value=(i,label)=>{if(items[i].status==='fulfilled')return items[i].value;data.errors.push(label);return null;};
      const downtime=value(0,'休止時間');if(downtime?.config)data.downtime={...downtime.config,...downtime.state};
      const warning=value(1,'警告');if(warning&&Object.prototype.hasOwnProperty.call(warning,'warning'))data.warning=warning.warning;
      const clicks=value(2,'クリック履歴');
      const legacyPage=(rows)=>({items:rows,total:rows.length,nextOffset:null});
      if(Array.isArray(clicks?.logs))data.histories.clicks=legacyPage(clicks.logs.filter(r=>r.browserId===log.browserId).map(r=>({date:r.clickedAt,title:r.title,seconds:r.estimatedViewSeconds,returnedAt:r.returnedAt})));
      const logins=value(3,'ログイン履歴');if(Array.isArray(logins?.logs))data.histories.logins=legacyPage(logins.logs.filter(r=>r.browserId===log.browserId).map(r=>({date:r.date})));
      const reports=value(4,'リンク報告');if(Array.isArray(reports?.reports))data.histories.reports=legacyPage(reports.reports.filter(r=>r.browserId===log.browserId));
      const appeals=value(5,'異議申し立て');if(Array.isArray(appeals?.logs))data.histories.appeals=legacyPage(appeals.logs.filter(r=>r.browserId===log.browserId));
      const filter=value(6,'フィルター報告');if(Array.isArray(filter?.reports)){
        const own=filter.reports.filter(r=>r.browser===log.browserId).map(r=>({date:r.updatedAt,filter:r.filter,school:r.school,result:r.result,title:r.title}));
        data.histories.filterReports={...legacyPage(own.slice(0,50)),total:own.length};data.filterActivity={allowed:own.filter(r=>r.result==='allowed').length,blocked:own.filter(r=>r.result==='blocked').length};
      }
      const dashboard=value(7,'右サイドバー利用時間');if(Array.isArray(dashboard?.rightSidebarByVisitor)){
        const r=dashboard.rightSidebarByVisitor.find(item=>item.browserId===log.browserId);
        data.sidebar30=r?{todayMs:r.todayMs,last30DaysMs:r.totalMs,activeDays:r.activeDays}:null;
      }
      renderExtra(data,true);
    }

    const footer = make('footer','vp-footer');
    const chat = make('button','btn lb-direct-action','個人トークを開く');
    chat.type = 'button';
    chat.addEventListener('click',()=>{
      if (!sourceCurrent()) return closeVisitorProfile();
      closeVisitorProfile();
      adminVisitorDirectChat.open(log.browserId,log.browserName || log.nickname || '');
    });
    const historyButton = make('button','btn lb-click-action','クリック履歴を開く');
    historyButton.type = 'button';
    historyButton.addEventListener('click',()=>{
      if (!sourceCurrent()) return closeVisitorProfile();
      closeVisitorProfile();
      visitorClickHistory(log).click();
    });
    const banControl=make('section','vp-card vp-wide vp-ban-control');
    const banTitle=make('h3','','利用制限');
    const banDescription=make('p','vp-note','このブラウザIDの利用を停止、または解除します。実行前に現在の状態を確認します。');
    const banStatus=make('p','vp-ban-status');banStatus.setAttribute('role','status');banStatus.setAttribute('aria-live','polite');
    const banButton=make('button','btn vp-ban-button');banButton.type='button';
    let banned=typeof log.banned==='boolean'?log.banned:null;
    const paintBan=()=>{
      const label=banned===null?'BAN状態を確認':banned?'BAN解除':'BANする';
      banButton.textContent=label;banButton.classList.toggle('danger',banned!==true);
      banBadge.textContent=banned===null?'BAN状態未取得':banned?'利用停止中':'利用停止なし';
      banBadge.classList.toggle('is-blocked',banned===true);
      const field=basicFields.get('利用停止（BAN）');if(field)field.textContent=banned===null?'未取得':banned?'利用停止中':'利用停止なし';
    };
    function syncBan(value){
      banned=value;log.banned=value;
      const cached=visitorDirectoryEntries.find(entry=>entry.log.browserId===log.browserId)?.log;
      if(cached)cached.banned=value;
      for(const record of clickHistoryLogs)if(record.browserId===log.browserId)record.banned=value;
      paintBan();
    }
    paintBan();
    banButton.addEventListener('click',async()=>{
      const token=adminSession.getItem(ADMIN_TOKEN_KEY);
      if(!token||!current()||banButton.disabled)return;
      const sameSession=()=>token===adminSession.getItem(ADMIN_TOKEN_KEY);
      banButton.disabled=true;banStatus.textContent='現在のBAN状態を確認中…';
      try{
        // The directory can be cached; confirm using the current server-side BAN list.
        const state=await serverCall('getBanVisitors');
        if(!sameSession()||!current())return;
        if(!Array.isArray(state?.logs))throw Error('現在のBAN状態を確認できませんでした。');
        const match=state.logs.find(row=>row.browserId===log.browserId);
        if(match&&typeof match.banned!=='boolean')throw Error('現在のBAN状態を確認できませんでした。');
        syncBan(match?match.banned:false);
        const next=!banned,label=next?'BAN':'BAN解除';
        banStatus.textContent='';
        if(!confirm(displayName+'（'+log.browserId+'）を'+label+'しますか？'+(next?' このブラウザの利用を停止します。':'')))return;
        if(!sameSession()||!current())return;
        banStatus.textContent=label+'を実行中…';
        const result=await serverCall('setVisitorBan',log.browserId,next);
        if(!result?.ok||result.banned!==next)throw Error('変更を確認できませんでした。');
        if(!sameSession())return;
        syncBan(next);clickLogsLoaded=false;
        if(current())banStatus.textContent=label+'しました。';
        // Keep the original screen and profile open; reload rows after closing.
        if(isVisitorDirectoryCurrent())filterVisitorDirectory(false);
      }catch(error){if(sameSession()&&current())banStatus.textContent='BAN設定に失敗しました：'+(error.message||'通信エラー');}
      finally{banButton.disabled=false;}
    });
    banControl.append(banTitle,banDescription,banButton,banStatus);
    cards.append(banControl);
    const supportButton=make('button','btn lb-support-action','ログイン前チャット');supportButton.type='button';
    supportButton.addEventListener('click',()=>{if(!sourceCurrent())return;closeVisitorProfile();openAdminLoginSupport(log.browserId);});
    footer.append(chat,historyButton,supportButton);
    dialog.append(header,scroll,footer);
    dialog.addEventListener('close',()=>{
      if (visitorProfileDialog === dialog) visitorProfileDialog = null;
      dialog.remove();
    });
    document.body.append(dialog);
    visitorProfileDialog = dialog;
    try { dialog.showModal(); } catch (error) { closeVisitorProfile(); throw error; }
    void loadExtras().catch(()=>{if(current())loadStatus.textContent='追加情報を取得できませんでした。プロフィールを開き直してください。';});
  }

  function buildVisitorDirectoryRow(log, history, status) {
    const row = document.createElement('tr');
    row.dataset.browserId = log.browserId;
    row.classList.add('directory-row');
    row.classList.toggle('directory-row-online', !!log.lastSeen);
    row.classList.toggle('directory-row-banned', !!log.banned);
    const identity = historyBrowserCell(log, '未記録', 'otherHistoryStatus', 'otherHistoryView', () => {if (isVisitorDirectoryCurrent()) return refreshOtherHistory(true);});
    const browserId = identity.querySelector('div');
    browserId.classList.add('directory-browser-id');
    browserId.textContent = 'ID: ' + log.browserId + (log.members?'（'+log.members.length+'件結合）':'');
    row.append(identity);
    const registration = document.createElement('div');
    registration.className = 'directory-registration';
    [['学校', log.school], ['フィルター', log.filter], ['端末',log.deviceInfo?.device || '未取得'], ['ブラウザ',log.deviceInfo?.browser || '未取得']].forEach(([label, value]) => {
      const item = document.createElement('span');
      item.className = value ? '' : 'is-empty';
      const key = document.createElement('small');
      key.textContent = label;
      item.append(key, document.createTextNode(value || '未登録'));
      registration.append(item);
    });
    identity.append(registration);

    const overview = row.insertCell();
    const badges = document.createElement('div');
    badges.className = 'directory-badges';
    const presence = document.createElement('span');
    presence.className = log.lastSeen ? 'directory-online' : 'directory-offline';
    presence.textContent = log.lastSeen ? 'オンライン' : 'オフライン';
    badges.append(presence);
    if (log.loginStreak >= 3) {
      const regular = document.createElement('span');
      regular.className = 'directory-regular';
      regular.textContent = '常連';
      regular.title = log.loginStreak + '日連続ログイン（日本時間）';
      badges.append(regular);
    }
    if (log.banned) {
      const banned = document.createElement('span');
      banned.className = 'directory-banned';
      banned.textContent = 'BAN中';
      badges.append(banned);
    }
    const waiting = document.createElement('span');
    waiting.className = 'directory-waiting';
    waiting.textContent = '再入力待ち';
    badges.append(waiting);
    const lastLogin = document.createElement('p');
    lastLogin.className = 'directory-secondary';
    lastLogin.textContent = '最終ログイン ' + directoryDate(log.lastLogin);
    const stats = document.createElement('div');
    stats.className = 'directory-stats';
    [['ログイン', (log.loginDays || 0) + '日'], ['連続', (log.loginStreak || 0) + '日'], ['クリック', (log.clickCount || 0) + '回']].forEach(([label, value]) => {
      const item = document.createElement('span');
      const key = document.createElement('small');
      const num = document.createElement('b');
      key.textContent = label;
      num.textContent = value;
      item.append(key, num);
      stats.append(item);
    });
    overview.append(badges, lastLogin, stats);

    const actions = row.insertCell();
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '履歴・再入力の設定';
    details.append(summary);
    waiting.hidden = !log.schoolCorrectionRequired && !log.filterCorrectionRequired;
    // A collapsed details element does not need dozens of nodes or listeners.
    details.addEventListener('toggle', () => {
      if (!details.open || details.dataset.loaded) return;
      details.dataset.loaded = '1';
      const historyList = document.createElement('dl');
      const facts = [
        ['登録情報の更新', log.profileUpdatedAt || '記録なし'],
        ['初回ログイン', directoryDate(log.firstLogin)],
        ['初回ログインから', log.loginDayNumber ? log.loginDayNumber + '日目' : '記録なし'],
        ['ログイン日数・回数', log.loginDays + '日 ／ ' + log.loginCount + '回'],
        ['連続ログイン', log.loginStreak + '日'],
        ['クリック', log.clickCount + '回'],
        ['最終クリック', [directoryDate(log.lastClick), log.lastClickTitle].filter(Boolean).join(' ／ ')],
        ['最終接続', directoryDate(log.lastSeen)],
        ['BAN状態', log.banned ? 'BAN中' : '未BAN'],
        ['リンク報告', log.reports + '件'],
        ['異議申し立て', log.appeals + '件'],
        ['必須返信待ち', log.requiredReplies + '件']
      ];
      facts.forEach(([label, value]) => {
        const term = document.createElement('dt');
        const data = document.createElement('dd');
        term.textContent = label;
        data.textContent = value;
        historyList.append(term, data);
      });
      details.append(historyList);
      const profile = document.createElement('div');
      profile.className = 'directory-corrections';
      details.append(profile);
      const pending = [!!log.schoolCorrectionRequired, !!log.filterCorrectionRequired];
      const corrections = [
        [log.school, [0], '学校名', 'requestVisitorSchoolCorrection'],
        [log.filter, [1], 'フィルター', 'requestVisitorFilterCorrection'],
        [log.school && log.filter, [0, 1], 'どちらも', 'requestVisitorSchoolAndFilterCorrection']
      ];
      const controls = [];
      function updateCorrectionControls(busy) {
        waiting.hidden = !pending.some(Boolean);
        controls.forEach(({button, fields, label}) => {
          const waiting = fields.every(field => pending[field]);
          const subject = fields.length === 2 ? '学校名とフィルター' : label;
          button.disabled = busy || waiting || visitorDirectoryCorrections.has(log.browserId);
          button.textContent = waiting ? subject + 'の再入力待ち'
            : label + (fields.length === 2 ? '' : 'の') + '再入力を求める';
        });
      }
      for (const [value, fields, label, method] of corrections) {
        if (!value) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn';
        controls.push({button, fields, label});
        button.addEventListener('click', async () => {
          const token = adminSession.getItem(ADMIN_TOKEN_KEY);
          if (!isVisitorDirectoryCurrent() || !token || visitorDirectoryCorrections.has(log.browserId)) return;
          const subject = fields.length === 2 ? '学校名とフィルター' : label;
          if (!confirm((log.browserName || log.browserId) + 'に、次回ログイン時の' + subject + 'の再入力を求めますか？')) return;
          const operation = {};
          visitorDirectoryCorrections.set(log.browserId, operation);
          updateCorrectionControls(true);
          try {
            const result = await serverCall(method, log.browserId);
            if (!result?.ok) throw new Error('設定を確認できませんでした。');
            if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
            const current = visitorDirectoryEntries.find(entry => entry.log.browserId === log.browserId)?.log;
            fields.forEach(field => {
              pending[field] = true;
              const key = field === 0 ? 'schoolCorrectionRequired' : 'filterCorrectionRequired';
              log[key] = true;
              if (current) current[key] = true;
            });
          } catch (error) {
            if (token === adminSession.getItem(ADMIN_TOKEN_KEY) && isVisitorDirectoryCurrent()) status.textContent = '設定に失敗しました：' + error.message;
          } finally {
            if (visitorDirectoryCorrections.get(log.browserId) === operation) visitorDirectoryCorrections.delete(log.browserId);
            updateCorrectionControls(false);
            // Paging/search may have replaced this row while the request was running.
            if (token === adminSession.getItem(ADMIN_TOKEN_KEY) && isVisitorDirectoryCurrent() && !row.isConnected) {
              const mounted = Array.from($('otherHistoryRows').children).find(item => item.dataset.browserId === log.browserId);
              if (mounted) {
                const wasOpen = !!mounted.querySelector('details')?.open;
                const next = buildVisitorDirectoryRow(visitorDirectoryEntries.find(entry => entry.log.browserId === log.browserId).log,history,status);
                mounted.replaceWith(next);
                if (wasOpen) next.querySelector('details').open = true;
              }
            }
          }
        });
        button.classList.add('lb-correction-action');profile.append(button);
      }
      updateCorrectionControls(false);
    });
    const direct = document.createElement('button');
    direct.type = 'button';
    direct.className = 'btn';
    direct.classList.add('lb-direct-action');direct.textContent = '個人トーク';
    direct.addEventListener('click', () => adminVisitorDirectChat.open(log.browserId, log.browserName));
    const shortcuts = document.createElement('div');
    shortcuts.className = 'directory-corrections';
    const profileButton = document.createElement('button');
    profileButton.type = 'button';
    profileButton.className = 'btn';
    profileButton.textContent = 'プロフィール';
    profileButton.setAttribute('aria-haspopup','dialog');
    profileButton.addEventListener('click',()=>openVisitorProfile(log,history));
    shortcuts.append(profileButton,direct);

    addHistoryBanButton(shortcuts, log, history);
    shortcuts.append(visitorClickHistory(log));
    actions.append(shortcuts, details);
    return row;
  }

  function visitorClickHistory(log) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.classList.add('lb-click-action');button.textContent = 'クリック履歴';
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => {
      const dialog = document.createElement('dialog');
      dialog.className = 'directory-history-dialog';
      dialog.setAttribute('aria-labelledby', 'directoryHistoryTitle');
      dialog.innerHTML = '<header><div><h2 id="directoryHistoryTitle">クリック履歴</h2><p data-visitor></p></div><form method="dialog"><button class="btn" autofocus>閉じる</button></form></header>' +
        '<p data-status role="status"></p><div class="directory-history-scroll"><table><thead><tr><th scope="col">リンク名</th><th scope="col">日時（日本時間）</th></tr></thead><tbody></tbody></table></div>' +
        '<button type="button" class="btn" data-more hidden>以前の履歴を表示</button>';
      dialog.querySelector('[data-visitor]').textContent = [log.browserName, 'ID: ' + log.browserId].filter(Boolean).join(' ／ ');
      const status = dialog.querySelector('[data-status]');
      const rows = dialog.querySelector('tbody');
      const more = dialog.querySelector('[data-more]');
      const scroll = dialog.querySelector('.directory-history-scroll');
      scroll.hidden = true;
      const token = adminSession.getItem(ADMIN_TOKEN_KEY);
      const isCurrent = () => dialog.open && token === adminSession.getItem(ADMIN_TOKEN_KEY);
      let cursor = null;
      async function load() {
        if (!isCurrent() || more.disabled) return;
        more.disabled = true;
        status.textContent = '読み込み中…';
        try {
          let result = await serverCall('getClickLogs', {browserId:log.browserId, cursor});
          if (!isCurrent()) return;
          if (result?.resetRequired) {
            cursor = null;
            rows.replaceChildren();
            scroll.hidden = true;
            result = await serverCall('getClickLogs', {browserId:log.browserId});
          }
          if (!isCurrent()) return;
          if (result?.pageSize !== 50 || !Array.isArray(result.logs) ||
              result.logs.some(item => item.browserId !== log.browserId)) {
            throw new Error('GASのCode.gsを最新版に更新し、再デプロイしてください。');
          }
          rows.append(...result.logs.map(item => {
            const row = document.createElement('tr');
            row.insertCell().textContent = item.title || item.url || '名称未登録';
            const timingCell=row.insertCell();timingCell.textContent = directoryDate(item.clickedAt);const duration=document.createElement('small');duration.style.display='block';duration.textContent=estimatedVisitLabel(item);timingCell.append(duration);
            return row;
          }));
          cursor = result.nextCursor;
          scroll.hidden = !rows.children.length;
          more.hidden = !cursor;
          more.textContent = '以前の履歴を表示';
          status.textContent = rows.children.length ? rows.children.length + '件を表示中' : 'クリック履歴はありません。';
        } catch (error) {
          if (!isCurrent()) return;
          status.textContent = '取得に失敗しました：' + error.message;
          more.textContent = '再試行';
          more.hidden = false;
        } finally {
          more.disabled = false;
        }
      }
      more.addEventListener('click', load);
      dialog.addEventListener('close', () => {
        dialog.remove();
        if (button.isConnected) button.focus();
      }, {once:true});
      document.body.append(dialog);
      dialog.showModal();
      void load();
    });
    return button;
  }

  const directoryDate = value => value ? new Date(value).toLocaleString('ja-JP', {timeZone:'Asia/Tokyo'}) : '記録なし';

  async function refreshOtherHistory(force = false) {
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    const history = activeHistory;
    if (!token || !history || $('otherHistoryView').hidden || clickLogPanel.hidden) return;
    const request = ++historyRequest;
    const button = $('refreshOtherHistory');
    const status = $('otherHistoryStatus');
    button.disabled = true;
    status.textContent = history.key === 'logDashboard' ? 'ログ分析を読み込んでいます…' : '履歴を読み込んでいます…';
    $('otherHistoryRows').setAttribute('aria-busy', String(history.key === 'logDashboard' || history.key === 'visitorDirectory'));
    if (history.key === 'logDashboard') {
      const row = document.createElement('tr');
      const cell = row.insertCell();
      cell.colSpan = history.columns.length;
      window.renderLogDashboardSkeleton(cell);
      $('otherHistoryRows').replaceChildren(row);
    }
    try {
      const result = history.key === 'visitorDirectory' && force === true
        ? await serverCall(history.api, {refresh:true}) : await serverCall(history.api);
      if (request !== historyRequest || token !== adminSession.getItem(ADMIN_TOKEN_KEY) || activeHistory !== history || $('otherHistoryView').hidden || clickLogPanel.hidden) return;
      if (history.key === 'logDashboard') {
        const row = document.createElement('tr');
        const cell = row.insertCell();
        cell.colSpan = history.columns.length;
        window.renderLogDashboard(cell,result,{
          createProfileShortcut:(item,label)=>visitorProfileShortcut(
            {browserId:item.browserId},
            ()=>token===adminSession.getItem(ADMIN_TOKEN_KEY)&&activeHistory===history&&!$('otherHistoryView').hidden&&!clickLogPanel.hidden&&cell.isConnected,
            message=>{status.textContent=message;},label
          )
        });
        $('otherHistoryRows').replaceChildren(row);
        status.textContent = '直近30日の集計（日本時間）';
        return;
      }
      const isCounter = history.key === 'visitorCounter';
      const logs = isCounter ? (Array.isArray(result.days) ? result.days : []) : (history.key === 'linkReports' ? (result.reports || []) : (result.logs || []));
      if (history.key === 'visitorDirectory') {
        if (!Array.isArray(logs)) throw new Error('利用者一覧の応答が不正です。');
        setVisitorDirectoryLogs(logs,token);
        return;
      }
      const rows = logs.map(log => {
        const row = document.createElement('tr');
        if (history.key === 'onlineVisitors') {
          row.append(historyBrowserCell(log, '未記録', 'otherHistoryStatus', 'otherHistoryView', refreshOtherHistory));
          row.insertCell().textContent = log.school || '未登録';
          row.insertCell().textContent = log.filter || '未登録';
          row.insertCell().textContent = new Date(log.lastSeen).toLocaleString('ja-JP', {timeZone:'Asia/Tokyo'});
          row.insertCell().textContent = '● オンライン';
          return row;
        }
        if (history.key === 'banVisitors') {
          row.append(historyBrowserCell(log, '未記録', 'otherHistoryStatus', 'otherHistoryView', refreshOtherHistory));
          row.insertCell().textContent = log.school || '未登録';
          row.insertCell().textContent = log.filter || '未登録';
          row.insertCell().textContent = log.lastLogin ? new Date(log.lastLogin).toLocaleString('ja-JP', {timeZone:'Asia/Tokyo'}) : '記録なし';
          row.insertCell().textContent = log.banned ? 'BAN中' : '未BAN';
          addHistoryBanButton(row.insertCell(), log, history);
          return row;
        }
        const cells = isCounter ? [log.date, Number(log.count || 0).toLocaleString('ja-JP') + '人'] : [new Date(log.date).toLocaleString('ja-JP')];
        if (history.key === 'banAppeals') {
          cells.push(log.browserId, log.message, log.banned ? '利用停止中' : '利用停止なし');
          row.classList.add('ban-appeal-row');
        }
        if (history.key === 'securityEvents') {
          cells.push(log.severity, log.authTarget || ({ADMIN:'管理者用パスワード・認証',AUDIT:'最高管理者用パスワード（K:）',VISITOR:'利用者用パスワード・認証',MEMO:'メモ帳用パスワード'})[log.scope] || log.scope, log.description, log.actor, log.failures || '—');
          if (log.severity === '警告') row.style.color = '#ffbd83';
        }
        if (history.key === 'linkOperations') cells.push(log.action, log.title || log.linkId);
        if (history.key === 'linkReports') cells.push(log.url, log.browserId || '未記録');
        cells.forEach(value => { row.insertCell().textContent = value; });
        const profileVisible=()=>activeHistory===history&&!$('otherHistoryView').hidden&&!clickLogPanel.hidden;
        const profileStatus=message=>{$('otherHistoryStatus').textContent=message;};
        if (history.key === 'banAppeals') {
          const action=row.insertCell();
          appendVisitorProfileShortcut(action,log,profileVisible,profileStatus);
          addHistoryBanButton(action, log, history);
        }
        if (history.key === 'securityEvents') {
          // Only an explicit server-confirmed related visitor ID is usable.
          const actorCell=row.cells[4];
          if(log.scope==='VISITOR'&&log.relatedVisitorBrowserId){
            appendVisitorProfileShortcut(actorCell,{browserId:log.relatedVisitorBrowserId},profileVisible,profileStatus,'関連利用者のプロフィール');
          }else{
            const note=document.createElement('small');note.className='visitor-profile-unlinked';note.textContent='匿名記録・紐付けなし';actorCell.append(note);
          }
        }
        if (history.key === 'linkReports') {
          appendVisitorProfileShortcut(row.cells[2],log,profileVisible,profileStatus);
          const urlCell = row.cells[1];
          try {
            const url = new URL(String(log.url || ''));
            if (url.protocol === 'https:' || url.protocol === 'http:') {
              const link = document.createElement('a');
              link.href = url.href;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              link.textContent = String(log.url);
              link.style.textDecoration = 'underline';
              link.style.overflowWrap = 'anywhere';
              urlCell.replaceChildren(link);
            }
          } catch (_) { /* Keep invalid URLs as plain text. */ }
          const label=document.createElement('label'),check=document.createElement('input'),caption=document.createElement('span');label.className='report-check';check.type='checkbox';check.checked=!!log.checked;check.setAttribute('aria-label','このリンク報告を対応済みにする');caption.textContent=check.checked?'対応済み':'未対応';check.onchange=async()=>{const previous=!!log.checked;check.disabled=true;try{await serverCall('markLinkReportChecked',log.id,check.checked);log.checked=check.checked;caption.textContent=check.checked?'対応済み':'未対応';void refreshLinkReportBadge();}catch(error){check.checked=previous;$('otherHistoryStatus').textContent='対応状況を保存できませんでした：'+error.message;}finally{check.disabled=false;}};label.append(check,caption);row.insertCell().append(label);
        }
        if (history.key === 'visitorLogins') {
          const browserCell = historyBrowserCell(log, '未記録', 'otherHistoryStatus', 'otherHistoryView', refreshOtherHistory);
          if (log.regularVisitor) {
            const badge = document.createElement('span');
            badge.className = 'regular-visitor-label';
            badge.textContent = '常連';
            badge.title = String(log.loginStreak) + '日連続ログイン（日本時間・今日または昨日まで）';
            browserCell.append(badge);
          }
          row.append(browserCell);
          row.insertCell().textContent = log.school || '未登録';
          row.insertCell().textContent = log.filter || '未登録';
          row.insertCell().textContent = log.banned === true ? 'BAN中' : log.banned === false && log.browserId ? '未BAN' : '不明';
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'btn danger';
          remove.textContent = '削除';
          remove.classList.add('lb-log-remove');remove.disabled = !log.id;
          remove.addEventListener('click', () => removeVisitorLogins(remove, log.id));
          const cell = row.insertCell();
          cell.className = 'click-log-action';
          cell.appendChild(remove);
          addHistoryBanButton(cell, log, history);
        }
        return row;
      });
      if (!rows.length) {
        const row = document.createElement('tr');
        const cell = row.insertCell();
        cell.colSpan = history.columns.length;
        cell.className = 'click-log-empty';
        cell.textContent = history.key === 'onlineVisitors' ? '現在オンラインの利用者はいません。' : 'まだ履歴はありません。';
        rows.push(row);
      }
      $('otherHistoryRows').replaceChildren(...rows);
      status.textContent = isCounter
        ? '今日 '+Number(result.today || 0).toLocaleString('ja-JP')+'人 ／ 総来客 '+Number(result.total || 0).toLocaleString('ja-JP')+'人 ／ 日付別 '+logs.length+'日を表示中'
        : history.key === 'onlineVisitors' ? logs.length + '人の利用者がオンライン' : history.key === 'banVisitors' ? logs.length + '件のブラウザを表示中' : '直近 ' + logs.length + ' 件を表示中';
    } catch (error) {
      if (request === historyRequest) {
        status.textContent = '読み込みに失敗しました：' + error.message;
        if (history.key === 'logDashboard') {
          const row = document.createElement('tr');
          const cell = row.insertCell();
          cell.colSpan = history.columns.length;
          cell.textContent = 'ログ分析を取得できませんでした。「再読み込み」で再試行できます。';
          $('otherHistoryRows').replaceChildren(row);
        }
      }
    } finally {
      if (request === historyRequest) {
        button.disabled = false;
        $('otherHistoryRows').setAttribute('aria-busy', 'false');
      }
    }
  }



  async function removeVisitorLogins(button, id) {
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token || button.disabled || activeHistory?.key !== 'visitorLogins' || $('otherHistoryView').hidden || clickLogPanel.hidden) return;
    const prompt = id ? 'このログイン履歴を削除しますか？' : '利用者ログイン履歴をすべて削除しますか？ この操作は取り消せません。';
    if (!confirm(prompt)) return;
    button.disabled = true;
    const request = historyRequest;
    const status = $('otherHistoryStatus');
    status.textContent = '履歴を削除しています…';
    try {
      const result = id ? await serverCall('deleteVisitorLoginLog', id) : await serverCall('deleteVisitorLoginLogs');
      if (!result?.ok) throw new Error('削除完了の応答がありません。');
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY) && activeHistory?.key === 'visitorLogins' && !$('otherHistoryView').hidden && !clickLogPanel.hidden) await refreshOtherHistory();
    } catch (error) {
      if (request === historyRequest && token === adminSession.getItem(ADMIN_TOKEN_KEY)) {
        status.textContent = '削除に失敗しました：' + error.message;
      }
    } finally {
      button.disabled = false;
    }
  }


  let linkReportBadgeBusy=false;
  async function refreshLinkReportBadge(){
    if(!canUse('reports'))return;
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(!token||document.hidden||linkReportBadgeBusy)return;
    linkReportBadgeBusy=true;
    try{
      const result=await serverCall('getLinkReports',{summary:true});
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      const badge=$('linkReportBadge'),count=Number(result.unread)||0;
      badge.textContent=String(count);badge.hidden=!count;
    }catch(error){console.warn('リンク報告を確認できませんでした',error);}
    finally{linkReportBadgeBusy=false;}
  }
  setInterval(()=>{if(!document.hidden)void refreshLinkReportBadge()},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshLinkReportBadge()});
  $('deleteVisitorLoginLogs').addEventListener('click', event => removeVisitorLogins(event.currentTarget));
  $('refreshOtherHistory').addEventListener('click', () => refreshOtherHistory(true));
  otherHistories.forEach(history => {
    $(history.side).addEventListener('click', () => {
      if (!adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      activeHistory = history;
      openClickLogs(history);
      $('search').placeholder = history.title;
      $('otherHistoryTitle').textContent = history.title;
      $('otherHistoryDescription').textContent = history.description;
      $('otherHistoryColumns').replaceChildren(...history.columns.map(label => {
        const cell = document.createElement('th');
        cell.scope = 'col';
        cell.textContent = label;
        return cell;
      }));
      $('otherHistoryRows').replaceChildren();
      refreshOtherHistory();
    });
  });
  $('refreshClickLogs').addEventListener('click',refreshClickLogs);
  $('deleteClickLogs').addEventListener('click',async()=>{
    if(!adminSession.getItem(ADMIN_TOKEN_KEY)){alert('先に管理者ログインをしてください。');return;}
    if(!confirm('クリック履歴をすべて削除します。\nこの操作は取り消せません。よろしいですか？'))return;
    clickLogsRevision++;
    const button=$('deleteClickLogs');button.disabled=true;$('clickLogStatus').textContent='履歴を削除しています…';
    try{const result=await serverCall('deleteClickLogs');if(!result||!result.ok)throw new Error('削除完了の応答がありません。');clickLogsCursor=null;$('loadMoreClickLogs').hidden=true;renderClickLogs([]);clickLogsLoaded=true;$('clickLogStatus').textContent='クリック履歴をすべて削除しました。';}
    catch(error){$('clickLogStatus').textContent='削除に失敗しました：'+(error.message||'通信エラー');}
    finally{button.disabled=false;}
  });
  function leaveClickLogs(){
    if(clickLogPanel.hidden)return;
    closeVisitorProfile();
    if (activeHistory?.key === 'visitorDirectory') {
      resetVisitorDirectory();
      $('otherHistoryRows').replaceChildren();
    }
    clickLogPanel.hidden=true;document.querySelector('.workspace').hidden=false;
    $('addBtn').style.display='';$('search').disabled=false;$('search').placeholder='検索';render();
  }

  /* === ゴミ箱 + 削除直後の「元に戻す」 ===
     削除はサーバー側で Trash シートへ移動するだけなので、10秒以内ならここから復元できる。
     ゴミ箱パネルからも復元・完全削除ができる。公式リンクは対象外（従来どおり即削除）。 */
  const trashPanel=$('trashPanel');
  let trashLoaded=false,trashLoading=false;
  let undoToastTimer=0,undoTarget=null;
  function showUndoToast(link){
    const toast=$('undoToast');if(!toast)return;
    undoTarget={id:link.id,title:link.title||'（タイトルなし）'};
    $('undoToastText').textContent='「'+undoTarget.title+'」を削除しました。ゴミ箱に移動しています。';
    toast.hidden=false;
    clearTimeout(undoToastTimer);
    undoToastTimer=setTimeout(hideUndoToast,10000);
  }
  function hideUndoToast(){
    const toast=$('undoToast');if(toast)toast.hidden=true;
    undoTarget=null;clearTimeout(undoToastTimer);
  }
  async function undoDelete(){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);if(!token)return;
    if(!undoTarget||state.busy)return;
    const target=undoTarget;hideUndoToast();
    setBusy(true);setStatus('元に戻しています…');
    try{
      const response=await serverCall('restoreTrash',target.id);if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;apply(response);
      trashLoaded=false;
      setStatus('「'+target.title+'」を元に戻しました。','');
    }catch(error){
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      showUndoToast(target);
      setStatus('元に戻せませんでした：'+(error.message||'通信エラー'),'error');
    }finally{setBusy(false);}
  }
  async function deleteLinkWithUndo(link){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);if(!token)return;
    if(state.busy)return;
    setBusy(true);setStatus('削除中…');
    try{
      const response=await serverCall('deleteLink',link.id);if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;apply(response);
      trashLoaded=false;
      setStatus('削除しました。ゴミ箱から元に戻せます。','');
      showUndoToast(link);
    }catch(error){
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      setStatus('削除に失敗しました：'+(error.message||'通信エラー'),'error');
    }finally{setBusy(false);}
  }
  function renderTrash(items){
    const body=$('trashRows');body.replaceChildren();
    if(!items.length){
      const tr=document.createElement('tr');const td=document.createElement('td');
      td.colSpan=5;td.className='click-log-empty';td.textContent='ゴミ箱は空です。';
      tr.appendChild(td);body.appendChild(tr);return;
    }
    items.forEach(item=>{
      const tr=document.createElement('tr');
      const time=document.createElement('td');const date=new Date(item.deletedAt);
      time.textContent=isNaN(date.getTime())?'日時不明':date.toLocaleString('ja-JP');
      const title=document.createElement('td');title.textContent=item.title||'（タイトルなし）';
      const category=document.createElement('td');category.textContent=item.category||'未分類';
      const urlCell=document.createElement('td');urlCell.className='log-url';
      if(/^https?:\/\//i.test(String(item.url||''))){
        const a=document.createElement('a');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.url;urlCell.appendChild(a);
      }else{urlCell.textContent=item.url||'';}
      const actionCell=document.createElement('td');actionCell.className='trash-actions';
      const restore=document.createElement('button');restore.type='button';restore.className='btn';restore.textContent='復元';
      restore.addEventListener('click',async()=>{
        restore.disabled=true;
        try{
          apply(await serverCall('restoreTrash',item.id));
          trashLoaded=false;
          $('trashStatus').textContent='「'+(item.title||'（タイトルなし）')+'」を元に戻しました。';
          refreshTrash();
        }catch(error){restore.disabled=false;$('trashStatus').textContent='復元に失敗しました：'+(error.message||'通信エラー');}
      });
      const remove=document.createElement('button');remove.type='button';remove.className='btn danger';remove.textContent='完全に削除';
      remove.addEventListener('click',async()=>{
        if(!confirm('「'+(item.title||'（タイトルなし）')+'」を完全に削除しますか？\nこの操作は取り消せません。'))return;
        remove.disabled=true;
        try{
          const result=await serverCall('deleteTrashPermanently',item.id);
          renderTrash(Array.isArray(result.trash)?result.trash:[]);
          $('trashStatus').textContent='完全に削除しました。';
        }catch(error){remove.disabled=false;$('trashStatus').textContent='削除に失敗しました：'+(error.message||'通信エラー');}
      });
      actionCell.append(restore,remove);
      tr.append(time,title,category,urlCell,actionCell);body.appendChild(tr);
    });
  }
  async function refreshTrash(){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(!token||trashLoading)return;trashLoading=true;
    const button=$('refreshTrash');if(button)button.disabled=true;
    $('trashStatus').textContent='ゴミ箱を読み込んでいます…';
    try{
      const result=await serverCall('getTrash');
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      const items=Array.isArray(result.trash)?result.trash:[];
      renderTrash(items);trashLoaded=true;
      $('trashStatus').textContent=items.length+' 件の削除済みリンクがあります。';
    }catch(error){
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      const body=$('trashRows');body.replaceChildren();
      const tr=document.createElement('tr');const td=document.createElement('td');
      td.colSpan=5;td.className='click-log-empty';td.textContent='読み込みに失敗しました。時間をおいて「再読み込み」を押してください。';
      tr.appendChild(td);body.appendChild(tr);trashLoaded=false;
      $('trashStatus').textContent='読み込みに失敗しました：'+(error.message||'通信エラー');
    }finally{trashLoading=false;if(button)button.disabled=false;}
  }
  function openTrash(){
    hideMainChats();
    if(!adminSession.getItem(ADMIN_TOKEN_KEY)){alert('先に管理者ログインをしてください。');return;}
    leaveClickLogs();leaveDiagnosis();
    document.querySelector('.workspace').hidden=true;$('officialPanel').classList.remove('active');
    document.querySelector('.finder-toolbar').classList.remove('official-toolbar');
    trashPanel.hidden=false;$('addBtn').style.display='none';$('search').disabled=true;$('search').placeholder='ゴミ箱';$('viewTitle').textContent='ゴミ箱';
    document.querySelectorAll('[data-view]').forEach(button=>button.classList.remove('selected'));
    $('sideTrash').classList.add('selected');
    if(!trashLoaded)refreshTrash();
  }
  function leaveTrash(){
    if(trashPanel.hidden)return;
    trashPanel.hidden=true;$('sideTrash').classList.remove('selected');
    document.querySelector('.workspace').hidden=false;
    $('addBtn').style.display='';$('search').disabled=false;$('search').placeholder='検索';render();
  }
  $('sideTrash').addEventListener('click',openTrash);
  $('refreshTrash').addEventListener('click',refreshTrash);
  $('emptyTrash').addEventListener('click',async()=>{
    if(!confirm('ゴミ箱をすべて空にします。\nこの操作は取り消せません。よろしいですか？'))return;
    const button=$('emptyTrash');button.disabled=true;$('trashStatus').textContent='ゴミ箱を空にしています…';
    try{
      const result=await serverCall('emptyTrash');
      renderTrash([]);trashLoaded=true;
      $('trashStatus').textContent='ゴミ箱を空にしました（'+Number(result.deleted||0)+'件）。';
    }catch(error){
      $('trashStatus').textContent='ゴミ箱を空にできませんでした：'+(error.message||'通信エラー');
    }finally{button.disabled=false;}
  });
  $('undoToastRestore').addEventListener('click',undoDelete);
  $('undoToastClose').addEventListener('click',hideUndoToast);

  /* === リンク診断：重複チェック＋リンク切れチェック ===
     サーバー側で URL ごとに死活確認する。診断は読み取り専用で、リンクを変更・削除しない。
     管理画面は1回の呼び出しが 30 秒でタイムアウトするため、8件ずつに分けて繰り返し呼ぶ。 */
  const diagnosisPanel=$('diagnosisPanel');
  let diagnosisRunning=false;
  let diagnosisResults=[];
  let diagnosisDuplicates=[];
  let diagnosisTotalUrls=0;
  function diagnosisStatusLabel(status){
    return status==='ok'?'OK':status==='dead'?'切れている':status==='unknown'?'要確認':'未判定';
  }
  // Code.gs の normalizeUrlForCompare_ と同じ考え方（サーバー側が正）。
  // 保存前の重複警告だけに使う簡易版。
  function normalizeUrlForCompare(url){
    let text=String(url||'').trim();
    if(!text)return '';
    if(!/^https?:\/\//i.test(text)){
      if(/^[a-z][a-z0-9+.-]*:\/\//i.test(text))return '';
      text='https://'+text;
    }
    const match=text.match(/^https?:\/\/([^\/:?#]+)(?::(\d+))?([^?#]*)(\?[^#]*)?(#.*)?$/i);
    if(!match)return '';
    // GAS の normalizeUrl_ と同じ形式チェック（空白などを含む不正な URL を弾く）。
    if(!/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(text))return '';
    let host=match[1].toLowerCase();
    if(host.indexOf('www.')===0)host=host.slice(4);
    let port=match[2]||'';
    if(port==='80'||port==='443')port='';
    let path=match[3]||'';
    if(path.length>1&&path.slice(-1)==='/')path=path.slice(0,-1);
    if(path==='/')path='';
    const tracking=['fbclid','gclid','gbraid','wbraid','igshid','msclkid','yclid','dclid','_ga','_gl','mc_cid','mc_eid','vero_id','fb_action_ids','fb_source','twclid','li_fat_id','srsltid'];
    let query='';
    if(match[4]){
      const kept=match[4].slice(1).split('&').filter(function(part){return part!=='';}).filter(function(part){
        const name=part.split('=')[0].toLowerCase();
        return name.indexOf('utm_')!==0&&tracking.indexOf(name)===-1;
      });
      kept.sort();
      if(kept.length)query='?'+kept.join('&');
    }
    return 'https://'+host+(port?':'+port:'')+path+query;
  }
  function diagnosisRowsFromResults(results, linksById){
    const rows=[];
    results.forEach(function(result){
      (result.linkIds||[]).forEach(function(id){
        const link=linksById[id]||{id:id,title:'',category:'',createdAt:'',url:result.url};
        rows.push({id:id,title:link.title,category:link.category,url:result.url,status:result.status,code:result.code,reason:result.reason,duplicateCount:result.linkIds.length});
      });
    });
    return rows;
  }
  function updateDiagnosisSummary(){
    const total=diagnosisResults.length;
    const dead=diagnosisResults.filter(function(x){return x.status==='dead';}).length;
    const unknown=diagnosisResults.filter(function(x){return x.status==='unknown';}).length;
    const dupLinks=diagnosisResults.filter(function(x){return x.duplicateCount>1;}).length;
    const ok=total-dead-unknown;
    $('diagnosisStatus').textContent='診断完了：'+total+'件中 OK '+ok+'件／切れている '+dead+'件／要確認 '+unknown+'件／重複 '+diagnosisDuplicates.length+'組（'+dupLinks+'件のリンク）';
  }
  function renderDiagnosis(){
    const body=$('diagnosisRows');body.replaceChildren();
    if(!diagnosisResults.length){
      const tr=document.createElement('tr');const td=document.createElement('td');
      td.colSpan=5;td.className='click-log-empty';td.textContent='問題のあるリンクはありませんでした。';
      tr.appendChild(td);body.appendChild(tr);return;
    }
    const order={dead:0,unknown:1,dup:2,ok:3};
    const rows=diagnosisResults.slice().sort(function(a,b){
      const ra=a.status==='ok'&&a.duplicateCount>1?'dup':a.status;
      const rb=b.status==='ok'&&b.duplicateCount>1?'dup':b.status;
      return order[ra]-order[rb]||String(a.title||'').localeCompare(String(b.title||''),'ja');
    });
    rows.forEach(function(item){
      const tr=document.createElement('tr');
      const statusCell=document.createElement('td');statusCell.textContent=diagnosisStatusLabel(item.status);
      const title=document.createElement('td');title.textContent=item.title||'（タイトルなし）';
      const urlCell=document.createElement('td');urlCell.className='log-url';
      if(item.url.indexOf('https://')===0||item.url.indexOf('http://')===0){const a=document.createElement('a');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.url;urlCell.appendChild(a);}else{urlCell.textContent=item.url||'';}
      const issue=document.createElement('td');
      const issues=[];
      if(item.status==='dead')issues.push('リンク切れ（'+(item.reason||'開けません')+'）');
      if(item.status==='unknown')issues.push('要確認（'+(item.reason||'判定できませんでした')+'）');
      if(item.duplicateCount>1)issues.push('重複：同じURLが'+item.duplicateCount+'件');
      issue.textContent=issues.length?issues.join('／'):'問題なし';
      const actionCell=document.createElement('td');actionCell.className='trash-actions';
      const open=document.createElement('a');open.className='btn';open.href=item.url;open.target='_blank';open.rel='noopener noreferrer';open.textContent='開く';
      const remove=document.createElement('button');remove.type='button';remove.className='btn danger diagnosis-remove';remove.textContent='削除';
      remove.addEventListener('click',async()=>{
        if(!confirm('「'+(item.title||'（タイトルなし）')+'」を削除しますか？\nゴミ箱に移動します。'))return;
        await deleteLinkWithUndo({id:item.id,title:item.title});
        if(state.links.some(function(link){return link.id===item.id;}))return;
        diagnosisResults=diagnosisResults.filter(function(x){return x.id!==item.id;});
        renderDiagnosis();updateDiagnosisSummary();
      });
      actionCell.append(open,remove);
      tr.append(statusCell,title,urlCell,issue,actionCell);body.appendChild(tr);
    });
  }
  function renderDiagnosisError(message){
    const body=$('diagnosisRows');body.replaceChildren();
    const tr=document.createElement('tr');const td=document.createElement('td');
    td.colSpan=5;td.className='click-log-empty';td.textContent='診断に失敗しました。時間をおいて「診断する」を押してください。';
    tr.appendChild(td);body.appendChild(tr);
    $('diagnosisStatus').textContent='診断に失敗しました：'+message;
  }
  async function runDiagnosis(){
    if(diagnosisRunning)return;
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(!token){alert('先に管理者ログインをしてください。');return;}
    diagnosisRunning=true;
    const button=$('runDiagnosis');if(button)button.disabled=true;
    diagnosisResults=[];diagnosisDuplicates=[];diagnosisTotalUrls=0;
    const diagBody=$('diagnosisRows');diagBody.replaceChildren();
    const diagTr=document.createElement('tr');const diagTd=document.createElement('td');
    diagTd.colSpan=5;diagTd.className='click-log-empty';diagTd.textContent='診断しています…';
    diagTr.appendChild(diagTd);diagBody.appendChild(diagTr);
    const linksById={};
    state.links.forEach(function(link){linksById[link.id]=link;});
    let offset=0;let done=false;let failed=false;let failMessage='';const seenOffsets=new Set();
    $('diagnosisStatus').textContent='診断しています…';
    try{
      while(!done){
        if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
        if(seenOffsets.has(offset))throw new Error('診断の取得位置が繰り返されています。再実行してください。');
        seenOffsets.add(offset);
        const result=await serverCall('diagnoseLinks',offset);
        if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
        diagnosisDuplicates=Array.isArray(result.duplicates)?result.duplicates:[];
        diagnosisTotalUrls=Number(result.totalUrls||0);
        diagnosisResults=diagnosisResults.concat(diagnosisRowsFromResults(Array.isArray(result.results)?result.results:[],linksById));
        renderDiagnosis();
        $('diagnosisStatus').textContent='診断中… '+Math.min(Number(result.checked||0),diagnosisTotalUrls)+'/'+diagnosisTotalUrls+'件のURLを確認中';
        if(result.done||result.nextOffset==null||result.nextOffset<0){done=true;}
        else{if(!Number.isSafeInteger(result.nextOffset)||result.nextOffset<=offset)throw new Error('診断の取得位置が不正です。再実行してください。');offset=result.nextOffset;}
      }
    }catch(error){
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      failed=true;failMessage=error.message||'通信エラー';
      if(!diagnosisResults.length)renderDiagnosisError(failMessage);
    }finally{diagnosisRunning=false;if(button)button.disabled=false;}
    if(!failed)updateDiagnosisSummary();
    else if(diagnosisResults.length)$('diagnosisStatus').textContent='診断が途中で止まりました：'+failMessage+'（ここまでの結果を表示中。「診断する」で最初からやり直せます）';
  }
  function openDiagnosis(){
    hideMainChats();
    if(!adminSession.getItem(ADMIN_TOKEN_KEY)){alert('先に管理者ログインをしてください。');return;}
    leaveClickLogs();leaveTrash();
    document.querySelector('.workspace').hidden=true;$('officialPanel').classList.remove('active');
    document.querySelector('.finder-toolbar').classList.remove('official-toolbar');
    diagnosisPanel.hidden=false;$('addBtn').style.display='none';$('search').disabled=true;$('search').placeholder='リンク診断';$('viewTitle').textContent='リンク診断';
    document.querySelectorAll('[data-view]').forEach(button=>button.classList.remove('selected'));
    $('sideDiagnosis').classList.add('selected');
  }
  function leaveDiagnosis(){
    if(diagnosisPanel.hidden)return;
    diagnosisPanel.hidden=true;$('sideDiagnosis').classList.remove('selected');
    document.querySelector('.workspace').hidden=false;
    $('addBtn').style.display='';$('search').disabled=false;$('search').placeholder='検索';render();
  }
  $('sideDiagnosis').addEventListener('click',openDiagnosis);
  $('runDiagnosis').addEventListener('click',runDiagnosis);


$('closeChat').addEventListener('click', closeMainChat);
  setInterval(()=>{if(document.visibilityState==='visible'&&adminSession.getItem(ADMIN_TOKEN_KEY))refreshAdminChat();},180000);
  
  const screenshotButton = $('chatScreenshot');
  const screenshotInput = $('chatScreenshotFile');
  const screenshotStatus = $('chatScreenshotStatus');
  window.LinkBaseChatHtml.setupPublic({host:screenshotButton.parentElement,getToken:()=>adminSession.getItem(ADMIN_TOKEN_KEY)||'',send:payload=>serverCall('sendChatHtmlDocument',payload),load:async id=>{const token=adminSession.getItem(ADMIN_TOKEN_KEY);const result=await serverCall('getChatHtmlDocument',id);return token===adminSession.getItem(ADMIN_TOKEN_KEY)?result:null;},refresh:()=>refreshAdminChat()});
  let screenshotSending = false;

  function updateScreenshotButton() {
    screenshotButton.disabled = screenshotSending;
    $('chatScreenshotHint').textContent = '選んだ画像は共通チャットの全員に送信されます。';
  }

  chatForm.addEventListener('submit', updateScreenshotButton);
  screenshotButton.onclick = () => screenshotInput.click();
  screenshotInput.onchange = () => {
    const file = screenshotInput.files[0];
    screenshotInput.value = '';
    void sendChatImage(file);
  };
  chatInput.addEventListener('paste', event => {
    const file = pastedChatImage(event);
    if (!file) return;
    if (screenshotButton.disabled) {
      screenshotStatus.textContent = '画像を送信中です。';
      return;
    }
    if (window.confirm('この写真を共通チャットの全員に送信しますか？')) void sendChatImage(file);
  });
  async function sendChatImage(file) {
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!file || !token || screenshotSending) return;
    screenshotSending = true;
    updateScreenshotButton();
    screenshotStatus.textContent = '送信中…';
    try {
      const image = await encodeChatScreenshot(file);
      if (adminSession.getItem(ADMIN_TOKEN_KEY) !== token) return;
      await serverCall('sendChatScreenshot', image);
      if (adminSession.getItem(ADMIN_TOKEN_KEY) !== token) return;
      screenshotStatus.textContent = 'スクリーンショットを送信しました。';
      await refreshAdminChat();
    } catch (error) {
      if (adminSession.getItem(ADMIN_TOKEN_KEY) === token) {
        screenshotStatus.textContent = error.message || '画像を送信できませんでした。';
      }
    } finally {
      screenshotSending = false;
      updateScreenshotButton();
    }
  };

  chatForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (chatSend.disabled) return;
    const body = chatInput.value;
    const message = body.trim();
    if (!message) return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token) return;
    chatSend.disabled = true;
    const target = adminVisitorReply?.target;
    updateChatSendStatus('visitorChatSendStatus', target ? '返信を送信中…' : '送信中…');
    try {
      const fallback = request => {
        if (target) return serverCall('sendChatReply', message, 'public', '', target.id, '', request?.message_id || crypto.randomUUID());
        return serverCall('sendChatMessage', message);
      };
      await (adminChatRealtime?.send('public', message, '', fallback, target?.id) ?? fallback());
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      if (adminVisitorReply?.target === target) adminVisitorReply?.clear();
      if(chatInput.value===body)chatInput.value = '';
      updateChatSendStatus('visitorChatSendStatus', '送信しました。');
      await refreshAdminChat();
    } catch (error) {
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY)) {
        updateChatSendStatus('visitorChatSendStatus', '送信できませんでした：' + (error.message || '通信エラー'), true);
      }
    } finally {
      chatSend.disabled = false;
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY)) chatInput.focus({preventScroll: true});
    }
  });

  const staffChat = $('staffChatOverlay');
  const staffMessages = $('staffChatMessages');
  const staffStatus = $('staffChatStatus');
  const staffInput = $('staffChatInput');
  const staffReply = window.createChatReply?.(staffInput);
  let staffChatLoading = false;
  const staffRecipientSelect = $('staffChatRecipient');
  const staffRecipientCode = $('staffChatRecipientCode');
  let staffOwnMailbox = '';
  let staffActiveRoom = null;
  let staffTalkApiReady = false;
  const staffMailboxPattern = /^mbx-[0-9a-f]{64}$/;
  function updateStaffRecipientControls(members, ownMailbox) {
    staffOwnMailbox = staffMailboxPattern.test(ownMailbox) ? ownMailbox : '';
    const selected = staffRecipientSelect.value;
    const choices = [new Option('相手を選択…', '')];
    members.forEach(member => {
      if (!staffMailboxPattern.test(member.mailboxId) || member.mailboxId === staffOwnMailbox) return;
      choices.push(new Option((member.name || '管理者') + ' (' + member.mailboxId.slice(4, 10) + ')', member.mailboxId));
    });
    choices.push(new Option('宛先コードを入力…', 'manual'));
    const current = Array.from(staffRecipientSelect.options);
    if (current.length !== choices.length || current.some((option, i) => option.value !== choices[i].value || option.textContent !== choices[i].textContent)) {
      staffRecipientSelect.replaceChildren(...choices);
      if (choices.some(option => option.value === selected)) staffRecipientSelect.value = selected;
    }
    $('staffRecipientCodeWrap').hidden = staffRecipientSelect.value !== 'manual';
    $('staffMailboxCopy').disabled = !staffOwnMailbox;
    $('staffStartTalk').disabled = !staffOwnMailbox;
  }

  function renderStaffTalks(conversations) {
    const list = $('staffTalks');
    const key = JSON.stringify(conversations);
    if (list.dataset.conversations === key) return;
    list.dataset.conversations = key;
    const cards = conversations.map(peer => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'staff-talk-row';
      const name = peer.name?.trim() || '管理者';
      const icon = document.createElement('span');
      icon.className = 'staff-talk-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = Array.from(name)[0];
      const label = document.createElement('span');
      label.className = 'staff-talk-text';
      const title = document.createElement('strong');
      title.textContent = name;
      const code = document.createElement('small');
      code.textContent = peer.mailboxId.slice(4, 10);
      label.append(title, code);
      const arrow = document.createElement('span');
      arrow.className = 'staff-talk-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      button.append(icon, label, arrow);
      button.addEventListener('click', () => showStaffTalk(peer.mailboxId, peer.name));
      return button;
    });
    list.replaceChildren(...cards);
    if (!cards.length) {
      const empty = document.createElement('p');
      empty.className = 'staff-talk-empty';
      empty.textContent = '個別トークはまだありません。';
      list.append(empty);
    }
  }

  staffRecipientSelect.addEventListener('change', () => {
    $('staffRecipientCodeWrap').hidden = staffRecipientSelect.value !== 'manual';
  });
  $('staffStartTalk').addEventListener('click', () => {
    const selected = staffRecipientSelect.value;
    const peer = selected === 'manual' ? staffRecipientCode.value.trim().toLowerCase() : selected;
    if (!staffMailboxPattern.test(peer) || peer === staffOwnMailbox) {
      staffStatus.textContent = '相手を選ぶか、相手の宛先コードを入力してください。';
      return;
    }
    const known = Array.from(staffRecipientSelect.options).find(option => option.value === peer);
    showStaffTalk(peer, known?.textContent || '管理者 (' + peer.slice(4, 10) + ')');
  });
  $('staffOpenEveryone').addEventListener('click', () => showStaffTalk(''));
  $('staffBackToTalks').addEventListener('click', () => showStaffTalk(null));
  $('staffMailboxCopy').addEventListener('click', async () => {
    if (!staffOwnMailbox) {
      staffStatus.textContent = '宛先コードを取得できていません。チャットを再読み込みしてください。';
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unsupported');
      await navigator.clipboard.writeText(staffOwnMailbox);
      staffStatus.textContent = '宛先コードをコピーしました。個人宛てで連絡したい管理者に共有してください。';
    } catch (_) {
      window.prompt('この宛先コードをコピーしてください。', staffOwnMailbox);
    }
  });
  const staffBrowserKey = 'linkCoreStaffChatBrowser';
  const staffBrowserLinkKey = 'linkCoreStaffChatLinkedBrowser';
  const staffBrowserPattern = /^staff-[0-9a-f]{32}$/;
  let staffRenderKey = '';

  function readStaffBrowserId(key) {
    for (const getStorage of [() => localStorage, () => sessionStorage]) {
      try {
        const id = getStorage().getItem(key);
        if (staffBrowserPattern.test(id)) return id;
      } catch (_) {}
    }
    return '';
  }

  let originalStaffBrowserId = readStaffBrowserId(staffBrowserKey);
  if (!originalStaffBrowserId) {
    try {
      originalStaffBrowserId = 'staff-' + Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, '0')).join('');
    } catch (_) {}
  }
  if (originalStaffBrowserId) {
    try { localStorage.setItem(staffBrowserKey, originalStaffBrowserId); } catch (_) {}
    try { sessionStorage.setItem(staffBrowserKey, originalStaffBrowserId); } catch (_) {}
  }
  const linkedStaffBrowserId = readStaffBrowserId(staffBrowserLinkKey);
  const staffBrowserId = linkedStaffBrowserId || originalStaffBrowserId;
  window.setupLinkBaseSidebarPreferences('admin', () => staffBrowserId);
  let staffNickname = '';

  const staffNicknameDialog = $('staffNicknameDialog');
  function updateStaffNickname(name) {
    staffNickname = name || '';
    const badge = $('staffNicknameBadge');
    const label = staffNickname ? staffNickname + 'としてログイン中' : 'ニックネーム未設定';
    if (badge.textContent !== label) badge.textContent = label;
    if (badge.title !== label) badge.title = label;
  }
  $('staffNicknameBadge').addEventListener('click', () => {
    if (!adminSession.getItem(ADMIN_TOKEN_KEY)) return;
    $('staffNickname').value = staffNickname;
    $('staffNicknameStatus').textContent = '';
    $('saveStaffNickname').disabled = !staffBrowserId;
    staffNicknameDialog.showModal();
  });
  $('closeStaffNickname').addEventListener('click', () => staffNicknameDialog.close());

  // Each browser proves its own approval; sharing a chat code never grants access.
  const auditAccessKey = 'lb.admin.audit.device.v1';
  let accessEpoch = 0;
  const auditEntry = document.createElement('button');
  auditEntry.type = 'button';
  auditEntry.className = 'lb-settings-row';
  auditEntry.id = 'openDelegatedAudit';
  auditEntry.dataset.lbIconTone = 'blue';
  auditEntry.innerHTML = '<span class="lb-side-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3 4 6v6q0 6 8 10 8-4 8-10V6Z"/><path d="m8 12 3 3 5-6"/></svg></span><span class="lb-settings-copy"><span class="lb-side-title">最高管理者機能</span><small>操作履歴・配信の承認・各種設定</small></span>';
  function auditBrowserSecret(create) {
    if (!originalStaffBrowserId || (localStorage.getItem(staffBrowserLinkKey) || '') !== (linkedStaffBrowserId || '') ||
        localStorage.getItem(staffBrowserKey) !== originalStaffBrowserId) return '';
    let secret = localStorage.getItem(auditAccessKey);
    if (create && !secret) {
      secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('');
      localStorage.setItem(auditAccessKey,secret);
    }
    return /^[a-f0-9]{64}$/.test(secret || '') ? secret : '';
  }
  function restoreMainAccess() {
    if (linkedStaffBrowserId) return;
    try {
      if (auditBrowserSecret(false)) void checkAuditAccess('status', undefined, true);
    } catch (_) { /* Keep ordinary staff access if storage is unavailable. */ }
  }
  async function checkAuditAccess(operation, password, restoring = false) {
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    const info = $('staffAuditInfo');
    const epoch = ++accessEpoch;
    if (operation === 'request' || operation === 'selfGrant') info.textContent = '最高管理者権限を確認中…';
    $('staffLinkedAudit').hidden = true;
    if (!token) { auditEntry.remove(); return; }
    try {
      const secret = auditBrowserSecret(true);
      if (!secret) {
        auditEntry.remove();
        if (operation === 'request') info.textContent = '最高管理者機能を使うには、このブラウザでサイトの保存を許可してください。';
        return;
      }
      const started = Date.now();
      const result = await window.linkBaseBrowserAccess(GAS_URL,'adminAuditAccess',{
        operation,id:originalStaffBrowserId,secret,...(operation==='selfGrant'?{password}:{})
      },token);
      if (epoch !== accessEpoch || token !== adminSession.getItem(ADMIN_TOKEN_KEY) || secret !== auditBrowserSecret(false)) return;
      if (operation === 'open') {
        if (!result?.delegated || !result.token || !handoffAdminAuditSession(result,started)) throw Error('最高管理者機能を開けませんでした。');
        return;
      }
      if (result.allowed) {
        $('staffBrowserSettings').after(auditEntry);
        const access = result.staffAccess;
        if (!linkedStaffBrowserId && access?.version === 1 && access.features.some(key => !staffDesk.allowed(key))) {
          staffDesk.init(access);
          scheduleAdminSecondaryReads();
        }
        if (restoring) return;
        if (operation === 'selfGrant' && result.fullAccess === true) {
          // Reinitialize features that are only started during session restoration.
          location.reload();
          return;
        }
        info.textContent = '許可済みです。設定の「最高管理者機能」から開けます。';
        if (!linkedStaffBrowserId) {
          $('staffLinkedAudit').hidden = false;
          void refreshLinkedAuditBrowsers();
        }
      } else {
        auditEntry.remove();
        info.textContent = '最高管理者権限は未許可です。「最高管理者権限を確認・申請」を押してください。';
        if (result.message) info.textContent = result.message;
        else if (result.code) info.textContent = result.linked
          ? '確認番号（10分間有効）　' + result.code + '　メインブラウザの「設定」→「サブブラウザを設定」→「サブブラウザの最高管理者権限」で、この番号の申請を許可してください。許可後、この画面で再確認してください。'
          : '最高管理者への登録用の確認番号（10分間有効）　' + result.code + '　連携コードと一緒に最高管理者に伝えてください。';
      }
    } catch (e) {
      if (epoch !== accessEpoch || token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      auditEntry.remove();
      info.textContent = '最高管理者権限を確認できません。' + e.message;
      if (operation === 'open') alert(e.message);
    }
  }
  auditEntry.onclick = async () => {
    auditEntry.disabled = true;
    try { await checkAuditAccess('open'); } finally { auditEntry.disabled = false; }
  };
  let linkedAuditEpoch = 0;
  async function refreshLinkedAuditBrowsers() {
    const token=adminSession.getItem(ADMIN_TOKEN_KEY), secret=auditBrowserSecret(false);
    const epoch=++linkedAuditEpoch;
    const current=()=>epoch===linkedAuditEpoch&&token===adminSession.getItem(ADMIN_TOKEN_KEY)&&secret===auditBrowserSecret(false)&&!$('staffLinkedAudit').hidden;
    if(!token||!secret||linkedStaffBrowserId||$('staffLinkedAudit').hidden)return;
    const list=$('staffLinkedAuditList'),status=$('staffLinkedAuditStatus');
    list.replaceChildren();status.textContent='読み込み中…';
    try {
      const result=await window.linkBaseBrowserAccess(GAS_URL,'adminAuditAccess',{operation:'linkedList',id:originalStaffBrowserId,secret},token);
      if(!current())return;
      status.textContent=result.pending.length||result.approved.length?'':'申請・許可済みのサブブラウザはありません。';
      for(const [items,pending] of [[result.pending,true],[result.approved,false]])for(const item of items) {
        const row=document.createElement('p'),label=document.createElement('span'),button=document.createElement('button');
        label.textContent=(pending?'申請中 · 確認番号 '+item.code:'許可済み')+' · '+item.id+' ';
        button.type='button';button.className='btn';button.textContent=pending?'許可':'解除';
        button.onclick=async()=>{
          if(!current()||!confirm(pending?'確認番号 '+item.code+' はサブブラウザの表示と一致していますか？一致する場合だけ最高管理者機能を許可してください。':'このサブブラウザの最高管理者権限を解除しますか？'))return;
          button.disabled=true;
          try {
            await window.linkBaseBrowserAccess(GAS_URL,'adminAuditAccess',{
              operation:pending?'linkedGrant':'linkedRevoke',id:originalStaffBrowserId,secret,target:item.id,serial:item.serial
            },token);
            if(current())await refreshLinkedAuditBrowsers();
          } catch(e) {if(current()){status.textContent=e.message;button.disabled=false;}}
        };
        row.append(label,button);list.append(row);
      }
    } catch(e) {if(current())status.textContent=e.message;}
  }
  $('staffAuditRefresh').addEventListener('click',()=>void checkAuditAccess('request'));
  $('staffAuditPasswordForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const field=$('staffAuditPassword'),button=$('staffAuditPasswordSubmit');
    if(button.disabled||!field.value)return;
    const password=field.value;field.value='';button.disabled=true;
    try {await checkAuditAccess('selfGrant',password);}
    finally {button.disabled=false;}
  });
  $('staffLinkedAuditRefresh').addEventListener('click',()=>void refreshLinkedAuditBrowsers());
  $('sidebarSettingsFolder').addEventListener('click',()=>void checkAuditAccess('status'));
  addEventListener('storage',event=>{
    if (!event.key || [staffBrowserLinkKey,staffBrowserKey,auditAccessKey].includes(event.key)) {
      accessEpoch++;
      auditEntry.remove();
      $('staffLinkedAudit').hidden = true;
      $('staffLinkedAuditList').replaceChildren();
    }
  });

  const staffBrowserDialog = $('staffBrowserDialog');
  $('staffBrowserSettings').addEventListener('click', () => {
    if (!adminSession.getItem(ADMIN_TOKEN_KEY)) return;
    $('staffBrowserCode').value = staffBrowserId;
    $('staffBrowserLink').value = '';
    $('staffBrowserStatus').textContent = linkedStaffBrowserId ? 'サブブラウザとして連携中です。' : '';
    $('staffBrowserUnlink').disabled = !linkedStaffBrowserId;
    $('staffBrowserInstructions').open = false;
    staffBrowserDialog.showModal();
    void checkAuditAccess('request');
  });
  $('staffBrowserCode').addEventListener('focus', event => event.currentTarget.select());
  $('staffBrowserClose').addEventListener('click', () => staffBrowserDialog.close());

  $('staffNicknameForm').addEventListener('submit', async event => {
    event.preventDefault();
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token || !staffBrowserId) return;
    const button = $('saveStaffNickname');
    const status = $('staffNicknameStatus');
    button.disabled = true;
    try {
      const result = await serverCall('setStaffNickname', staffBrowserId, $('staffNickname').value.trim());
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      updateStaffNickname(result.nickname);
      status.textContent = '保存しました。';
      await refreshStaffChat();
    } catch (error) {
      status.textContent = '保存に失敗しました。' + error.message;
    } finally {
      button.disabled = false;
    }
  });

  async function saveStaffBrowserLink(code) {
    if (!adminSession.getItem(ADMIN_TOKEN_KEY)) return;
    try {
      const secret=auditBrowserSecret(false);
      if(linkedStaffBrowserId&&secret)await window.linkBaseBrowserAccess(GAS_URL,'adminAuditAccess',{
        operation:'unlink',id:originalStaffBrowserId,secret
      },adminSession.getItem(ADMIN_TOKEN_KEY));
      await serverCall('logoutCurrentSession',adminSession.getItem(ADMIN_TOKEN_KEY));
      if (code) localStorage.setItem(staffBrowserLinkKey, code);
      else localStorage.removeItem(staffBrowserLinkKey);
      sessionStorage.removeItem(staffBrowserLinkKey);
      accessEpoch++;
      auditEntry.remove();
      // The next login must bind the new linked identity on the server.
      adminSession.removeItem(ADMIN_TOKEN_KEY);
      adminSession.removeItem(ADMIN_EXPIRY_KEY);
      adminSession.removeItem(AUTH_KEY);
      sessionStorage.removeItem('linkCoreAuditToken');
      sessionStorage.removeItem('linkCoreAuditExpiresAt');
      location.reload();
    } catch (error) {
      $('staffBrowserStatus').textContent = '連携を変更できませんでした。' + error.message;
    }
  }

  $('staffBrowserForm').addEventListener('submit', event => {
    event.preventDefault();
    const code = $('staffBrowserLink').value.trim();
    if (!staffBrowserPattern.test(code)) return;
    if (code === originalStaffBrowserId) {
      $('staffBrowserStatus').textContent = 'このブラウザ自身のコードです。';
      return;
    }
    saveStaffBrowserLink(code);
  });
  $('staffBrowserUnlink').addEventListener('click', () => saveStaffBrowserLink(''));

  let staffNoticeRoom = null;
  let staffNoticeName = '';
  function updateStaffUnread(count, open) {
    const badge = $('staffUnreadCount');
    badge.textContent = String(count);
    badge.hidden = !count;
    $('staffChatNoticeText').textContent = '未読メッセージ ' + count + ' 件';
    $('staffChatNotice').hidden = !count || open;
  }


  const STAFF_RECENT_BATCH = 50;
  const STAFF_HISTORY_BATCH = 200;
  let staffRefreshRequestedWhileLoading = false;
  let staffMessageCache = [];
  let staffVisibleLimit = STAFF_RECENT_BATCH;
  let staffNextCursor = null;
  let staffBubbleCache = new Map();
  let staffOpenGeneration = 0;
  const staffOutgoing = new Map();

  function mergeStaffMessagePages(older, newer) {
    const combined = new Map();
    [...older, ...newer].forEach(message => {
      if (message && typeof message.id === 'string') combined.set(message.id, message);
    });
    return Array.from(combined.values());
  }

  let openStaffMessageActions = null;
  let deferredChatMenuRender;

  function holdChatRenderWhileMenuOpen(messages, render) {
    if (!messages.contains(openStaffMessageActions?.trigger)) return false;
    deferredChatMenuRender = render;
    return true;
  }

  function updateChatSendStatus(id, message, error = false) {
    const status = $(id);
    status.dataset.error = String(error);
    status.textContent = message;
  }

  function closeStaffMessageActions(restoreFocus = false) {
    if (!openStaffMessageActions) return;
    const {trigger, actions} = openStaffMessageActions;
    openStaffMessageActions = null;
    trigger.setAttribute('aria-expanded', 'false');
    actions.remove();
    const resumeRender = deferredChatMenuRender;
    deferredChatMenuRender = undefined;
    if (resumeRender) queueMicrotask(resumeRender);
    if (restoreFocus && trigger.isConnected) trigger.focus({preventScroll: true});
  }

  function addChatReplyAction(actions, reply, item) {
    if (!reply) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.textContent = '返信';
    button.addEventListener('click', () => {
      closeStaffMessageActions();
      reply.select(item);
    });
    actions.prepend(button);
  }

  function attachChatMessageActions(line, actions) {
    actions.className = 'staff-message-actions';
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', 'メッセージの操作');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'staff-message-more';
    trigger.textContent = '…';
    trigger.setAttribute('aria-label', 'メッセージの操作');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', event => toggleStaffMessageActions(trigger, actions, event.detail === 0));
    line.append(trigger);
  }

  function toggleStaffMessageActions(trigger, actions, keyboard) {
    const wasOpen = openStaffMessageActions?.trigger === trigger;
    closeStaffMessageActions();
    if (wasOpen) return;
    openStaffMessageActions = {trigger, actions};
    trigger.setAttribute('aria-expanded', 'true');
    document.body.append(actions);
    const anchor = trigger.getBoundingClientRect();
    const {width, height} = actions.getBoundingClientRect();
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
    const top = anchor.bottom + height + 12 <= window.innerHeight ? anchor.bottom + 4
      : Math.max(8, anchor.top - height - 4);
    actions.style.left = left + 'px';
    actions.style.top = top + 'px';
    if (keyboard) actions.querySelector('button:not(:disabled)')?.focus({preventScroll: true});
  }

  document.addEventListener('click', event => {
    if (openStaffMessageActions && !openStaffMessageActions.trigger.contains(event.target) &&
        !openStaffMessageActions.actions.contains(event.target)) closeStaffMessageActions();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && openStaffMessageActions) {
      event.preventDefault();
      event.stopPropagation();
      closeStaffMessageActions(true);
    }
  }, true);
  for (const messages of [chatMessages, staffMessages]) {
    messages.closest('.chat-table-wrap').addEventListener('scroll', () => {
      if (messages.contains(openStaffMessageActions?.trigger)) closeStaffMessageActions();
    });
  }
  window.addEventListener('resize', () => closeStaffMessageActions());

  function showStaffMessageNotice(text) {
    closeStaffMessageActions();
    const notice = document.createElement('p');
    notice.className = 'staff-message-notice';
    notice.textContent = text;
    staffMessages.replaceChildren(notice);
  }


  function staffReadReceipt(item, room) {
    const raw = item.readCount ?? item.read_count;
    const count = raw !== null && raw !== undefined && Number.isFinite(Number(raw))
      ? Math.max(0, Math.floor(Number(raw))) : null;
    if (room && item.own) {
      // Older read RPCs return a reader count but omit peerRead. A private room has one peer.
      const read = typeof item.peerRead === 'boolean' ? item.peerRead
        : count === null ? null : count > 0;
      return {read, text:read === null ? '送信済み' : read ? '✓ 既読' : '未読',
        title:read === null ? '相手の既読情報を確認中です' : read ? '相手がこのメッセージを読みました' : '相手はまだ読んでいません'};
    }
    if (room) return null;
    return {read:count === null ? null : count > 0,
      text:count === null ? '既読情報を確認中' : '既読 ' + count + '人',
      title:'このメッセージを読んだ管理者の人数'};
  }

  function reconcileStaffMessageNodes(container, cards) {
    const scroll = container.closest('.chat-table-wrap');
    const oldTop = scroll?.scrollTop || 0;
    const nearBottom = !scroll || scroll.scrollHeight - oldTop - scroll.clientHeight < 100;
    let anchor = null, offset = 0;
    const keep = new Set(cards);
    if (scroll && !nearBottom) {
      const top = scroll.getBoundingClientRect().top;
      const old = container.children;
      let lo = 0, hi = old.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (old[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
        else hi = mid;
      }
      if (old[lo] && keep.has(old[lo])) {
        anchor = old[lo]; offset = anchor.getBoundingClientRect().top - top;
      }
    }
    for (const node of Array.from(container.children)) if (!keep.has(node)) node.remove();
    let cursor = container.firstChild;
    for (const node of cards) {
      if (node === cursor) cursor = cursor.nextSibling;
      else container.insertBefore(node, cursor);
    }
    if (!scroll) return;
    if (nearBottom) scroll.scrollTop = scroll.scrollHeight;
    else if (anchor) scroll.scrollTop += anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top - offset;
    else scroll.scrollTop = oldTop;
  }

  // A local outgoing message is visible immediately, but it is not a
  // server record. Reconcile by the same UUID used by the existing send RPC.
  function staffMessagesWithOutgoing(messages, token, room) {
    const ids = new Set(messages.map(item => item.id));
    const local = [];
    for (const [id, entry] of staffOutgoing) {
      if (entry.token !== token || entry.room !== room) continue;
      if (ids.has(id)) staffOutgoing.delete(id);
      else local.push(entry.item);
    }
    return local.length ? messages.concat(local) : messages;
  }

  function beginStaffOutgoing(id, token, room, body, target) {
    const item = {
      id, message:body, own:true, author:staffNickname || '管理者',
      createdAt:new Date().toISOString(), unread:false, _localState:'local',
      ...(target ? {reply:{author:target.author || 'メッセージ',message:(target.message || target.attachment?.name || 'メッセージ').slice(0,120)}} : {})
    };
    staffOutgoing.set(id, {token, room, item, target, accepted:false});
    if (room === staffActiveRoom && staffChat.classList.contains('open')) {
      closeStaffMessageActions();
      renderStaffMessages(staffMessageCache, token);
      const scroll = staffMessages.closest('.chat-table-wrap');
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    }
  }

  function settleStaffOutgoing(id, token, failed) {
    const entry = staffOutgoing.get(id);
    // An authoritative realtime echo may have arrived before the RPC returns.
    if (!entry || entry.token !== token || entry.accepted) return false;
    if (!failed) {entry.accepted = true;return true;}
    entry.item = {...entry.item, _localState:'failed'};
    if (entry.room === staffActiveRoom && staffChat.classList.contains('open')) {
      renderStaffMessages(staffMessageCache, token);
    }
    return true;
  }

  function restoreStaffOutgoing(id, token) {
    const entry = staffOutgoing.get(id);
    if (!entry || entry.token !== token || entry.room !== staffActiveRoom ||
        token !== adminSession.getItem(ADMIN_TOKEN_KEY) || entry.item._localState !== 'failed') return;
    if (staffInput.value || staffAttachmentInput.files.length || staffReply?.target) {
      updateChatSendStatus('staffChatSendStatus','入力中の内容を保存してから、もう一度押してください。',true);
      return;
    }
    staffInput.value = entry.item.message;
    if (entry.target) staffReply?.select(entry.target);
    staffOutgoing.delete(id);
    closeStaffMessageActions();
    renderStaffMessages(staffMessageCache, token);
    updateChatSendStatus('staffChatSendStatus','送信履歴を確認してから再送してください。',true);
    staffInput.focus({preventScroll:true});
  }

  function renderStaffMessages(messages, token) {
      messages = staffMessagesWithOutgoing(messages, token, staffActiveRoom);
      const key = JSON.stringify(messages);
      if (key !== staffRenderKey) {
        const generation = staffOpenGeneration;
        if (holdChatRenderWhileMenuOpen(staffMessages, () => {
          if (generation === staffOpenGeneration && token === adminSession.getItem(ADMIN_TOKEN_KEY) &&
              staffChat.classList.contains('open')) renderStaffMessages(staffMessageCache, token);
        })) return;
        closeStaffMessageActions();
        staffImagePreviews.keep(messages.filter(item => item.attachment).map(item => item.id));
        const nextCache = new Map();
        const cards = buildChatBubbles(messages, (item, card, bubble, line) => {
          if (item._localState) {
            // No sending indicator. Local messages must not expose server-only
            // operations such as delete, read receipts or replies to an unsaved ID.
            if (staffReply) window.bindChatReply(bubble, item, staffReply, false, card);
            if (item._localState === 'failed') {
              const meta = card.querySelector('.staff-message-meta');
              const status = document.createElement('span');
              status.className = 'staff-outgoing-error';
              status.setAttribute('role','status');
              status.textContent = '送信を確認できませんでした';
              const restore = document.createElement('button');
              restore.type = 'button';
              restore.className = 'staff-outgoing-restore btn';
              restore.textContent = '入力欄に戻す';
              restore.addEventListener('click',()=>restoreStaffOutgoing(item.id,token));
              meta?.append(status,restore);
            }
            return;
          }
          const receiptState = staffReadReceipt(item, staffActiveRoom);
          if (receiptState) {
            const meta = card.querySelector('.staff-message-meta');
            if (meta) {
              const receipt = document.createElement('span');
              receipt.className = 'staff-peer-read-receipt';
              receipt.dataset.read = String(receiptState.read);
              receipt.textContent = receiptState.text;
              receipt.setAttribute('aria-label', receiptState.text);
              receipt.title = receiptState.title;
              meta.append(receipt);
            }
          }
          if (staffReply) window.bindChatReply(bubble, item, staffReply, true, card);
          if (item.attachment) {
            const fileCard = document.createElement('div');
            fileCard.className = 'staff-file-card';
            const detail = document.createElement('div');
            detail.className = 'staff-file-detail';
            const name = document.createElement('span');
            name.className = 'staff-file-name';
            name.textContent = '📎 ' + item.attachment.name;
            const size = document.createElement('span');
            size.className = 'staff-file-size';
            size.textContent = (item.attachment.size / 1024).toFixed(0) + ' KB';
            detail.append(name, size);
            async function fetchAttachment() {
              const currentToken = adminSession.getItem(ADMIN_TOKEN_KEY);
              if (!currentToken || currentToken !== token) return null;
              const result = await serverCall('getStaffChatAttachment', item.id, ...(staffOwnMailbox ? [staffBrowserId] : []));
              if (currentToken !== adminSession.getItem(ADMIN_TOKEN_KEY)) return null;
              if (!result || (!result.base64 && !result.chunked)) throw new Error('ファイルを取得できませんでした。');
              return result;
            }
            const imageMimes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
            const preview = imageMimes.includes(item.attachment.mime)
              ? staffImagePreviews.create(item.id, item.attachment.name || '添付画像', async isPreviewCurrent => {
                const result = await fetchAttachment();
                if (!result) return null;
                const browserArgs = staffOwnMailbox ? [staffBrowserId] : [];
                return window.readChatImageAttachment(result,
                  offset => serverCall('getStaffChatAttachmentChunk', item.id, offset, ...browserArgs),
                  () => isPreviewCurrent() && generation === staffOpenGeneration &&
                    token === adminSession.getItem(ADMIN_TOKEN_KEY),
                  STAFF_MAX_FILE_BYTES);
              }) : null;
            const download = document.createElement('button');
            download.type = 'button';
            download.className = 'btn';
            download.textContent = 'ダウンロード';
            download.addEventListener('click', async () => {
              if (download.disabled || !adminSession.getItem(ADMIN_TOKEN_KEY)) return;
              download.disabled = true;
              const before = download.textContent;
              const currentToken=adminSession.getItem(ADMIN_TOKEN_KEY);
              download.textContent = '取得中…';
              try {
                const result = await fetchAttachment();
                if (!result||currentToken!==adminSession.getItem(ADMIN_TOKEN_KEY)) return;
                if(result.chunked&&(!Number.isSafeInteger(result.size)||result.size<1||result.size>STAFF_MAX_FILE_BYTES))throw new Error('添付ファイルの容量が不正です。');
                const chunks = [];
                if (result.chunked) {
                  let offset = 0;
                  while (offset < result.size) {
                    if (currentToken !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
                    const part = await serverCall('getStaffChatAttachmentChunk', item.id, offset,
                      ...(staffOwnMailbox ? [staffBrowserId] : []));
                    if(currentToken!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
                    if (!part?.ok || part.offset !== offset || !part.base64 ||
                        !Number.isSafeInteger(part.nextOffset) || part.nextOffset <= offset ||
                        part.nextOffset > result.size) throw new Error('動画の取得が途中で止まりました。');
                    const binary = atob(part.base64);
                    const bytes = new Uint8Array(binary.length);
                    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                    if (bytes.length !== part.nextOffset - offset) throw new Error('動画の分割サイズが一致しません。');
                    chunks.push(bytes);
                    offset = part.nextOffset;
                    download.textContent = '取得中 ' + Math.floor(offset / result.size * 100) + '%';
                  }
                } else {
                  const binary = atob(result.base64);
                  const bytes = new Uint8Array(binary.length);
                  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                  chunks.push(bytes);
                }
                const blob = new Blob(chunks, {type: window.LinkBaseChatHtml.isHtml(result)?'application/octet-stream':result.mime || 'application/octet-stream'});
                const href = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = href;
                anchor.download = result.name || 'attachment';
                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();
                setTimeout(() => URL.revokeObjectURL(href), 30000);
              } catch (error) {
                if(currentToken===adminSession.getItem(ADMIN_TOKEN_KEY))staffStatus.textContent = '添付ファイルの取得に失敗しました：' + (error.message || '通信エラー');
              } finally {
                download.disabled = false;
                download.textContent = before;
              }
            });
            fileCard.append(detail);
            if(window.LinkBaseChatHtml.isHtml(item.attachment))fileCard.append(window.LinkBaseChatHtml.createButton(item.attachment.name,async()=>{const result=await fetchAttachment();if(!result)return null;if(result.chunked)throw new Error('2 MiBを超えるHTMLはダウンロードしてください。');return window.LinkBaseChatHtml.fromBase64(result);}));
            if (preview) fileCard.append(preview.button);
            fileCard.append(download);
            bubble.append(fileCard);
            if (preview) bubble.append(preview.image);
          }
          const action = document.createElement('div');
          if (item.own && staffBrowserId) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'btn danger';
            remove.textContent = '削除';
            remove.addEventListener('click', async () => {
              if (remove.disabled || token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
              closeStaffMessageActions(true);
              if (!confirm('この投稿を削除しますか？')) return;
              remove.disabled = true;
              try {
                const result = await serverCall('deleteStaffChatMessage', item.id, staffBrowserId);
                if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
                if (!result?.ok) throw new Error('削除完了を確認できませんでした。');
                card.remove();
                staffMessageCache = staffMessageCache.filter(message => message.id !== item.id);
                staffRenderKey = '';
                await refreshStaffChat();
              } catch (error) {
                if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
                staffStatus.textContent = '削除に失敗しました。' + error.message;
                remove.disabled = false;
              }
            });
            action.append(remove);
          }
          if (!item.own && staffBrowserId && typeof item.unread === 'boolean') {
            const readButton = document.createElement('button');
            readButton.type = 'button';
            readButton.className = 'btn';
            readButton.textContent = item.unread ? '既読にする' : '既読済み';
            readButton.disabled = !item.unread;
            readButton.addEventListener('click', async () => {
              if (readButton.disabled || token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
              closeStaffMessageActions(true);
              readButton.disabled = true;
              try {
                const result = await serverCall('markStaffChatRead', [item.id], staffBrowserId, token);
                if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
                if (!result?.ok) throw new Error('既読登録を確認できませんでした。');
                readButton.textContent = '既読済み';
                await refreshStaffChat();
              } catch (error) {
                if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
                staffStatus.textContent = '既読にできませんでした。' + error.message;
                readButton.disabled = false;
              }
            });
            action.append(readButton);
          }
          addChatReplyAction(action, staffReply, item);
          if (action.childElementCount) attachChatMessageActions(line, action);
        }, {groupIncoming: Boolean(staffActiveRoom), showRead: false, cache: staffBubbleCache, nextCache});
        if (cards.length) reconcileStaffMessageNodes(staffMessages, cards);
        else showStaffMessageNotice('まだメッセージはありません。');
        staffBubbleCache = nextCache;
        staffRenderKey = key;
      }
      const label = messages.length ? '' : 'まだメッセージはありません。';
      if (staffStatus.textContent !== label) staffStatus.textContent = label;
  }

  const staffRealtimeNames = new Map();

  function updateStaffChatHeader(result) {
    if (Array.isArray(result.members)) {
      staffRealtimeNames.clear();
      result.members.forEach(member => staffRealtimeNames.set(member.mailboxId, member.name));
    }
    if (typeof result.nickname === 'string') updateStaffNickname(result.nickname);
    if (Array.isArray(result.members)) updateStaffRecipientControls(result.members, result.mailboxId);
    const count = result.onlineCount;
    const online = $('staffOnlineCount');
    if (count !== undefined) {
      const label = count === 1 ? '自分だけがオンラインです'
        : Number.isInteger(count) ? count + '人の管理者がオンラインです'
        : 'オンライン人数を取得できません';
      if (online.textContent !== label) online.textContent = label;
    }
  }

  async function markDisplayedStaffUnread(messages, token) {
    if (document.hidden || !staffChat.classList.contains('open') || !staffBrowserId ||
        token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return false;
    const pending = messages.filter(message => !message.own && message.unread && typeof message.id === 'string');
    if (!pending.length) return false;
    try {
      const result = await serverCall('markStaffChatRead', pending.map(message => message.id), staffBrowserId, token);
      if (!result?.ok) throw new Error('既読登録を確認できませんでした。');
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return false;
      // 読み取り済みの既存IDはGAS側に保持したまま追加。画面内の表示も更新。
      pending.forEach(message => {
        message.unread = false;
        message.readCount = Number(message.readCount || 0) + 1;
      });
      return true;
    } catch (error) {
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY) && staffChat.classList.contains('open')) {
        staffStatus.textContent = '自動既読の更新に失敗しました。手動の「既読にする」で再試行できます：' +
          (error?.message || '通信エラー');
      }
      return false;
    }
  }

  const staffDirectPilot = new URLSearchParams(location.search).get('staffDirect') === '1';

  const staffAuthUrl = 'https://bskmgytpfhmjhrclcohf.supabase.co';
  const staffAuthKey = 'sb_publishable_uSQ9b6y_QL9GQ9gCa8CTMQ_AGs4jRG8';
  let staffAuthClient;
  function getStaffAuthClient() {
    return staffAuthClient ||= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.91.0/+esm')
      .then(({createClient}) => createClient(staffAuthUrl, staffAuthKey, {
        auth: {persistSession:false, detectSessionInUrl:false}
      }));
  }

  async function getStaffAuthSession() {
    const {data} = await (await getStaffAuthClient()).auth.getSession();
    const session = data.session;
    if (!session) throw new Error('管理者画面を再読み込みしてログインしてください。');
    return {direct:true, url:staffAuthUrl, key:staffAuthKey, token:session.access_token,
      expiresAt:session.expires_at * 1000};
  }

  const staffAuthRealtime = staffAuthPilot ? window.createChatRealtime?.(getStaffAuthSession, () => {}) : null;

  async function readStaffRoom(token, options) {
    // Summaries and member metadata still use GAS, with Supabase as the only database.
    if (!Object.prototype.hasOwnProperty.call(options, 'room')) {
      return serverCall('getStaffChatMessages', token, staffBrowserId, options);
    }
    const connection = staffAuthPilot ? staffAuthRealtime : adminChatRealtime;
    if (!connection || !staffOwnMailbox) throw new Error('Supabaseの管理者チャット接続を準備できませんでした。トーク一覧を再読み込みしてください。');
    const result = await connection.read({
      chat_type:'staff', room:options.room, page_size:options.limit, before_cursor:options.beforeRow ?? null
    });
    for (const item of result.messages || []) {
      if (item.senderMailbox) item.author = staffRealtimeNames.get(item.senderMailbox) || item.author || '管理者';
      if (item.reply?.senderMailbox) item.reply.author = staffRealtimeNames.get(item.reply.senderMailbox) || item.reply.author;
    }
    return result;
  }

  function updateStaffOlderButton() {
    const button = $('staffLoadOlder');
    const visible = staffActiveRoom !== null && Number.isInteger(staffNextCursor);
    if (button.hidden === visible) button.hidden = !visible;
    if (button.disabled !== staffChatLoading) button.disabled = staffChatLoading;
    const label = staffChatLoading ? '読み込み中…' : '過去のメッセージをさらに50件読み込む';
    if (button.textContent !== label) button.textContent = label;
  }
  $('staffLoadOlder').addEventListener('click', () => {
    if (staffChatLoading || staffActiveRoom === null || !staffChat.classList.contains('open') ||
        !adminSession.getItem(ADMIN_TOKEN_KEY) || !Number.isInteger(staffNextCursor)) return;
    staffVisibleLimit += STAFF_RECENT_BATCH;
    void refreshStaffChat();
  });

  async function refreshStaffChat() {
    if(!canUse('staff'))return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token || document.hidden) return;
    const startedOpen = staffChat.classList.contains('open');
    const room = staffActiveRoom;
    const openGeneration = staffOpenGeneration;
    if (staffChatLoading) {
      if (startedOpen) {
        staffRefreshRequestedWhileLoading = true;
      }
      return;
    }
    staffChatLoading = true;
    const visibleLimit = staffVisibleLimit;
    updateStaffOlderButton();
    try {
      // 閉じている間は本文を一切転送せず、未読件数だけ取得する。
      const result = await readStaffRoom(token,
        !startedOpen ? {mode: 'summary'} : room === null ? {mode: 'conversations'} :
          {room, limit: Math.min(visibleLimit, STAFF_HISTORY_BATCH)});
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      updateStaffChatHeader(result);
      const open = staffChat.classList.contains('open');
      if (!startedOpen) {
        const count = Number.isInteger(result.unreadCount)
          ? result.unreadCount
          : (Array.isArray(result.messages) ? result.messages.filter(message => message.unread).length : 0);
        staffNoticeRoom = count && (result.latestUnreadRoom === '' || staffMailboxPattern.test(result.latestUnreadRoom))
          ? result.latestUnreadRoom : null;
        staffNoticeName = result.members?.find(member => member.mailboxId === staffNoticeRoom)?.name || '';
        updateStaffUnread(count, open);
        // 閉じた状態のリクエスト中に開かれた場合は、最新20件を改めて取得する。
        if (open) staffRefreshRequestedWhileLoading = true;
        return;
      }
      if (!open || openGeneration !== staffOpenGeneration) return;
      if (room === null) {
        const supported = Array.isArray(result.conversations);
        if (supported) renderStaffTalks(result.conversations);
        else $('staffTalks').textContent = '個別トークを表示するにはGASの再デプロイが必要です。';
        updateStaffUnread(result.unreadCount || 0, true);
        staffStatus.textContent = '';
        return;
      }
      // 旧GASの共通レスポンスをトーク内に表示しない。
      if (result.room !== room) {
        showStaffMessageNotice('トークを表示するにはGASの再デプロイが必要です。');
        return;
      }
      staffTalkApiReady = true;
      if (!Array.isArray(result.messages)) throw new Error('履歴の形式が不正です。');
      // Refresh only the requested visible window, never the entire history.
      let messages = result.messages.slice(), cursor = result.nextCursor;
      const pages = [result.messages], seenCursors = new Set();
      const current = () => token === adminSession.getItem(ADMIN_TOKEN_KEY) &&
        openGeneration === staffOpenGeneration && !document.hidden && staffChat.classList.contains('open');
      while (messages.length < visibleLimit && Number.isInteger(cursor)) {
        if (seenCursors.has(cursor)) throw new Error('古い履歴の取得位置が重複しました。');
        seenCursors.add(cursor);
        const previous = await readStaffRoom(token, {room, beforeRow:cursor,
          limit:Math.min(STAFF_HISTORY_BATCH,visibleLimit-messages.length)});
        if (!current()) return;
        if (previous?.room !== room || !Array.isArray(previous.messages)) throw new Error('古い履歴の形式が不正です。');
        pages.push(previous.messages);
        messages = mergeStaffMessagePages(previous.messages, messages);
        cursor = previous.nextCursor;
      }
      if (!current()) return;
      staffNextCursor = Number.isInteger(cursor) ? cursor : null;
      staffMessageCache = messages;
      renderStaffMessages(staffMessageCache, token);
      let changed = false;
      for (const page of pages) {
        if (!current()) return;
        changed = await markDisplayedStaffUnread(page, token) || changed;
      }
      if (changed && current()) renderStaffMessages(staffMessageCache, token);
    } catch (error) {
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY) && openGeneration === staffOpenGeneration) {
        $('staffOnlineCount').textContent = 'オンライン人数を取得できません';
        staffStatus.textContent = '読み込みに失敗しました。' + (error?.message || '通信エラー');
      }
    } finally {
      staffChatLoading = false;
      const requested = staffRefreshRequestedWhileLoading;
      staffRefreshRequestedWhileLoading = false;
      updateStaffOlderButton();
      if (requested && !document.hidden && staffChat.classList.contains('open')) {
        void refreshStaffChat();
      }
    }
  }

  let staffPresencePending = false;
  let staffPresenceRefreshQueued = false;

  function showStaffPeerPresence(online) {
    const status = $('staffPeerPresence');
    status.hidden = !staffActiveRoom;
    status.dataset.online = String(online === true);
    const label = online === true ? '相手はオンライン' : online === false ? '相手はオフライン' : 'オンライン状態を確認中…';
    if (status.textContent !== label) status.textContent = label;
  }

  async function refreshStaffPresence() {
    if(!canUse('staff'))return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token || document.hidden) return;
    if (staffPresencePending) {
      staffPresenceRefreshQueued = true;
      return;
    }
    const peer = staffChat.classList.contains('open') ? staffActiveRoom || '' : '';
    staffPresencePending = true;
    try {
      const result = await serverCall('getStaffChatPresence', token, staffBrowserId, peer);
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      if (peer && peer === staffActiveRoom && staffChat.classList.contains('open') && result) {
        showStaffPeerPresence(result.peerOnline);
      }
    } catch (_) {
      if (peer && peer === staffActiveRoom && staffChat.classList.contains('open') &&
          token === adminSession.getItem(ADMIN_TOKEN_KEY)) {
        const status = $('staffPeerPresence');
        status.dataset.online = 'false';
        status.textContent = 'オンライン状態を取得できません';
      }
    } finally {
      staffPresencePending = false;
      if (staffPresenceRefreshQueued) {
        staffPresenceRefreshQueued = false;
        void refreshStaffPresence();
      }
    }
  }

  function showStaffTalk(room, name = '', reset = false) {
    closeStaffMessageActions();
    if (!reset && $('staffChatSend').disabled) return;
    if (!reset && staffActiveRoom !== null && (staffInput.value.trim() || staffAttachmentInput.files.length) &&
        !window.confirm('入力中のメッセージと添付を破棄しますか？')) return;
    staffInput.value = '';
    staffAttachmentInput.value = '';
    staffPendingAttachmentRequestId = '';
    refreshStaffFileSelection();
    staffReply?.clear();
    updateChatSendStatus('staffChatSendStatus', '');
    if (room !== staffActiveRoom || reset) staffImagePreviews.clear();
    staffActiveRoom = room;
    document.dispatchEvent(new Event('lb:navigation-change'));
    showStaffPeerPresence(null);
    if (room) void refreshStaffPresence();
    staffTalkApiReady = false;
    staffOpenGeneration++;
    staffVisibleLimit = STAFF_RECENT_BATCH;
    staffNextCursor = null;
    staffMessageCache = [];
    staffBubbleCache.clear();
    staffRenderKey = '';
    updateStaffOlderButton();
    $('staffTalkTitle').textContent = room === null ? 'トーク一覧' : room ? (name || '管理者') + 'とのトーク' : '全体トーク';
    $('staffTalkList').hidden = room !== null;
    $('staffTalkRoom').hidden = room === null;
    $('staffBackToTalks').hidden = room === null;
    staffStatus.textContent = '';
    if (room === null && reset) {
      $('staffTalks').replaceChildren();
      delete $('staffTalks').dataset.conversations;
      $('staffNewTalk').open = false;
      staffRecipientCode.value = '';
      updateStaffRecipientControls([], '');
    }
    if (room !== null) showStaffMessageNotice('メッセージを読み込んでいます…');
    void refreshStaffChat();
  }

  $('sideStaffChat').addEventListener('click', () => {
    if (!adminSession.getItem(ADMIN_TOKEN_KEY) || $('staffChatSend').disabled) return;
    if(!canUse('staff')){staffDesk.open();return;}
    openMainChat(staffChat, '管理者専用チャット');
    $('staffChatNotice').hidden = true;
    showStaffTalk(null, '', true);
  });
  $('staffChatNotice').addEventListener('click', () => {
    if (staffNoticeRoom === null || (staffNoticeRoom && staffNoticeRoom === staffOwnMailbox)) {
      $('sideStaffChat').click();
      return;
    }
    if (!adminSession.getItem(ADMIN_TOKEN_KEY) || $('staffChatSend').disabled) return;
    const room = staffNoticeRoom;
    if(!canUse('staff')){staffDesk.open();return;}
    openMainChat(staffChat, '管理者専用チャット');
    $('staffChatNotice').hidden = true;
    showStaffTalk(room, staffNoticeName, true);
  });
  const adminChatRealtime = window.createChatRealtime?.(
    () => {
      const token = adminSession.getItem(ADMIN_TOKEN_KEY);
      return token ? serverCall('getChatRealtimeSession', token, '', staffBrowserId) : {enabled:false};
    },
    topics => {
      if (document.hidden) return;
      if (topics.some(topic => topic.startsWith('lc-chat-staff-'))) void refreshStaffChat();
      if (topics.includes('lc-chat-direct-admin')) void adminVisitorDirectChat.refresh();
      if (chatOverlay.classList.contains('open') && topics.some(topic => !topic.startsWith('lc-chat-staff-') && topic!=='lc-chat-direct-admin')) void refreshAdminChat();
    }
  );
  function applyPersonalChatSummary(result){
    if(!readVisitorChatIds)return;
      const unread=(result.incoming || []).filter(item =>
        /^[A-Za-z0-9_-]{8,100}$/.test(item.browserId) && !readVisitorChatIds.has(String(item.id)));
      if(document.hidden)return;
      (result.rooms || []).forEach(room => { if (typeof room.browserName === 'string') visitorBrowserNames.set(room.browserId, room.browserName); });
      personalChatUnread = unread;
      updatePersonalChatNotice();
  }
  const adminVisitorDirectChat = window.createVisitorDirectChat(params => serverCall('visitorDirectChatProxy', params), true, {
    onRooms:applyPersonalChatSummary,
    getSession:()=>adminSession.getItem(ADMIN_TOKEN_KEY) || '',
    createProfileShortcut:(id,visible,status)=>visitorProfileShortcut({browserId:id},visible,status),
    onProfileContextChange:closeVisitorProfile,
    loadClickActivity:async browserId=>{
      const token=adminSession.getItem(ADMIN_TOKEN_KEY);
      if(!token)throw new Error('管理者ログインが必要です。');
      const result=await serverCall('getClickLogs',{browserId});
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))throw new Error('ログインが変更されました。');
      return result;
    },
    loadNames:async()=>{
      const result=await serverCall('getClickBrowserNames');
      if(!Array.isArray(result.names))throw new Error('ブラウザ名の取得結果が不正です。');
      visitorBrowserNames.clear();
      result.names.forEach(item=>visitorBrowserNames.set(item.browserId,item.name));
      return result.names;
    },
    resolveName:id=>visitorBrowserNames.get(id),main:true,container:document.querySelector('.finder-content'),onOpen:panel=>openMainChat(panel,'個人トーク'),onClose:closeMainChat,onRead:markVisitorPersonalRead});
  const personalChatNotice = document.createElement('button');
  personalChatNotice.type = 'button';
  personalChatNotice.id = 'visitorPersonalNotice';
  personalChatNotice.hidden = true;
  personalChatNotice.setAttribute('aria-live','polite');
  $('adminChatNotices').prepend(personalChatNotice);
  let personalChatUnread = [];
  let personalChatChecking = false;
  let adminDeviceNotifications;
 const adminDeviceOptions={
    role:'admin',
    getContext:()=>{
      const token=adminSession.getItem(ADMIN_TOKEN_KEY);
      return token&&Number(adminSession.getItem(ADMIN_EXPIRY_KEY))>Date.now()
        ? {token,identity:staffBrowserId} : null;
    },
    issueSession:token=>serverCall('getChatRealtimeSession',token,'',staffBrowserId),
    onOpen:channel=>{if(channel==='staff')$('sideStaffChat').click();else openVisitorPersonalChatList();}
  };
 const mountadminDeviceNotifications=()=>{adminDeviceNotifications=window.LinkBaseChatDeviceNotifications.create(adminDeviceOptions);};
 if(window.LinkBaseChatDeviceNotifications)mountadminDeviceNotifications();
 else window.LinkBaseStartup?.run('device-notifications',mountadminDeviceNotifications,[{src:'./chat-device-notifications.js?v=7',available:()=>typeof window.LinkBaseChatDeviceNotifications?.create==='function'}]);
  async function markVisitorPersonalRead(messages) {
    const ids = messages.filter(item => !item.own).map(item => String(item.id));
    if (!ids.length) return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    try {
      await loadVisitorChatRead();
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      const missing = ids.filter(id => !readVisitorChatIds.has(id));
      if (missing.length) {
        const result = await serverCall('markAdminVisitorChatRead',staffBrowserId,missing.slice(-200));
        if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
        readVisitorChatIds = new Set(result.ids || []);
      }
      personalChatUnread = personalChatUnread.filter(item => !ids.includes(item.id));
      updatePersonalChatNotice();
    } catch (_) {}
  }
  function updatePersonalChatNotice() {
    personalChatNotice.hidden = !personalChatUnread.length || !adminSession.getItem(ADMIN_TOKEN_KEY);
    personalChatNotice.textContent = '利用者から個人チャット · 未読 ' + personalChatUnread.length + '件';
  }
  personalChatNotice.addEventListener('click', () => {
    const latest = personalChatUnread[0];
    if (!latest || !adminSession.getItem(ADMIN_TOKEN_KEY)) return;
    adminVisitorDirectChat.open(latest.browserId, visitorBrowserNames.get(latest.browserId) || '');
  });
  async function checkVisitorPersonalChat() {
    if(!canUse('direct'))return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token || document.hidden) { personalChatNotice.hidden = true; return; }
    if (personalChatChecking || adminVisitorDirectChat.isListing?.()) return;
    personalChatChecking = true;
    try {
      await loadVisitorChatRead();
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      const result = await serverCall('visitorDirectChatProxy',{operation:'list'});
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      applyPersonalChatSummary(result);

    } catch (_) {
    } finally { personalChatChecking = false; }
  }
  setInterval(() => { void checkVisitorPersonalChat(); },15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkVisitorPersonalChat(); });
  function openVisitorPersonalChatList() {
    if(!canUse('direct'))return;
    if (!adminSession.getItem(ADMIN_TOKEN_KEY)) return;
    adminVisitorDirectChat.open();
  }
  $('openVisitorDirectAdmin').addEventListener('click', openVisitorPersonalChatList);
  $('sideVisitorPersonalChat').addEventListener('click', openVisitorPersonalChatList);
  let adminPageRealtimeToken = '';
  function startAdminChatRealtime() {
    adminPageRealtimeToken = adminSession.getItem(ADMIN_TOKEN_KEY);
    if(['staff','publicChat','direct','broadcast'].every(canUse))adminChatRealtime?.start();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (adminSession.getItem(ADMIN_TOKEN_KEY) && chatOverlay.classList.contains('open')) renderChatMessages(lastVisitorChatMessages);
      if(chatOverlay.classList.contains('open'))void refreshAdminChat();
      void refreshStaffChat();
      void refreshStaffPresence();
      if (adminSession.getItem(ADMIN_TOKEN_KEY)) startAdminChatRealtime();
    }
  });

  $('closeStaffChat').addEventListener('click', () => {
    staffOpenGeneration++;
    closeMainChat();
  });
  setInterval(() => {
    if (!document.hidden) {
      void refreshStaffChat();
      void refreshStaffPresence();
      if (adminSession.getItem(ADMIN_TOKEN_KEY) && adminPageRealtimeToken !== adminSession.getItem(ADMIN_TOKEN_KEY)) startAdminChatRealtime();
    }
  }, 15000);

  setInterval(() => {
    if (document.hidden || !adminSession.getItem(ADMIN_TOKEN_KEY) || adminChatRealtime?.isConnected()) return;
    if (staffChat.classList.contains('open')) void refreshStaffChat();
  }, 5000);

  const staffAttachmentInput = $('staffAttachmentInput');
  const staffAttachmentInfo = $('staffAttachmentInfo');
  const staffScreenshotInput = $('staffScreenshotInput');
  const staffScreenshotChoose = $('staffScreenshotChoose');
  const staffAttachmentClear = $('staffAttachmentClear');
  const STAFF_MAX_FILE_BYTES = 40 * 1024 * 1024;
  const STAFF_INLINE_FILE_BYTES = 2 * 1024 * 1024;
  const STAFF_UPLOAD_CHUNK_BYTES = 1024 * 1024;
  const staffAllowedExtensions = new Set(['png','jpg','jpeg','gif','webp','pdf','txt','csv','docx','xlsx','pptx','mp4','mov','webm','m4v','html','htm','zip']);
  let staffPendingAttachmentRequestId = '';
  function refreshStaffFileSelection() {
    const file = staffAttachmentInput.files[0];
    staffAttachmentInfo.hidden = !file;
    staffAttachmentClear.hidden = !file;
    staffAttachmentInfo.textContent = file ? `📎 ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MiB / 上限40 MiB)` : '';
  }
  $('staffAttachmentChoose').addEventListener('click', () => staffAttachmentInput.click());
  staffAttachmentInput.addEventListener('change', () => {
    staffPendingAttachmentRequestId = '';
    refreshStaffFileSelection();
  });
  staffInput.addEventListener('input', () => { staffPendingAttachmentRequestId = ''; });
  staffAttachmentClear.addEventListener('click', () => {
    staffAttachmentInput.value = '';
    staffPendingAttachmentRequestId = '';
    refreshStaffFileSelection();
  });
  function staffFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ファイルを読み込めませんでした。'));
      reader.onload = () => {
        const raw = String(reader.result || '');
        const comma = raw.indexOf(',');
        if (comma < 0) reject(new Error('ファイルの形式が不正です。'));
        else resolve(raw.slice(comma + 1));
      };
      reader.readAsDataURL(file);
    });
  }
  $('staffChatForm').addEventListener('submit', event => {
    event.preventDefault();
    void sendStaffChatPost();
  });
  let staffPhotoRoomGeneration;
  staffScreenshotChoose.addEventListener('click', () => {
    staffPhotoRoomGeneration = staffOpenGeneration;
    staffScreenshotInput.click();
  });
  staffScreenshotInput.addEventListener('change', () => {
    const image = staffScreenshotInput.files[0];
    staffScreenshotInput.value = '';
    if (image && staffPhotoRoomGeneration === staffOpenGeneration && staffChat.classList.contains('open')) {
      void sendStaffChatPost(image);
    }
  });

  staffInput.addEventListener('paste', event => {
    const file = pastedChatImage(event);
    if (!file || !staffChat.classList.contains('open') || staffActiveRoom === null || $('staffChatSend').disabled) return;
    const destination = staffActiveRoom ? 'この個人トーク' : '管理者の全体トーク';
    if (window.confirm('この写真を' + destination + 'に送信しますか？')) void sendStaffChatPost(file);
  });

  async function sendStaffChatPost(screenshot = null) {
    const button = $('staffChatSend');
    const body = screenshot ? '' : staffInput.value;
    const file = screenshot ? null : staffAttachmentInput.files[0] || null;
    if (button.disabled || (!body.trim() && !file && !screenshot)) return;
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token) return;
    const recipientId = staffActiveRoom;
    const target = staffReply?.target;
    if (recipientId === null || !staffChat.classList.contains('open')) return;
    if (!staffTalkApiReady || (recipientId && !staffOwnMailbox)) {
      updateChatSendStatus('staffChatSendStatus', '送信するにはトークの読み込みとGASの再デプロイが必要です。', true);
      return;
    }
    if (target && (file || screenshot)) {
      updateChatSendStatus('staffChatSendStatus', '引用返信はテキストのみ送信できます。', true);
      return;
    }
    if (file) {
      const extension = file.name.split('.').pop().toLowerCase();
      if (!staffAllowedExtensions.has(extension)) {
        updateChatSendStatus('staffChatSendStatus', 'この形式のファイルは添付できません。', true);
        return;
      }
      if (file.size < 1 || file.size > STAFF_MAX_FILE_BYTES) {
        updateChatSendStatus('staffChatSendStatus', '添付ファイルの容量は1バイト〜40 MiBにしてください。', true);
        return;
      }
    }
    button.disabled = true;
    $('staffAttachmentChoose').disabled = true;
    staffAttachmentClear.disabled = true;
    staffAttachmentInput.disabled = true;
    staffScreenshotChoose.disabled = true;
    $('staffBackToTalks').disabled = true;
    $('closeStaffChat').disabled = true;
    updateChatSendStatus('staffChatSendStatus', '');
    let optimisticId = null;
    try {
      let result;
      if (!file && !screenshot) {
        optimisticId = crypto.randomUUID();
        beginStaffOutgoing(optimisticId, token, recipientId, body, target);
        staffInput.value = '';
        if (staffReply?.target === target) staffReply?.clear();
      }
      if (screenshot) {
        const image = await encodeChatScreenshot(screenshot);
        if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
        const base64 = image.slice(image.indexOf(',') + 1);
        result = await serverCall('sendStaffChatAttachment', '', {
          name: 'screenshot.jpg', mime: 'image/jpeg', size: atob(base64).length, base64
        }, crypto.randomUUID(), staffBrowserId, ...(staffOwnMailbox ? [recipientId] : []));
      } else if (file) {
        if (!staffPendingAttachmentRequestId) {
          staffPendingAttachmentRequestId = crypto.randomUUID();
        }
        const requestId = staffPendingAttachmentRequestId;
        if (file.size > STAFF_INLINE_FILE_BYTES) {
          // 大きい動画はFileReaderで丸ごとBase64化せず、Drive APIへ1MiBずつ送る。
          const start = await serverCall('startStaffChatLargeUpload', body, {
            name:file.name, mime:file.type || '', size:file.size
          }, requestId, staffBrowserId, ...(staffOwnMailbox ? [recipientId] : []));
          if (!start?.ok) throw new Error('動画のアップロード準備を確認できませんでした。');
          if (start.done) {
            result = {ok:true, duplicate:true};
          } else {
            let offset = Number(start.offset || 0);
            const chunkSize = Number(start.chunkSize || STAFF_UPLOAD_CHUNK_BYTES);
            if (!Number.isSafeInteger(offset) || offset < 0 || offset > file.size ||
                chunkSize !== STAFF_UPLOAD_CHUNK_BYTES) throw new Error('アップロード情報が不正です。');
            while (offset < file.size) {
              if (token !== adminSession.getItem(ADMIN_TOKEN_KEY) || !staffChat.classList.contains('open')) return;
              const encoded = await staffFileAsBase64(file.slice(offset, Math.min(offset + chunkSize, file.size)));
              let part;
              // 一時的な通信エラー時も同じチャンクから再開（サーバー側で進捗照合）。
              for (let attempt = 0; attempt < 3; attempt++) {
                try {
                  part = await serverCall('appendStaffChatLargeUploadChunk',
                    requestId, staffBrowserId, offset, encoded);
                  break;
                } catch (error) {
                  if (attempt === 2) throw error;
                  await new Promise(resolve => setTimeout(resolve, 900 * (attempt + 1)));
                }
              }
              if (!part?.ok || !Number.isSafeInteger(part.offset) ||
                  part.offset <= offset || part.offset > file.size) {
                throw new Error('動画のアップロード進捗を確認できませんでした。');
              }
              offset = part.offset;
            }
            result = await serverCall('finishStaffChatLargeUpload', requestId, staffBrowserId);
          }
        } else {
          const base64 = await staffFileAsBase64(file);
          result = await serverCall('sendStaffChatAttachment', body, {
            name: file.name, mime: file.type || '', size: file.size, base64
          }, requestId, staffBrowserId, ...(staffOwnMailbox ? [recipientId] : []));
        }
      } else {
        const connection = staffAuthPilot ? staffAuthRealtime : adminChatRealtime;
        if (!connection) throw new Error('Supabaseのチャット接続を準備できませんでした。');
        result = await connection.send('staff', body, recipientId, undefined, target?.id, optimisticId);
      }
      if (!result || !result.ok) throw new Error('送信の完了を確認できませんでした。');
      if (token !== adminSession.getItem(ADMIN_TOKEN_KEY)) return;
      if (optimisticId) settleStaffOutgoing(optimisticId, token, false);
      if (!screenshot) {
        if (!optimisticId && staffReply?.target === target) staffReply?.clear();
        if (!optimisticId && staffInput.value === body) staffInput.value = '';
        if (staffAttachmentInput.files[0] === file) staffAttachmentInput.value = '';
        staffPendingAttachmentRequestId = '';
        refreshStaffFileSelection();
      }
      updateChatSendStatus('staffChatSendStatus', '');
      await refreshStaffChat();
    } catch (error) {
      if (token === adminSession.getItem(ADMIN_TOKEN_KEY)) {
        if (!optimisticId || settleStaffOutgoing(optimisticId, token, true)) {
          updateChatSendStatus('staffChatSendStatus', '送信を確認できませんでした：' + (error.message || '通信エラー') + '。履歴を確認してから再送してください。', true);
          if (optimisticId) void refreshStaffChat();
        }
      }
    } finally {
      button.disabled = false;
      $('staffAttachmentChoose').disabled = false;
      staffAttachmentClear.disabled = false;
      staffAttachmentInput.disabled = false;
      staffScreenshotChoose.disabled = false;
      $('staffBackToTalks').disabled = false;
      $('closeStaffChat').disabled = false;
    }
  }

  const memoOverlay = $('memoOverlay');
  const memoFrame = $('memoFrame');
  function openIntegratedMemos() {
    leaveClickLogs();leaveTrash();leaveDiagnosis();
    const token = adminSession.getItem(ADMIN_TOKEN_KEY);
    if (!token) { alert('先に管理者ログインをしてください。'); return; }
    memoOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (memoFrame.src === 'about:blank' || !memoFrame.src.includes('memos.html?embedded=1')) {
      memoFrame.onload = () => {
        memoFrame.contentWindow.postMessage({ type: 'LINK_CORE_ADMIN_TOKEN', token }, location.origin);
      };
      memoFrame.src = 'memos.html?embedded=1';
    } else {
      memoFrame.contentWindow.postMessage({ type: 'LINK_CORE_ADMIN_TOKEN', token }, location.origin);
    }
  }
  // Embedded memo workspace must use this top page's GAS bridge (bridge.html talks to window.top).
  window.addEventListener('message', async event => {
    if (event.origin !== location.origin || event.source !== memoFrame.contentWindow) return;
    const data = event.data;
    if (data?.type === 'LINK_CORE_MEMO_CLOSE') {
      closeIntegratedMemos();
      return;
    }
    const memoArgCounts = {authenticateMemo: 1, getMemos: 1, saveMemo: 2, deleteMemo: 2};
    if (!data || data.type !== 'LINK_CORE_MEMO_REQUEST' || typeof data.id !== 'string' ||
        !Object.prototype.hasOwnProperty.call(memoArgCounts, data.method) || !Array.isArray(data.args)) return;
    try {
      const result = await serverCall(data.method, ...data.args.slice(0, memoArgCounts[data.method]));
      memoFrame.contentWindow.postMessage({type:'LINK_CORE_MEMO_RESPONSE', id:data.id, ok:true, result}, location.origin);
    } catch (error) {
      memoFrame.contentWindow.postMessage({type:'LINK_CORE_MEMO_RESPONSE', id:data.id, ok:false, error:error && error.message ? error.message : String(error)}, location.origin);
    }
  });
  function closeIntegratedMemos() {
    memoOverlay.classList.remove('open');
    memoFrame.onload = null;
    memoFrame.src = 'about:blank';
    document.body.style.overflow = '';
  }
  const sideMemosButton = $('sideMemos');
  const closeMemoOverlayButton = $('closeMemoOverlay');
  if (sideMemosButton) sideMemosButton.addEventListener('click', openIntegratedMemos);
  if (closeMemoOverlayButton) closeMemoOverlayButton.addEventListener('click', closeIntegratedMemos);


  $('sideAdd').addEventListener('click', () => {
    if (state.view === 'official') {
      state.view = 'all';
      state.category = '';
      document.querySelector('.workspace').hidden = false;
      $('clickLogPanel').hidden = true;
      $('trashPanel').hidden = true;
      $('diagnosisPanel').hidden = true;
      $('officialPanel').classList.remove('active');
      document.querySelector('.finder-toolbar').classList.remove('official-toolbar');
      $('addBtn').style.display = '';
      $('search').disabled = false;
      $('search').placeholder = '検索';
      $('viewTitle').textContent = 'My Desktop';
      updateSidebar();
      render();
    }
    openForm(null);
  });

  const OFFICIAL_STORAGE_KEY = 'linkCoreOfficialLinks';
  const DEFAULT_OFFICIAL_LINKS = [
    { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com/', description: 'メールを確認・送信する', icon: 'M', kind: 'gmail' },
    { id: 'drive', name: 'Google Drive', url: 'https://drive.google.com/', description: 'ファイルや資料を管理する', icon: '△', kind: 'drive' },
    { id: 'apps-script', name: 'Google Apps Script', url: 'https://script.google.com/', description: 'スクリプトを作成・実行する', icon: 'GS', kind: 'script' },
    { id: 'github', name: 'GitHub', url: 'https://github.com/', description: 'リポジトリとコードを管理する', icon: 'GH', kind: 'github' }
  ];
  let officialLinks = loadOfficialLinks();
  let officialCloudReady = false;

  function loadOfficialLinks() {
    try {
      const saved = localStorage.getItem(OFFICIAL_STORAGE_KEY);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter(item => item && typeof item.name === 'string' && typeof item.url === 'string');
      }
    } catch (error) { console.warn('旧公式リンクを読み込めませんでした。', error); }
    return DEFAULT_OFFICIAL_LINKS.map(item => ({ ...item }));
  }

  function saveOfficialLinksLocal() {
    try { localStorage.setItem(OFFICIAL_STORAGE_KEY, JSON.stringify(officialLinks)); }
    catch (error) { console.warn('公式リンクのローカルキャッシュを保存できませんでした。', error); }
  }

  function renderOfficialLinks() {
    const grid = $('officialGrid');
    $('officialCount').textContent = officialLinks.length + (officialLinks.length === 1 ? ' SITE' : ' SITES');
    if (!officialLinks.length) { grid.innerHTML = '<div class="empty">サイトがありません。下のフォームから追加できます。</div>'; return; }
    grid.innerHTML = officialLinks.map((site, index) => {
      const kind = ['gmail','drive','script','github'].includes(site.kind) ? site.kind : 'custom';
      return `<div class="official-card-wrap" style="position:relative">
        <a class="official-card" href="${esc(safeHref(site.url))}" target="_blank" rel="noopener noreferrer">
          <span class="official-icon ${kind}" aria-hidden="true">${esc(site.icon || (site.name || '?').slice(0,2))}</span>
          <span class="official-card-copy"><span class="official-card-title">${esc(site.name)}</span><span class="official-card-desc">${esc(site.description || site.url)}</span></span>
          <span class="official-arrow" aria-hidden="true">↗</span>
        </a>
        <button type="button" class="official-remove" data-remove-official="${index}" aria-label="${esc(site.name)}を削除" title="削除">×</button>
      </div>`;
    }).join('');
  }

  function setOfficialStatus(text, kind) {
    const el = $('officialStatus');
    el.textContent = text || '';
    el.className = 'official-status' + (text ? ' visible' : '') + (kind === 'error' ? ' error' : '');
  }

  const OFFICIAL_LEGACY_BACKUP_KEY = 'linkCoreOfficialLinks:legacy-backup';

  function preserveLegacyOfficialLinks(cloudLinks) {
    try {
      const raw = localStorage.getItem(OFFICIAL_STORAGE_KEY);
      if (!raw || localStorage.getItem(OFFICIAL_LEGACY_BACKUP_KEY)) return false;
      const local = JSON.parse(raw);
      if (!Array.isArray(local) || !local.length || JSON.stringify(local) === JSON.stringify(cloudLinks)) return false;
      // 古いブラウザー内データは自動でクラウドへ戻さず、上書き前に別キーへ退避する。
      localStorage.setItem(OFFICIAL_LEGACY_BACKUP_KEY, raw);
      return true;
    } catch (error) {
      console.warn('旧公式リンクのバックアップに失敗しました。', error);
      return false;
    }
  }

  let officialMutationBusy=false,officialRevision=0;
  async function loadOfficialCloud() {
    const token=adminSession.getItem(ADMIN_TOKEN_KEY),revision=officialRevision;
    if(!token)return;
    try {
      const response = await serverCall('getOfficialLinks');
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||revision!==officialRevision)return;
      const cloudLinks = Array.isArray(response.links) ? response.links : [];
      const backedUp = preserveLegacyOfficialLinks(cloudLinks);
      // クラウドを正本として扱う。古いローカルキャッシュの自動再移行は、
      // クラウド側で削除したリンクを復活させるため行わない。
      officialLinks = cloudLinks;
      officialCloudReady = true;
      saveOfficialLinksLocal();
      renderOfficialLinks();
      setOfficialStatus(
        backedUp
          ? '✓ クラウドと同期しました。旧ブラウザー内データはバックアップに退避しました。'
          : '✓ クラウドと同期しました。公式リンクはクラウドに保存されています。',
        ''
      );
    } catch (error) {
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY)||revision!==officialRevision)return;
      setOfficialStatus('クラウドとの同期に失敗しました：' + error.message, 'error');
      renderOfficialLinks();
    }
  }

  $('officialAddForm').addEventListener('submit', async event => {
    event.preventDefault();
    if(officialMutationBusy)return;
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);if(!token)return;
    if (!officialCloudReady) { alert('クラウド接続が完了してから、もう一度お試しください。'); return; }
    const name = $('officialName').value.trim(), rawUrl = $('officialUrl').value.trim();
    const description = $('officialDesc').value.trim();
    if (!name || !rawUrl) return;
    let parsedUrl;
    try { parsedUrl = new URL(rawUrl); } catch (_) { alert('有効なURLを入力してください。'); return; }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      alert('URLは http:// または https:// で始まるものを入力してください。'); return;
    }
    const site = {
      id: 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,7),
      name, url: parsedUrl.href, description: description || parsedUrl.hostname,
      icon: name.replace(/\s+/g, '').slice(0,2) || '↗', kind: 'custom'
    };
    officialMutationBusy=true;officialRevision++;
    const submit=event.currentTarget.querySelector('[type="submit"]');if(submit)submit.disabled=true;
    try {
      const result = await serverCall('saveOfficialLink', site);
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      officialLinks = Array.isArray(result.links) ? result.links : officialLinks.concat(site);
      saveOfficialLinksLocal(); if($('officialName').value.trim()===name&&$('officialUrl').value.trim()===rawUrl&&$('officialDesc').value.trim()===description)$('officialAddForm').reset(); renderOfficialLinks();
      setOfficialStatus('✓ クラウドに保存しました。', '');
    } catch (error) { if(token===adminSession.getItem(ADMIN_TOKEN_KEY))setOfficialStatus('保存に失敗しました：' + error.message, 'error'); }
    finally{officialMutationBusy=false;if(submit)submit.disabled=false;}
  });

  $('officialGrid').addEventListener('click', async event => {
    const button = event.target.closest('[data-remove-official]');
    if (!button||officialMutationBusy) return;
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);if(!token)return;
    if (!officialCloudReady) { alert('クラウド接続が完了してから、もう一度お試しください。'); return; }
    const index = Number(button.dataset.removeOfficial);
    if (!Number.isInteger(index) || index < 0 || index >= officialLinks.length) return;
    const site = officialLinks[index];
    if (!confirm('「' + site.name + '」を公式リンクから削除しますか？')) return;
    officialMutationBusy=true;officialRevision++;button.disabled=true;
    try {
      const result = await serverCall('deleteOfficialLink', site.id);
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      officialLinks = Array.isArray(result.links) ? result.links : officialLinks.filter(item => item.id !== site.id);
      saveOfficialLinksLocal(); renderOfficialLinks();
      setOfficialStatus('✓ クラウドから削除しました。', '');
    } catch (error) {if(token===adminSession.getItem(ADMIN_TOKEN_KEY))setOfficialStatus('削除に失敗しました：' + error.message, 'error');}
    finally{officialMutationBusy=false;button.disabled=false;}
  });
  renderOfficialLinks();


  function editFolderName(button){
    if(state.busy)return;
    const path=button.dataset.renameFolder;
    const row=button.parentElement;
    const input=document.createElement('input');
    input.type='text';
    input.className='folder-name-input';
    input.setAttribute('aria-label','新しいフォルダ名');
    input.enterKeyHint='done';
    input.value=folderParts(path).pop();
    row.replaceWith(input);
    let cancelled=false;
    input.addEventListener('click',event=>event.stopPropagation());
    input.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229)return;
      if(event.key!=='Enter'&&event.key!=='Escape')return;
      event.preventDefault();
      event.stopPropagation();
      cancelled=event.key==='Escape';
      input.blur();
      button.focus();
    });
    input.addEventListener('blur',()=>{
      input.replaceWith(row);
      if(!cancelled)void renameAdminFolder(path,input.value);
    },{once:true});
    input.focus();
    input.select();
  }

  async function renameAdminFolder(path,input){
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    if(!token||state.busy||!path||path==='__uncategorized__')return;
    const name=folderParts(path).pop();
    const next=input.trim();
    if(next===name)return;
    if(!next||next.includes('/')||/[\u0000-\u001f\u007f]/.test(next)||next==='__uncategorized__'){
      setStatus('フォルダ名が不正です。','error');return;
    }
    const target=folderParent(path)?folderParent(path)+'/'+next:next;
    if(state.links.some(link=>{const p=folderPath(link.category);return p===target||p.startsWith(target+'/');})){
      setStatus('同じ階層に同名のフォルダがあります。','error');return;
    }
    if(state.links.some(link=>{const p=folderPath(link.category);return (p===path||p.startsWith(path+'/'))&&(target+p.slice(path.length)).length>50;})){
      setStatus('子フォルダを含めて50文字以内にしてください。','error');return;
    }
    setBusy(true);setStatus('フォルダ名を変更しています…');
    try{
      const result=await serverCall('renameLinkFolder',path,next);
      if(token!==adminSession.getItem(ADMIN_TOKEN_KEY))return;
      if(result?.renamedFolder!==target||!Array.isArray(result.links)||!Array.isArray(result.categories))throw Error('変更を確認できませんでした。');
      if(state.category===path||state.category.startsWith(path+'/'))state.category=target+state.category.slice(path.length);
      apply(result);setStatus('フォルダ名を変更しました。','');
    }catch(error){if(token===adminSession.getItem(ADMIN_TOKEN_KEY))setStatus('フォルダ名の変更に失敗しました：'+(error.message||'通信エラー'),'error');}
    finally{setBusy(false);}
  }

  $('list').addEventListener('click', event => {
    const rename=event.target.closest('[data-rename-folder]');
    if(rename){editFolderName(rename);return;}
    const folder = event.target.closest('[data-open-folder]');
    if (folder) { state.category = folder.dataset.openFolder; state.view = 'all'; $('viewTitle').textContent = state.category === '__uncategorized__' ? '未分類' : state.category; updateSidebar(); render(); return; }
    if (event.target.closest('[data-folder-back]')) { state.category = state.category === '__uncategorized__' ? '' : folderParent(state.category); state.view = 'all'; $('viewTitle').textContent = state.category || 'My Desktop'; updateSidebar(); render(); return; }
    const item = event.target.closest('.item');
    if (!item) return;
    const link = state.links.find(l => l.id === item.dataset.id);
    if (!link) return;

    if (event.target.closest('.edit')) {
      openForm(link);
    } else if (event.target.closest('.del')) {
      if (confirm(`「${link.title}」を削除しますか？`)) {
        deleteLinkWithUndo(link);
      }
    }
  });

  function scheduleAdminSecondaryReads() {
    const token=adminSession.getItem(ADMIN_TOKEN_KEY);
    requestAnimationFrame(()=>setTimeout(()=>{
      if(!token||token!==adminSession.getItem(ADMIN_TOKEN_KEY)||document.hidden)return;
      void refreshAdminCounter();
      void refreshStaffChat();
      if(canUse('staff')&&canUse('direct'))adminDeviceNotifications?.resume();
      void checkVisitorPersonalChat();
      void refreshLinkReportBadge();
      startAdminChatRealtime();
      void refreshAdminChat();
      void refreshStaffPresence();
    },0));
  }

  staffDesk=window.LinkBaseStaffDesk.setup({
    gas:GAS_URL,mount:mountAdminSettingsPanel,close:closeMainChat,
    getToken:()=>adminSession.getItem(ADMIN_TOKEN_KEY)||''
  });
  // 初期読み込みを独立した手順にし、各段階の状態を表示する。
  (async function initializeAdminPage() {
    window.setupAdminActivityTracking?.({call:(method,...args)=>serverCall(method,...args),getToken:()=>adminSession.getItem(ADMIN_TOKEN_KEY)||'',getContext:()=>({browserId:originalStaffBrowserId||staffBrowserId,identityId:staffBrowserId})});

    // 未ログイン状態では保護されたAPIを呼ばず、認証画面をそのまま表示する。
    if (adminSession.getItem(AUTH_KEY) !== 'yes' || !adminSession.getItem(ADMIN_TOKEN_KEY)) {
      setBusy(false);
      return;
    }
    void refreshAdminCounter();
    const startedAt = performance.now();
    let bridgeMs = 0;
    let fetchMs = 0;
    let renderMs = 0;
    setBusy(true);
    setStatus('接続を準備しています…', '');
    try {
      const bridgeStartedAt = performance.now();
      await waitForBridge();
      bridgeMs = performance.now() - bridgeStartedAt;
      setStatus('GASに接続しました。リンクを読み込んでいます…', '');
      const fetchStartedAt = performance.now();
      void fetchAdminViewCounts().catch(()=>{});
      const result = await serverCall('getLinks');
      fetchMs = performance.now() - fetchStartedAt;
      if (!result || !Array.isArray(result.links) || !Array.isArray(result.categories)) {
        throw new Error('GASの応答形式が想定と異なります。GASのデプロイ版を確認してください。');
      }
      const renderStartedAt = performance.now();
      staffDesk.init(result.staffAccess);
      restoreMainAccess();
      apply(result);
      scheduleAdminSecondaryReads();
      renderMs = performance.now() - renderStartedAt;
      const totalMs = performance.now() - startedAt;
      const seconds = value => (value / 1000).toFixed(2);
      const server = result._performance || null;
      const serverSummary = server
        ? '｜サーバー ' + seconds(server.serverTotalMs) + '秒（認証 ' + seconds(server.authMs) +
          '・キャッシュ ' + seconds(server.cacheReadMs) + '・シート ' + seconds(server.sheetReadMs) +
          '・キャッシュ保存 ' + seconds(server.cacheWriteMs) + '・絞込 ' + seconds(server.filterMs) +
          '秒／' + (server.cacheHit ? 'HIT' : 'MISS') + '）'
        : '';
      setStatus('読み込み完了（' + result.links.length + '件）｜接続 ' + seconds(bridgeMs) + '秒・取得 ' + seconds(fetchMs) + '秒・描画 ' + seconds(renderMs) + '秒・合計 ' + seconds(totalMs) + '秒' + serverSummary, '');
      console.info('[LINK BASE 性能計測]', {
        bridgeMs: Math.round(bridgeMs),
        fetchMs: Math.round(fetchMs),
        renderMs: Math.round(renderMs),
        totalMs: Math.round(totalMs),
        server: server,
        linkCount: result.links.length
      });
    } catch (error) {
      setStatus('読み込みに失敗しました：' + (error && error.message ? error.message : String(error)), 'error');
      console.error('[LINK BASE] 初期読み込みに失敗しました', error);
    } finally {
      setBusy(false);
    }
  })();
{const start=()=>window.setupLinkBaseBroadcasts({admin:true,mountPanel:mountAdminSettingsPanel,staffRequest:p=>staffDesk.request(p),getToken:()=>canUse('broadcast')?adminSession.getItem(ADMIN_TOKEN_KEY)||'':'',issueSession:()=>serverCall('getChatRealtimeSession',adminSession.getItem(ADMIN_TOKEN_KEY),'',staffBrowserId)});if(window.LinkBaseStartup)window.LinkBaseStartup.run('broadcasts',start,[{src:document.querySelector('script[src*="broadcasts.js"]')?.src||'./broadcasts.js',available:()=>typeof window.setupLinkBaseBroadcasts==='function'}]);else{try{start();}catch(error){console.warn('[LINK BASE] broadcastsを初期化できませんでした。',error);}}}


  const improvementPanel=document.createElement('div');
  mountAdminSettingsPanel(improvementPanel,'改善リクエスト','sideImprovementRequests');
  const loadImprovement=window.setupLinkBaseImprovementRequests?.({panel:improvementPanel,call:(method,...args)=>serverCall(method,...args),getToken:()=>adminSession.getItem(ADMIN_TOKEN_KEY)||''});
  $('sideImprovementRequests').addEventListener('click',()=>{if(!adminSession.getItem(ADMIN_TOKEN_KEY))return;improvementPanel.showModal();loadImprovement?.();});



window.setupLinkBaseViewHistory?.({root:$('finderWindow'),getSession:()=>adminSession.getItem(ADMIN_TOKEN_KEY)||'',
 getRoute:()=>{
   if(memoOverlay.classList.contains('open'))return 'sideMemos';
   if(downtimeDialog.open)return 'downtimeDetail';
   if($('staffChatOverlay').classList.contains('open'))return 'sideStaffChat';
   if($('chatOverlay').classList.contains('open'))return 'sideChat';
   if(document.querySelector('#finderWindow .visitor-dm-main[open]'))return 'sideVisitorPersonalChat';
   if(!clickLogPanel.hidden)return $('clickLogView').hidden?(activeHistory?.side||'sideClickLogs'):'sideClickLogs';
   if(!$('trashPanel').hidden)return 'sideTrash';
   if(!$('diagnosisPanel').hidden)return 'sideDiagnosis';
   if(filterAccessPanel?.open)return document.querySelector('#finderWindow .sidebar .selected[id]')?.id||'sideFilterAccess';
   return document.querySelector('#finderWindow [data-lb-history-route]:not([hidden])')?.dataset.lbHistoryRoute||'list';
 },
 read:()=>({view:state.view,category:state.category,query:$('search').value,directoryQuery:$('visitorDirectorySearch')?.value||'',directoryMode:$('visitorDirectoryState')?.value||'',directoryPage:visitorDirectoryPage,downtimeTarget:downtimeBrowser,downtimeQuery:$('downtimeSearch').value,rightOpen:$('lbRightSiteToggle')?.getAttribute('aria-expanded')==='true',staffRoom:staffActiveRoom,staffName:$('staffTalkTitle').textContent.replace(/とのトーク$/,''),dmTarget:adminVisitorDirectChat.navigationState().target,dmName:adminVisitorDirectChat.navigationState().name}),
 canLeave:(route)=>{
   if(state.busy)return false;
   if(route==='downtimeDetail'&&$('downtimeSaveStatus').textContent==='保存中…')return false;
   if(route==='sideStaffChat'){if($('staffChatSend').disabled)return false;if(staffInput.value.trim()||staffAttachmentInput.files.length)return confirm('入力中のメッセージと添付を破棄しますか？');}
   if(route==='sideVisitorPersonalChat')return adminVisitorDirectChat.canNavigate();
   return true;
 },
 restore:async(route,s)=>{
   window.LinkBaseRightPaneNavigation?.setOpen(!!s.rightOpen);
   if(memoOverlay.classList.contains('open')&&route!=='sideMemos')closeIntegratedMemos();
   if(route==='sideStaffChat'){if(!$('staffChatOverlay').classList.contains('open'))$('sideStaffChat').click();if(s.staffRoom!==staffActiveRoom)showStaffTalk(s.staffRoom,s.staffName||'',true);return;}
   if(route==='sideVisitorPersonalChat'){if(!document.querySelector('#finderWindow .visitor-dm-main[open]'))$('sideVisitorPersonalChat').click();if(adminVisitorDirectChat.navigationState().target!==s.dmTarget)adminVisitorDirectChat.open(s.dmTarget||'',s.dmName||'');return;}
   if(route==='downtimeDetail'){
     let log=downtimeUsersToken===adminSession.getItem(ADMIN_TOKEN_KEY)?downtimeUsers.find(x=>x.browserId===s.downtimeTarget):null;
     if(!log){await $('sideVisitorDowntime').onclick({currentTarget:$('sideVisitorDowntime')});log=downtimeUsersToken===adminSession.getItem(ADMIN_TOKEN_KEY)?downtimeUsers.find(x=>x.browserId===s.downtimeTarget):null;}
     if(log)await openDowntimeSettings(log);return;
   }
   if(route==='sideVisitorDowntime'){
     if(downtimeUsersToken===adminSession.getItem(ADMIN_TOKEN_KEY)){downtimePeople.showModal();$('downtimeSearch').value=s.downtimeQuery||'';paintDowntimeUsers();}
     else{await $('sideVisitorDowntime').onclick({currentTarget:$('sideVisitorDowntime')});$('downtimeSearch').value=s.downtimeQuery||'';paintDowntimeUsers();}return;
   }
   if(route!=='list'){
     if(route==='sideClickLogs'){activeHistory=null;$('sideClickLogs').click();return;}
     $(route)?.click();
     if(route==='sideVisitorDirectory'){$('visitorDirectorySearch').value=s.directoryQuery||'';if($('visitorDirectoryState'))$('visitorDirectoryState').value=s.directoryMode||'';visitorDirectoryPage=s.directoryPage||0;filterVisitorDirectory(false);}
     return;
   }
   document.querySelector('[data-view="'+(s.view||'all')+'"]')?.click();
   state.view=s.view||'all';state.category=s.category||'';state.query=s.query||'';$('search').value=state.query;
   updateSidebar();$('viewTitle').textContent=state.category|| (state.view==='recent'?'最近追加された項目':state.view==='official'?'公式リンク':'My Desktop');render();
 }
});

window.setupRightSidebarUsage?.({getToken:()=>adminSession.getItem(ADMIN_TOKEN_KEY)||'',send:(records,token)=>serverCall('recordRightSidebarUsage',records,token)});

})();


