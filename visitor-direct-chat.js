(() => {
  // Administrator-only view of the existing authenticated click history.
  // One request at a time, only for the visible conversation; no visitor polling.
  function createClickActivity(panel, thread, layout) {
    const box = document.createElement('section');
    box.className = 'visitor-dm-clicks';
    box.hidden = true;
    box.setAttribute('aria-label', '相手のクリック状況');
    box.innerHTML = '<div class="visitor-dm-clicks-heading"><strong>クリック状況</strong><button type="button" class="btn" data-click-pause>自動更新を停止</button></div>' +
      '<p class="visitor-dm-clicks-latest" data-click-latest aria-live="polite" aria-atomic="true"></p>' +
      '<p class="visitor-dm-clicks-status" data-click-status role="status"></p>' +
      '<details><summary>直近の履歴（最大10件）</summary><p class="visitor-dm-clicks-hint">LINK BASEのリンク集で開いたリンクです。表示中は5秒ごとに更新します。</p><ol data-click-list></ol></details>';
    thread.before(box);
    const latest = box.querySelector('[data-click-latest]');
    const status = box.querySelector('[data-click-status]');
    const list = box.querySelector('[data-click-list]');
    const pause = box.querySelector('[data-click-pause]');
    const date = new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false});
    let browser = '', session = '', revision = 0, pending = false, timer = null;
    let paused = false, suspended = false, signature = '', failures = 0, checked = '';
    const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
    const visible = () => panel.open && !panel.hidden && (!layout.main || panel.classList.contains('open')) && !document.hidden;
    const eligible = () => browser && session && session === layout.getSession() && visible() && !paused && !suspended;
    function cancelTimer() { clearTimeout(timer); timer = null; }
    function clearRows() { signature = ''; checked = ''; latest.replaceChildren(); list.replaceChildren(); }
    function describe() {
      setText(status, !session ? '管理者ログインが必要です。' : paused ? '自動更新を停止中' :
        checked ? '自動更新中 · 5秒間隔（日本時間）' : 'クリック履歴を確認中…');
    }
    function link(item) {
      let url;
      try { const parsed = new URL(item.url); if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) url = parsed.href; } catch (_) {}
      const node = document.createElement(url ? 'a' : 'span');
      node.textContent = item.title || item.url || '名称未登録';
      if (url) { node.href = url; node.target = '_blank'; node.rel = 'noopener noreferrer'; }
      return node;
    }
    function timing(item) {
      const node = document.createElement('time');
      const value = new Date(item.clickedAt);
      node.dateTime = value.toISOString();
      node.textContent = date.format(value);
      return node;
    }
    function render(result) {
      if (result?.pageSize !== 50 || !Array.isArray(result.logs) || result.logs.some(item =>
        !item || (item.browserId !== browser && !(result.members?.includes(browser)&&result.members.includes(item.browserId))) || typeof item.id !== 'string' ||
        typeof item.title !== 'string' || typeof item.url !== 'string' ||
        typeof item.clickedAt !== 'string' || !Number.isFinite(Date.parse(item.clickedAt)))) {
        throw new Error('クリック履歴の形式を確認できません。');
      }
      const seen = new Set();
      const items = result.logs.filter(item => { if (seen.has(item.id)) return false; seen.add(item.id); return true; })
        .sort((a,b) => Date.parse(b.clickedAt) - Date.parse(a.clickedAt)).slice(0,10);
      const next = JSON.stringify(items.map(({id,title,url,clickedAt}) => [id,title,url,clickedAt]));
      if (signature === next) return;
      signature = next;
      latest.replaceChildren();
      if (items.length) latest.append(link(items[0]), timing(items[0]));
      else latest.textContent = 'クリック履歴はまだありません。';
      list.replaceChildren(...items.map(item => {
        const row = document.createElement('li');
        row.append(link(item), timing(item));
        return row;
      }));
    }
    async function refresh() {
      cancelTimer();
      if (session !== (layout.getSession() || '')) {
        revision++; session = layout.getSession() || ''; clearRows(); describe();
      }
      if (pending || !eligible()) return;
      pending = true;
      const own = revision, target = browser, token = session;
      try {
        const result = await layout.loadClickActivity(target);
        if (own !== revision || token !== layout.getSession() || !eligible()) return;
        render(result);
        failures = 0;
        checked = date.format(new Date());
        describe();
      } catch (_) {
        if (own === revision && eligible()) {
          failures++;
          setText(status, 'クリック履歴を更新できません。再試行します。' + (checked ? ' 最終確認 ' + checked : ''));
        }
      } finally {
        pending = false;
        if (eligible()) timer = setTimeout(refresh, own !== revision ? 0 : Math.min(30000, 5000 * 2 ** Math.min(failures,3)));
      }
    }
    function sync() {
      cancelTimer();
      const token = layout.getSession() || '';
      if (token !== session) { revision++; session = token; clearRows(); describe(); }
      if (eligible()) void refresh();
    }
    pause.addEventListener('click', () => {
      paused = !paused;
      revision++;
      setText(pause, paused ? '自動更新を再開' : '自動更新を停止');
      describe(); sync();
    });
    document.addEventListener('visibilitychange', () => { revision++; sync(); });
    window.addEventListener('pagehide', () => { suspended = true; revision++; cancelTimer(); });
    window.addEventListener('pageshow', () => { suspended = false; sync(); });
    let observedVisible = visible();
    new MutationObserver(() => {
      const next = visible();
      if (next === observedVisible) return;
      observedVisible = next;
      if (!next) {
        revision++; cancelTimer();
      } else sync();
    }).observe(panel, {attributes:true, attributeFilter:['open','hidden','class']});
    return {
      open(id) {
        cancelTimer(); revision++;
        browser = typeof id === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(id) ? id : '';
        session = layout.getSession() || ''; paused = false; failures = 0;
        clearRows(); box.hidden = !browser; box.querySelector('details').open = false;
        setText(pause, '自動更新を停止'); describe(); sync();
      },
      close() { cancelTimer(); revision++; browser = ''; clearRows(); box.hidden = true; }
    };
  }
  window.createPresenceMenu = (prefix, makeShortcut) => {
    const panel = document.getElementById(prefix+'PresencePanel');
    const button = document.getElementById(prefix+'OnlineCount');
    function positionPanel() {
      if (!panel.hidePopover || !panel.matches(':popover-open')) return;
      const rect = button.getBoundingClientRect();
      panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8)) + 'px';
      panel.style.top = (rect.bottom + 8) + 'px';
      panel.style.maxHeight = Math.max(0, innerHeight - rect.bottom - 20) + 'px';
    }
    panel.addEventListener('toggle', positionPanel);
    window.addEventListener('resize', positionPanel);
    document.addEventListener('scroll', positionPanel, true);

    return result => {
      const list = document.getElementById(prefix+'PresenceList');
      list.classList.toggle('has-people', !!(result?.people?.length || result?.logs?.length));
      if (makeShortcut && result?.logs) {
        const key = JSON.stringify(result.logs);
        if (list.dataset.names !== key) {
          list.dataset.names = key;
          list.replaceChildren(...result.logs.map(log => {
            const row = document.createElement('li');
            const shortcut = makeShortcut(log);
            if (shortcut) row.append(shortcut);
            return row;
          }));
          if (!result.logs.length) list.textContent = 'オンラインの利用者はいません';
        }
        positionPanel();
        return;
      }
      const names = result?.people?.map(person => person.name + (person.self ? '（自分）' : ''))
        || ['一覧を取得できませんでした'];
      if (list.dataset.names !== JSON.stringify(names)) {
        list.dataset.names = JSON.stringify(names);
        list.replaceChildren(...names.map(name => {
          const item = document.createElement('li');
          item.textContent = name;
          return item;
        }));
      }
      positionPanel();
    };
  };
  window.createVisitorDirectChat = function (request, isAdmin, layout = {}) {
    const panel = document.createElement('dialog');
    panel.className = 'visitor-dm' + (layout.main ? ' visitor-dm-main click-log-panel chat-main-panel' : '');
    panel.setAttribute('aria-labelledby', 'visitorDmTitle');
    panel.innerHTML = `
      <header><h2 id="visitorDmTitle">個人トーク</h2><button type="button" class="btn" data-close>閉じる</button></header>
      <button type="button" class="btn" data-back hidden>トーク一覧に戻る</button>
      <div class="visitor-dm-list" data-rooms hidden></div>
      <div class="visitor-dm-thread" data-thread hidden>
        <button type="button" class="btn" data-older hidden>以前のメッセージを表示</button>
        <div data-messages></div>
      </div>
      <form data-form hidden>
        <textarea placeholder="メッセージを入力…" aria-label="メッセージ" maxlength="1000" rows="2"></textarea>
        <button type="submit" class="btn primary">送信</button>
      </form>
      <p data-status role="status"></p>`;
    (layout.main ? layout.container : document.body).append(panel);
    const find = selector => panel.querySelector(selector);
    const title = find('h2');
    const rooms = find('[data-rooms]');
    const thread = find('[data-thread]');
    const history = find('[data-messages]');
    const older = find('[data-older]');
    const form = find('form');
    const input = find('textarea');
    const send = form.querySelector('button[type=submit]');
    const status = find('[data-status]');
    const back = find('[data-back]');
    // Only the administrator instance supplies this callback.
    const profileHost=isAdmin&&typeof layout.createProfileShortcut==='function'?document.createElement('div'):null;
    if(profileHost){profileHost.className='visitor-dm-profile-host';profileHost.hidden=true;title.after(profileHost);}
    const names = new Map();
    function resolveBrowserName(id) {
      return names.get(id) || layout.resolveName?.(id) || '';
    }
    function setBrowserName(id, name) {
      if (typeof id !== 'string' || typeof name !== 'string') return;
      if (name) names.set(id, name); else names.delete(id);
      renderedRooms = '';
      if (isAdmin && browser === id) title.textContent = (resolveBrowserName(id) || id) + 'とのトーク';
    }
    const clickActivity = isAdmin && typeof layout.loadClickActivity === 'function' &&
      typeof layout.getSession === 'function' ? createClickActivity(panel, thread, layout) : null;
    let browser = null;
    let generation = 0;
    let polling = false;
    let nextCursor = null;
    let oldMessages = [];
    let latestMessages = [];
    let rendered = '';
    let renderedRooms = '';
    let sending = false;
    const mergeBar=isAdmin&&!layout.review?document.createElement('div'):null;
    const picked=new Map();
    let choosing=false;
    function paintSelection(){
      if(!mergeBar)return;
      const count=[...picked.values()].flat().length;
      const apply=mergeBar.querySelector('[data-merge]');
      apply.disabled=sending||(choosing&&picked.size<2);
      apply.textContent=sending?'更新中…':choosing?'結合（'+count+'/5）':'結合';
      mergeBar.querySelector('[data-cancel]').hidden=!choosing;
      mergeBar.querySelector('[data-cancel]').disabled=sending;
      mergeBar.querySelector('span').textContent=choosing?'同じ利用者を選択 • 最初のトークが代表になります':'';
      rooms.classList.toggle('dm-choosing',choosing);
      for(const button of rooms.querySelectorAll('[data-room-id]')){
        const id=button.dataset.roomId,selected=picked.has(id);
        if(choosing)button.setAttribute('aria-pressed',String(selected));
        else button.removeAttribute('aria-pressed');
        button.disabled=choosing&&(sending||(!selected&&count+Number(button.dataset.size)>5));
        button.querySelector('small').textContent=(choosing?(selected?'✓ '+([...picked.keys()][0]===id?'代表 • ':'選択中 • '):'○ '):'')+button.dataset.ids;
      }
    }
    function resetMerge(){
      choosing=false;picked.clear();paintSelection();
    }
    if(mergeBar){
      mergeBar.className='dm-merge-bar';mergeBar.hidden=true;
      mergeBar.innerHTML='<span aria-live="polite"></span><button type="button" class="btn" data-cancel hidden>キャンセル</button><button type="button" class="btn primary" data-merge>結合</button>';
      rooms.before(mergeBar);
      mergeBar.querySelector('[data-cancel]').onclick=()=>{resetMerge();void refresh();};
      mergeBar.querySelector('[data-merge]').onclick=async()=>{
        if(!choosing){choosing=true;paintSelection();return;}
        if(sending||picked.size<2)return;
        const groups=[...picked.values()];
        const ids=groups.flat();
        const notice=[
          '同じ人のブラウザとして結合します。',
          '違う人同士のブラウザを結合させるのは利用者に迷惑です。',
          '',
          '以下の利用者'+ids.length+'名を結合させます。',
          '利用者ID',
          ...ids.map((id,i)=>id+(i===0?'（代表）':'')),
          '',
          '全ブラウザで過去と今後の個人トークと添付を共有し、管理画面の履歴をまとめます。解除しても閲覧済みの内容や保存済みの添付は回収できません。'
        ].join('\n');
        if(!confirm(notice))return;
        await changeGroup({operation:'merge',groups},'結合');
      };
    }
    async function changeGroup(params,label){
      if(sending)return;
      const current=generation;
      sending=true;paintSelection();
      rooms.inert=true;
      try{
        const result=await request(params);
        if(!result?.ok)throw Error(label+'を確認できません。');
        if(current===generation){renderedRooms='';sendError='';rooms.replaceChildren();}
      }catch(e){if(current===generation)sendError=e.message||label+'に失敗しました。';}
      finally{
        rooms.inert=false;sending=false;resetMerge();
        if(current===generation&&panel.open){status.textContent=sendError||label+'しました。';void refresh();}
      }
    }
    function splitButton(members){
      const split=document.createElement('button');
      split.type='button';split.className='btn dm-split';split.textContent='結合を解除';
      split.onclick=()=>{
        if(sending||choosing)return;
        const notice=[
          '以下の'+members.length+'件すべての結合を解除しますか？',
          '利用者ID',...members.map((id,i)=>id+(i===0?'（代表）':'')),'',
          '個人トークと利用者履歴を保存先のIDごとに分けます。代表IDに保存された投稿は代表側に残ります。',
          '閲覧済みの内容や保存済みの添付は回収できません。'
        ].join('\n');
        if(confirm(notice))void changeGroup({operation:'split',members},'結合を解除');
      };
      return split;
    }
    let sendError = '';
    let replyTo = null;
    let manualReply = null;
    let selectedFile = null;
    let uploadId = null;
    let sendId = null;
    let sendSignature = '';
    let route=null, active=false;
    const switchRoom=document.createElement('button');
    switchRoom.type='button';switchRoom.className='btn';switchRoom.hidden=true;
    if(layout.review){
      back.after(switchRoom);
      switchRoom.onclick=async()=>{
        if(sending||route===null||!browser||!confirm((resolveBrowserName(browser)||browser)+' のシークレットチャットを'+(active?'オフ':'オン')+'にしますか？'))return;
        const current=generation;
        switchRoom.disabled=true;
        try{
          await request({operation:'toggle',browser,enabled:!active,route});
          if(current===generation)open(browser);
        }catch(e){if(current===generation)status.textContent=e.message;}
        finally{switchRoom.disabled=false;}
      };
    }
    const mediaUrls = new Map();
    const replyStatus = document.createElement('p');
    replyStatus.className = 'visitor-dm-reply-context';
    replyStatus.setAttribute('role', 'status');
    replyStatus.hidden = true;
    form.before(replyStatus);
    const presence = document.createElement('p');
    presence.className = 'visitor-dm-presence';
    presence.setAttribute('role', 'status');
    form.before(presence);
    const tools = document.createElement('div');
    tools.className = 'visitor-dm-compose-tools';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.docx,.xlsx,.pptx,.mp4,.mov,.webm,.m4v,.html,.htm,.zip,application/zip,application/x-zip-compressed';
    fileInput.hidden = true;
    const chooseFile = document.createElement('button');
    chooseFile.type = 'button'; chooseFile.className = 'btn'; chooseFile.textContent = '📎 ファイルを添付';
    const photoInput = document.createElement('input');
    photoInput.type = 'file'; photoInput.accept = 'image/*'; photoInput.hidden = true;
    const choosePhoto = document.createElement('button');
    choosePhoto.type = 'button'; choosePhoto.className = 'btn'; choosePhoto.textContent = '写真を添付';
    const fileLabel = document.createElement('span');
    const clearFile = document.createElement('button');
    clearFile.type = 'button'; clearFile.className = 'btn'; clearFile.textContent = '添付を解除'; clearFile.hidden = true;
    const cancelReply = document.createElement('button');
    cancelReply.type = 'button'; cancelReply.className = 'btn'; cancelReply.textContent = '返信を解除'; cancelReply.hidden = true;
    tools.append(chooseFile,choosePhoto,fileInput,photoInput,fileLabel,clearFile,cancelReply);
    form.prepend(tools);
    // Keep the submit reference independent of attachment and reply buttons.
    function selectFile(file) {
      if (sending || !file) return;
      if (!file.size || file.size > 40 * 1024 * 1024) { status.textContent = '添付は40 MiB以内にしてください。'; return; }
      selectedFile = file; uploadId = crypto.randomUUID(); sendId = null;
      fileLabel.textContent = file.name + '（' + (file.size / 1024 / 1024).toFixed(1) + ' MiB）';
      clearFile.hidden = false;
    }
    chooseFile.addEventListener('click', () => fileInput.click());
    choosePhoto.addEventListener('click', () => photoInput.click());
    fileInput.addEventListener('change', () => selectFile(fileInput.files[0]));
    photoInput.addEventListener('change', () => selectFile(photoInput.files[0]));
    clearFile.addEventListener('click', () => { if (!sending) clearAttachment(); });
    function clearAttachment() {
      selectedFile = null; uploadId = null; fileLabel.textContent = '';
      fileInput.value = ''; photoInput.value = ''; clearFile.hidden = true;
    }
    cancelReply.addEventListener('click', () => { if (!sending) { manualReply = null; rendered = ''; render(true); } });
    async function updatePresence() {
      if (!panel.open || browser === null || document.hidden) return;
      const current = generation;
      try {
        const result = await request({operation:'presence',browser});
        if (typeof result.online !== 'boolean') throw new Error('状態を取得できません');
        if (panel.open && current === generation) {
          presence.dataset.state = result.online ? 'online' : 'offline';
          presence.textContent = result.online ? '● 相手はオンラインです' : '相手はオフラインです';
        }
      } catch (_) { if (panel.open && current === generation) { presence.dataset.state = 'unknown'; presence.textContent = '接続状況を確認できません'; } }
    }
    function asBase64(blob) {
      return new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('ファイルを読み込めません。'));
        reader.readAsDataURL(blob);
      });
    }
    async function attachmentUrl(item, targetBrowser) {
      if (mediaUrls.has(item.id)) return mediaUrls.get(item.id);
      const current = generation;
      const parts = [];
      let offset = 0;
      do {
        const response = await request({operation:'attachment',browser:targetBrowser,message_id:item.id,offset});
        if (!Number.isSafeInteger(response.nextOffset)||!(response.nextOffset > offset) || response.nextOffset > item.attachment.size || response.size !== item.attachment.size) throw new Error('添付の取得位置を確認できません。');
        if (current !== generation || !panel.open) throw new Error('添付の取得を中止しました。');
        const binary = atob(response.base64);
        if(binary.length!==response.nextOffset-offset)throw new Error('添付ファイルの分割サイズが一致しません。');
        parts.push(Uint8Array.from(binary, c => c.charCodeAt(0)));
        offset = response.nextOffset;
      } while (offset < item.attachment.size);
      const url = URL.createObjectURL(new Blob(parts,{type:window.LinkBaseChatHtml.isHtml(item.attachment)?'application/octet-stream':item.attachment.mime}));
      mediaUrls.set(item.id,url);
      return url;
    }




    let readTimer = null;
    let markingRead = false;
    const visibleMessages = new Set();
    const readObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const id = entry.target.dataset.messageId;
        if (entry.isIntersecting) visibleMessages.add(id);
        else visibleMessages.delete(id);
      });
      scheduleRead();
    }, {root:thread, threshold:0});
    function scheduleRead() {
      clearTimeout(readTimer);
      readTimer = setTimeout(() => { void markVisibleRead(); }, 250);
    }
    async function markVisibleRead() {
      if (!panel.open || browser === null || document.hidden || markingRead || !panel.getClientRects().length) return;
      const bounds = thread.getBoundingClientRect();
      const incoming = new Map([...oldMessages,...latestMessages].filter(item => !item.own && !item.readByMe).map(item => [item.id,item]));
      const ids = [...history.querySelectorAll('[data-message-id]')].filter(card => {
        const rect = card.getBoundingClientRect();
        return visibleMessages.has(card.dataset.messageId) && incoming.has(card.dataset.messageId) &&
          rect.bottom > Math.max(bounds.top,0) && rect.top < Math.min(bounds.bottom,innerHeight) &&
          rect.right > Math.max(bounds.left,0) && rect.left < Math.min(bounds.right,innerWidth);
      }).map(card => card.dataset.messageId).slice(0,100);
      if (!ids.length) return;
      const current = generation, target = browser;
      markingRead = true;
      try {
        const result = await request({operation:'markRead',browser:target,message_ids:ids});
        if (!panel.open || current !== generation) return;
        const saved = new Set(result.ids || []);
        const update = item => saved.has(item.id) ? {...item,readByMe:true} : item;
        oldMessages = oldMessages.map(update);
        latestMessages = latestMessages.map(update);
      } catch (_) {
        // Retry visible messages on the next poll without changing their state.
      } finally { markingRead = false; }
    }
    thread.addEventListener('scroll', scheduleRead, {passive:true});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRead(); });
    window.addEventListener('resize', scheduleRead);

    function prepareRequiredReply(messages) {
      const pending = isAdmin ? [] : messages.filter(item => !item.own && item.replyRequired);
      const target = pending[0];
      replyTo = target ? target.id : manualReply?.id || null;
      replyStatus.hidden = !target && !manualReply;
      cancelReply.hidden = !!target || !manualReply;
      replyStatus.textContent = target
        ? '返信が必要です（残り' + pending.length + '件）。下に入力して「返信を送信」を押してください。\n返信先：' + target.message
        : manualReply ? '返信先：' + manualReply.message : '';
      input.placeholder = target ? '上のメッセージへの返信を入力…' : 'メッセージを入力…';
      send.textContent = target ? '返信を送信' : '送信';
    }

    function render(keepScroll = false) {
      const messages = [...oldMessages, ...latestMessages];
      prepareRequiredReply(latestMessages);
      const key = JSON.stringify([messages,replyTo]);
      if (rendered === key) return;
      rendered = key;
      const previousHeight = thread.scrollHeight;
      const atBottom = previousHeight - thread.scrollTop - thread.clientHeight < 80;
      const existingCards = new Map(Array.from(history.querySelectorAll('[data-message-id]'), card => [card.dataset.messageId,card]));
      const seen = new Set();
      readObserver.disconnect();
      visibleMessages.clear();
      const cards = messages.flatMap(item => {
        if (seen.has(item.id)) return [];
        seen.add(item.id);
        const contentKey = JSON.stringify([item.id,item.author,item.message,item.createdAt,item.own,item.attachment,item.replyTo,
          messages.find(message => message.id === item.replyTo)?.message]);
        const existing = existingCards.get(item.id);
        if (existing?.dataset.contentKey === contentKey) return [existing];
        const card = document.createElement('article');
        card.dataset.contentKey = contentKey;
        card.className = 'visitor-dm-message' + (item.own ? ' own' : '');
        card.dataset.messageId = item.id;
        const body = document.createElement('div');
        window.LinkBaseChatLinks.render(body,item.message);
        const time = document.createElement('time');
        const date = new Date(item.createdAt);
        if (Number.isFinite(date.getTime())) {
          time.dateTime = date.toISOString();
          time.textContent = date.toLocaleString('ja-JP', {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        }
        if (item.replyTo) {
          const quote = document.createElement('blockquote');
          quote.className = 'visitor-dm-quote';
          const original = messages.find(message => message.id === item.replyTo);
          window.LinkBaseChatLinks.render(quote,original ? original.message || original.attachment?.name || '添付ファイル' : '以前のメッセージへの返信');
          card.append(quote);
        }
        body.className = 'visitor-dm-body';
        card.append(body, time);
        if (item.attachment) {
          const attachment = document.createElement('button');
          attachment.type = 'button'; attachment.className = 'btn visitor-dm-attachment';
          attachment.textContent = '📎 ' + item.attachment.name + '（' + (item.attachment.size / 1048576).toFixed(1) + ' MiB）';
          const media = document.createElement('div');
          const targetBrowser = browser;
          const current = generation;
          attachment.addEventListener('click', async () => {
            attachment.disabled = true;
            try {
              const url = await attachmentUrl(item, targetBrowser);
              if (current !== generation || !panel.open) return;
              const download = document.createElement('a');
              download.href = url; download.download = item.attachment.name;
              download.textContent = 'ダウンロード'; download.className = 'btn';
              const content = [];
              if (/^image\//.test(item.attachment.mime)) {
                const image = document.createElement('img'); image.src = url; image.alt = item.attachment.name; content.push(image);
              } else if (/^video\//.test(item.attachment.mime)) {
                const video = document.createElement('video'); video.src = url; video.controls = true; video.playsInline = true; content.push(video);
              }
              if(window.LinkBaseChatHtml.isHtml(item.attachment))content.push(window.LinkBaseChatHtml.createButton(item.attachment.name,async()=>{const response=await fetch(url);if(current!==generation||!panel.open)return null;if(item.attachment.size>2*1024*1024)throw new Error('2 MiBを超えるHTMLはダウンロードしてください。');return window.LinkBaseChatHtml.decodeBytes(new Uint8Array(await response.arrayBuffer()));}));
              media.replaceChildren(...content, download);
            } catch (error) { if (current === generation) status.textContent = error.message; }
            finally { attachment.disabled = false; }
          });
          card.append(attachment,media);
        }
        const actions = document.createElement('details');
        actions.className = 'visitor-dm-actions';
        const menu = document.createElement('summary');
        menu.textContent = '…'; menu.setAttribute('aria-label', 'メッセージの操作');
        const reply = document.createElement('button');
        reply.type = 'button'; reply.className = 'btn'; reply.textContent = '返信';
        reply.addEventListener('click', () => {
          if (sending) return;
          manualReply = {id:item.id,message:item.message || item.attachment?.name || '添付ファイル'};
          rendered = ''; render(true); input.focus();
        });
        actions.append(menu,reply);
        if (isAdmin && item.own && !layout.review) {
          const remove = document.createElement('button');
          remove.type = 'button'; remove.className = 'btn danger'; remove.textContent = '送信取消';
          remove.addEventListener('click', async () => {
            if (!confirm('このメッセージの送信を取り消しますか？')) return;
            remove.disabled = true;
            const current = generation;
            try {
              await request({operation:'delete',browser,message_id:item.id});
              if (current !== generation) return;
              oldMessages = oldMessages.filter(message => message.id !== item.id);
              if (manualReply?.id === item.id) manualReply = null;
              rendered = ''; await refresh();
            } catch (error) { if (current === generation) status.textContent = error.message; }
            finally { remove.disabled = false; }
          });
          actions.append(remove);
        }
        card.append(actions);
        if (item.own) {
          const receipt = document.createElement('span');
          receipt.className = 'visitor-dm-read-receipt';
          receipt.textContent = item.readByPeer ? '既読' : '未読';
          receipt.classList.toggle('is-read', !!item.readByPeer);
          card.append(receipt);
        }
        if (isAdmin && item.own && !layout.review) {
          const toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'btn visitor-dm-require-action';
          toggle.dataset.required = String(!!item.replyRequired);
          const required = !!item.replyRequired;
          toggle.textContent = required ? '返信必須を解除' : '返信必須にする';
          toggle.addEventListener('click', async () => {
            const current = generation;
            toggle.disabled = true;
            try {
              await request({operation:'requireReply',browser,message_id:item.id,required:toggle.dataset.required !== 'true'});
              if (current !== generation) return;
              await refresh();
            } catch (error) {
              if (current === generation) status.textContent = error.message;
            } finally { toggle.disabled = false; }
          });
          actions.append(toggle);
        }
        if (!isAdmin && item.replyRequired) {
          const badge = document.createElement('p');
          badge.textContent = item.id === replyTo ? 'このメッセージへの返信を入力してください' : '返信待ち';
          badge.className = 'visitor-dm-required-badge';
          card.append(badge);
        }
        return [card];
      });
      const retained = new Set(cards);
      Array.from(history.children).forEach(card => { if (!retained.has(card)) card.remove(); });
      if (cards.length && !history.children.length) history.textContent = '';
      cards.forEach((card,index) => {
        // Preserve the DOM nodes holding open menus, previews and playing media.
        if (history.children[index] !== card) history.insertBefore(card,history.children[index] || null);
        const item = messages.find(message => message.id === card.dataset.messageId);
        const receipt = card.querySelector('.visitor-dm-read-receipt');
        if (receipt) {
          receipt.textContent = item.readByPeer ? '既読' : '未読';
          receipt.classList.toggle('is-read', !!item.readByPeer);
        }
        const toggle = card.querySelector('.visitor-dm-require-action');
        if (toggle) {
          toggle.dataset.required = String(!!item.replyRequired);
          toggle.textContent = item.replyRequired ? '返信必須を解除' : '返信必須にする';
        }
        let badge = card.querySelector('.visitor-dm-required-badge');
        if (!isAdmin && item.replyRequired) {
          if (!badge) { badge = document.createElement('p'); badge.className = 'visitor-dm-required-badge'; card.append(badge); }
          badge.textContent = item.id === replyTo ? 'このメッセージへの返信を入力してください' : '返信待ち';
        } else if (badge) badge.remove();
      });
      cards.forEach(card => readObserver.observe(card));
      scheduleRead();
      if (!cards.length) history.textContent = 'メッセージはまだありません。';
      if (keepScroll) thread.scrollTop += thread.scrollHeight - previousHeight;
      else if (atBottom) thread.scrollTop = thread.scrollHeight;
    }


    function visibleReceiptIds() {
      const bounds = thread.getBoundingClientRect();
      return [...history.querySelectorAll('[data-message-id]')].filter(card => {
        const rect = card.getBoundingClientRect();
        return rect.bottom > Math.max(bounds.top,0) && rect.top < Math.min(bounds.bottom,innerHeight);
      }).map(card => card.dataset.messageId).slice(0,100);
    }

    async function refresh() {
      if (!panel.open || polling || document.hidden) return;
      const current = generation;
      polling = true;
      try {
        if (!panel.open || current !== generation) return;
        if (browser === null) {
          if(choosing||sending)return;
          const response = await request({operation:'list'});
          if(choosing||sending)return;
          if (!panel.open || current !== generation) return;
          if(mergeBar)mergeBar.hidden=!response.canMerge;
          layout.onRooms?.(response);
          const roomKey = JSON.stringify(response.rooms);
          if (renderedRooms === roomKey) {
            status.textContent = sendError;
            return;
          }
          renderedRooms = roomKey;
          rooms.replaceChildren(...response.rooms.map(room => {
            const button = document.createElement('button');
            button.type = 'button';
            const name = document.createElement('strong');
            if (typeof room.browserName === 'string') {
              if (room.browserName) names.set(room.browserId, room.browserName);
              else names.delete(room.browserId);
            }
            name.textContent = (resolveBrowserName(room.browserId) || room.browserId) + 'とのトーク';
            const description = document.createElement('span');
            description.textContent = room.lastMessage;
            button.append(name, description);
            const group=room.members||[room.browserId];
            if(mergeBar&&response.canMerge){
              const ids=document.createElement('small');
              ids.textContent=button.dataset.ids=(group.length>1?group.length+'件結合 • ':'')+group.join(' / ');
              button.dataset.roomId=room.browserId;
              button.dataset.size=group.length;
              button.append(ids);
            }
            button.addEventListener('click', () => {
              if(!choosing)return open(room.browserId,resolveBrowserName(room.browserId));
              if(!picked.delete(room.browserId))picked.set(room.browserId,group);
              paintSelection();
            });
            const split=mergeBar&&response.canMerge&&group.length>1?splitButton(group):null;
            const shortcut=profileHost&&layout.createProfileShortcut(room.browserId,()=>panel.open&&browser===null&&generation===current&&rooms.contains(button),message=>{status.textContent=message;});
            if(!shortcut&&!split)return button;
            const row=document.createElement('div');row.className='visitor-dm-room-row';
            button.classList.add('visitor-dm-room-open');row.append(button);
            if(shortcut)row.append(shortcut);
            if(split)row.append(split);
            return row;
          }));
          if(layout.review&&!response.rooms.length)rooms.textContent='利用者がいません。';
          else if (!response.rooms.length) rooms.textContent = 'クリック履歴の「個人トーク」から相手を選べます。';
        } else {
          const response = await request({operation:'read',browser,receipt_ids:visibleReceiptIds()});
          if (!panel.open || current !== generation) return;
          if (isAdmin && typeof response.browserName === 'string') {
            if (response.browserName) names.set(browser, response.browserName);
            else names.delete(browser);
            title.textContent = (resolveBrowserName(browser) || browser) + 'とのトーク';
          }
          const destination=response.route||'';
          if(route!==null && destination!==route){
            if(sending)return;
            open(browser);
            status.textContent='送信先が変わったため下書きを消去しました。';
            return;
          }
          route=destination;
          active=!!response.active;
          chooseFile.hidden=choosePhoto.hidden=presence.hidden=!!response.restricted||!!layout.review;
          if(layout.review){
            switchRoom.hidden=false;
            switchRoom.textContent=active?'シークレットチャットをオフにする':'シークレットチャットをオンにする';
            form.hidden=!active;
          }else if(!isAdmin){
            title.textContent=response.restricted?'送信先 · 最高管理者のみ（テキスト専用）':'管理者との個人トーク';
            form.hidden=false;
          }
          const requiredIds = new Set(response.requiredReplyIds || []);
          const receipts = new Map((response.receipts || []).map(item => [item.id,item]));
          oldMessages = oldMessages.map(item => ({...item, ...receipts.get(item.id), replyRequired:requiredIds.has(item.id)}));
          latestMessages = response.messages;

          layout.onGate?.(!!response.replyRequired);
          if (!document.hidden) layout.onRead?.(latestMessages);
          if (!oldMessages.length) nextCursor = response.nextCursor;
          older.hidden = !nextCursor;
          render();
          scheduleRead();
        }
        if (!sending) status.textContent = sendError;
      } catch (error) {
        if (current === generation && panel.open && !sending) status.textContent = error.message || '読み込みに失敗しました。';
      } finally {
        polling = false;
        if (current !== generation && panel.open) void refresh();
      }
    }

    function open(target = '', name = '') {
      if (sending) return;
      layout.onProfileContextChange?.();
      if (target && name) names.set(target, name);
      browser = isAdmin ? (target || null) : '';
      generation++;
      mediaUrls.forEach(url => URL.revokeObjectURL(url)); mediaUrls.clear();
      readObserver.disconnect(); visibleMessages.clear(); clearTimeout(readTimer);
      nextCursor = null;
      oldMessages = [];
      latestMessages = [];
      rendered = '';
      sendError = '';
      history.replaceChildren();
      input.value = '';
      replyTo = null; manualReply = null; sendId = null; clearAttachment(); replyStatus.textContent = ''; replyStatus.hidden = true;
      input.placeholder = 'メッセージを入力…'; send.textContent = '送信';
      const isList = browser === null;
      if(mergeBar){resetMerge();mergeBar.hidden=true;}
      if(profileHost){
        profileHost.replaceChildren();profileHost.hidden=true;
        if(!isList){const targetId=browser,current=generation;
          const shortcut=layout.createProfileShortcut(targetId,()=>panel.open&&browser===targetId&&generation===current,message=>{status.textContent=message;});
          if(shortcut){profileHost.append(shortcut);profileHost.hidden=false;}
        }
        renderedRooms='';if(isList)rooms.replaceChildren();
      }
      presence.hidden = isList;
      presence.dataset.state = 'checking';
      presence.textContent = '接続状況を確認中…';
      title.textContent = isList ? '利用者との個人トーク' :
        isAdmin ? (resolveBrowserName(browser) ? resolveBrowserName(browser) + 'とのトーク' : '名前を確認中…') : '管理者との個人トーク';
      if(layout.review&&isList){title.textContent='シークレットチャット';renderedRooms='';rooms.replaceChildren();}
      rooms.hidden = !isList;
      back.hidden = !isAdmin || isList;
      thread.hidden = isList;
      route=null;switchRoom.hidden=true;
      form.hidden = isList || !isAdmin || !!layout.review;
      older.hidden = true;
      status.textContent = '読み込み中…';
      if (!panel.open) { if (layout.main) { layout.onOpen?.(panel); panel.show(); } else panel.showModal(); }
      clickActivity?.open(browser);
      document.dispatchEvent(new Event('lb:navigation-change'));
      // Each list/read response already includes the canonical browser name.
      void refresh(); void updatePresence();
    }

    find('[data-close]').addEventListener('click', () => {
      if (sending) return;
      if (isAdmin && browser !== null) { open(); return; }
      panel.close(); layout.onClose?.();
    });
    back.addEventListener('click', () => open());
    panel.addEventListener('close', () => { if(panel.open)return; layout.onProfileContextChange?.(); if(profileHost){profileHost.replaceChildren();profileHost.hidden=true;} clickActivity?.close(); mediaUrls.forEach(url => URL.revokeObjectURL(url)); mediaUrls.clear(); readObserver.disconnect(); visibleMessages.clear(); clearTimeout(readTimer); generation++; renderedRooms=''; history.replaceChildren(); rooms.replaceChildren(); input.value=''; });
    older.addEventListener('click', async () => {
      if (older.disabled || !nextCursor || browser === null) return;
      const current = generation;
      older.disabled = true;
      try {
        const response = await request({operation:'read',browser,before_cursor:nextCursor});
        if (current !== generation) return;
        if((response.route||'')!==route)return;
        oldMessages = [...response.messages,...oldMessages];
        nextCursor = response.nextCursor;
        older.hidden = !nextCursor;
        render(true);
      } catch (error) {
        if (current === generation) status.textContent = error.message || '読み込みに失敗しました。';
      } finally { older.disabled = false; }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const message = input.value.trim();
      if (form.hidden || sending || (!message && !selectedFile) || browser === null) return;
      const current = generation;
      sending = true;
      send.disabled = true;
      input.disabled = true; chooseFile.disabled = true; choosePhoto.disabled = true;
      sendError = '';
      status.textContent = '送信中…';
      try {
        if (selectedFile) {
          const file = selectedFile;
          const start = await request({operation:'uploadStart',browser,upload_id:uploadId,
            file:{name:file.name,mime:file.type,size:file.size}});
          if(current!==generation||!panel.open)return;
          if(!Number.isSafeInteger(start.offset)||start.offset<0||start.offset>file.size||!Number.isSafeInteger(start.chunkSize)||start.chunkSize<1||start.chunkSize>1024*1024)throw new Error('添付の転送開始位置または分割サイズが不正です。');
          let offset = start.offset;
          let retries = 0;
          while (offset < file.size) {
            status.textContent = '添付を送信中 ' + Math.floor(offset / file.size * 100) + '%';
            const encoded = await asBase64(file.slice(offset,Math.min(file.size,offset + start.chunkSize)));
            if(current!==generation||!panel.open)return;
            const result = await request({operation:'uploadChunk',browser,upload_id:uploadId,offset,base64:encoded});
            if (!Number.isSafeInteger(result.offset) || result.offset < offset || result.offset > file.size ||
                (result.offset === offset && ++retries > 2)) throw new Error('添付の転送が進みません。再送してください。');
            if (result.offset > offset) retries = 0;
            offset = result.offset;
          }
        }
        if(current!==generation||!panel.open)return;
        const signature = JSON.stringify([message,replyTo,uploadId]);
        if (sendId && signature !== sendSignature && selectedFile) throw new Error('送信確認が完了していません。元の本文と返信先で再送するか、添付を選び直してください。');
        if (!sendId || signature !== sendSignature) sendId = crypto.randomUUID();
        sendSignature = signature;
        await request({operation:'send',browser,route,message,message_id:sendId,reply_to:replyTo,upload_id:selectedFile ? uploadId : null});
        if (current !== generation) return;
        if (input.value.trim() === message) input.value = '';
        replyTo = null; manualReply = null; sendId = null; clearAttachment(); replyStatus.textContent = '';
        status.textContent = '';
      } catch (error) {
        if (current === generation) {
          sendError = '送信できませんでした：' + (error.message || '通信エラー');
          status.textContent = sendError;
        }
      } finally {
        sending = false;
        send.disabled = false; input.disabled = false; chooseFile.disabled = false; choosePhoto.disabled = false;
        if (current === generation) void refresh();
      }
    });
    setInterval(() => { if (panel.open) void refresh(); }, 5000);
    function refreshPresence() {
      if (document.hidden) return;
      if (panel.open && browser !== null) return updatePresence();
      return layout.refreshOnlineList?.();
    }
    setInterval(refreshPresence, 30000);
    window.addEventListener('pagehide', () => { mediaUrls.forEach(url => URL.revokeObjectURL(url)); mediaUrls.clear(); });
    return {open, refresh, refreshPresence, isListing:()=>panel.open&&browser===null, setBrowserName, navigationState:()=>({target:browser,name:browser?resolveBrowserName(browser):''}), canNavigate:()=>!sending&&(!input.value.trim()&&!selectedFile||window.confirm('入力中のメッセージを破棄しますか？')), close:() => { clickActivity?.close(); if (panel.open) panel.close(); }};
  };
})();

