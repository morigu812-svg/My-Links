(() => {
 'use strict';

 const gasUrl = 'https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';
 const chatTargets = ['visitor-direct', 'staff-group', 'staff-direct'];
 const broadcastTargetAllowed = target => target === 'non-chat' || chatTargets.includes(target);
 const chatSelector = '#chatOverlay, #staffChatOverlay, .visitor-dm';
 const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
 const emojiPattern = /^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)$/u;
 const refreshDelay = 20000;

 let current = null;
 let layer = null;
 let admin = null;
 let readPending = false;
 let version = 0;

 function chatScreen() {
  const host = document.querySelector('.visitor-dm[open]') || document.querySelector('#staffChatOverlay.open, #chatOverlay.open');
  if (!host) return { target: 'non-chat', host: document.body };
  const target = host.id === 'staffChatOverlay' ? host.dataset.emojiChat
   : host.id === 'chatOverlay' ? 'public-chat' : 'visitor-direct';
  return { target, host };
 }

 function syncLayer() {
  const { target, host } = chatScreen();
  const emoji = !document.hidden && !reducedMotion.matches && current?.enabled &&
   broadcastTargetAllowed(target) && current.target === target && emojiPattern.test(current.emoji) ? current.emoji : '';
  if (layer?.dataset.emoji === emoji && layer.parentNode === host) return;
  layer?.parentElement?.classList.remove('lb-emoji-broadcast-host');
  layer?.remove();
  layer = null;
  document.body.classList.toggle('lb-emoji-broadcast-active', !!emoji);
  if (!emoji) return;

  layer = document.createElement('div');
  layer.className = 'lb-emoji-broadcast';
  layer.toggleAttribute('data-chat', host !== document.body);
  if (host !== document.body && getComputedStyle(host).position === 'static') host.classList.add('lb-emoji-broadcast-host');
  layer.dataset.emoji = emoji;
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 20; i++) {
   const particle = document.createElement('span');
   const duration = 10 + Math.random() * 8;
   particle.textContent = emoji;
   particle.style.left = ((i + Math.random()) / 20 * 100) + '%';
   particle.style.fontSize = (15 + Math.random() * 10) + 'px';
   particle.style.animationDuration = duration + 's';
   particle.style.animationDelay = -Math.random() * duration + 's';
   particle.style.setProperty('--drift', (Math.random() * 72 - 36) + 'px');
   layer.append(particle);
  }
  host.prepend(layer);
 }

 function readBroadcast() {
  return new Promise((resolve, reject) => {
   const callback = 'linkBaseEmojiBroadcast_' + Date.now() + '_' + Math.random().toString(36).slice(2);
   const url = new URL(gasUrl);
   url.searchParams.set('mode', 'emojiBroadcast');
   url.searchParams.set('callback', callback);
   const script = document.createElement('script');
   const fail = () => {
    cleanup();
    reject(new Error('絵文字配信を取得できません。GAS の公開版を確認してください。'));
   };
   const timeout = setTimeout(fail, 10000);
   function cleanup() {
    clearTimeout(timeout);
    delete window[callback];
    script.onerror = script.onload = null;
    script.remove();
   }
   window[callback] = row => {
    if (!row || typeof row.enabled !== 'boolean' || typeof row.emoji !== 'string' || typeof row.target !== 'string') {
     fail();
     return;
    }
    cleanup();
    resolve(row);
   };
   script.onerror = script.onload = fail;
   script.src = url.href;
   document.head.append(script);
  });
 }

 async function refresh() {
  admin?.update();
  if (readPending || document.hidden || admin?.saving) return;
  const revision = version;
  readPending = true;
  try {
   const row = await readBroadcast();
   if (revision === version) {
    current = row;
    admin?.update();
    syncLayer();
   }
  } catch (error) {
   if (revision === version) {
    current = null;
    admin?.update(error.message);
    syncLayer();
   }
  } finally {
   readPending = false;
  }
 }

 window.setupLinkBaseEmojiBroadcast = ({ getToken, saveBroadcast }) => {
  const setup = () => {
   const dialog = document.getElementById('emojiBroadcastDialog');
   const trigger = document.getElementById('openEmojiBroadcast');
   const settings = document.getElementById('emojiBroadcastSettings');
   const emoji = document.getElementById('emojiBroadcastValue');
   const destinations = Array.from(settings.querySelectorAll('[name="emoji-broadcast-destination"]'));
   const chatField = document.getElementById('emojiBroadcastChatField');
   const chat = document.getElementById('emojiBroadcastChat');
   const isChat = () => destinations.some(option => option.value === 'chat' && option.checked);
   const syncDestination = () => { chatField.hidden = !isChat(); };
   const publish = document.getElementById('emojiBroadcastPublish');
   const stop = document.getElementById('emojiBroadcastStop');
   const status = document.getElementById('emojiBroadcastStatus');
   let dirty = false;
   let lastError = '';

   admin = {
    getToken,
    saving: false,
    update(error) {
     if (error !== undefined) lastError = error;
     const signedIn = !!getToken();
     settings.disabled = !signedIn || admin.saving || !current;
     stop.disabled = !current?.enabled;
     if (!dirty && current) {
      emoji.value = current.emoji;
      // A legacy public-chat broadcast can still be stopped, but not republished.
      const chatSelected = current.target === 'public-chat' || chatTargets.includes(current.target);
      for (const option of destinations) option.checked = option.value === (chatSelected ? 'chat' : 'non-chat');
      chat.value = chatTargets.includes(current.target) ? current.target : '';
     }
     syncDestination();
     status.textContent = !signedIn ? '管理者としてログインすると配信できます。'
      : admin.saving ? '送信中…'
      : current ? (current.enabled && current.target === 'public-chat' ? '利用者チャットへの絵文字配信は終了しました。配信を停止するか、別の配信先を選んでください。' : current.enabled ? current.emoji + ' を配信中' : '配信停止中')
      : lastError || '配信設定を読み込み中…';
    }
   };

   async function save(enabled) {
    const token = getToken();
    if (!token || !current || admin.saving) return;
    const value = emoji.value.trim();
    const target = isChat() ? chat.value : 'non-chat';
    if (enabled && (value.length > 32 || !emojiPattern.test(value))) {
     status.textContent = '絵文字を1つ入力してください。';
     emoji.focus();
     return;
    }
    if (enabled && isChat() && !chatTargets.includes(target)) {
     status.textContent = '配信するチャットを選んでください。';
     chat.focus();
     return;
    }

    version++;
    admin.saving = true;
    admin.update();
    let errorMessage = '';
    try {
     const row = await saveBroadcast(enabled ? { enabled, emoji: value, target } : { enabled });
     if (token !== getToken()) return;
     current = row;
     dirty = false;
     syncLayer();
    } catch (error) {
     errorMessage = error.message;
    } finally {
     admin.saving = false;
     admin.update();
     if (errorMessage && token === getToken()) status.textContent = errorMessage;
    }
   }

   settings.addEventListener('input', () => { dirty = true; syncDestination(); });
   trigger.addEventListener('click', () => {
    if (!dialog.open) dialog.showModal();
    void refresh();
   });
   publish.addEventListener('click', () => void save(true));
   stop.addEventListener('click', () => void save(false));
   new MutationObserver(() => {
    if (!dialog.open) { dirty = false; return; }
    void refresh();
   }).observe(dialog, { attributes: true, attributeFilter: ['open'] });
   void refresh();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
  else setup();
 };

 const observer = new MutationObserver(changes => {
  if (changes.some(change => change.target.matches(chatSelector))) syncLayer();
 });
 if (document.getElementById('finderWindow') || document.getElementById('linksPanel')) {
  observer.observe(document.body, {subtree:true, attributes:true, attributeFilter:['class', 'open', 'data-emoji-chat']});
 }
 if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', syncLayer);
 else reducedMotion.addListener(syncLayer);
 document.addEventListener('visibilitychange', () => {
  syncLayer();
  if (!document.hidden) void refresh();
 });
 window.addEventListener('pageshow', event => { if (event.persisted) void refresh(); });
 setInterval(refresh, refreshDelay);
 void refresh();
})();
