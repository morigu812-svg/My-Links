(() => {
 'use strict';

 const project = 'https://bskmgytpfhmjhrclcohf.supabase.co';
 const publishableKey = 'sb_publishable_uSQ9b6y_QL9GQ9gCa8CTMQ_AGs4jRG8';
 const endpoint = project + '/rest/v1/link_base_emoji_broadcast?singleton=eq.true&select=enabled,emoji,screens';
 const screen = document.body.matches('.lb-games-page,.lb-arcade-page') ? 'games'
  : document.getElementById('finderWindow') ? 'admin' : 'visitor';
 const visitorPanel = document.getElementById('linksPanel');
 const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
 const emojiPattern = /^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)$/u;
 const refreshDelay = 20000;

 let current = null;
 let layer = null;
 let admin = null;
 let readPending = false;
 let version = 0;

 function canDisplay() {
  if (screen === 'admin') return !!admin?.getToken();
  return screen === 'games' || !!(visitorPanel && !visitorPanel.hidden && !visitorPanel.classList.contains('hidden'));
 }

 function syncLayer() {
  const emoji = canDisplay() && !document.hidden && !reducedMotion.matches && current?.enabled &&
   current.screens.includes(screen) && emojiPattern.test(current.emoji) ? current.emoji : '';
  if (layer?.dataset.emoji === emoji) return;
  layer?.remove();
  layer = null;
  document.body.classList.toggle('lb-emoji-broadcast-active', !!emoji);
  if (!emoji) return;

  layer = document.createElement('div');
  layer.className = 'lb-emoji-broadcast';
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
  document.body.prepend(layer);
 }

 async function request(options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const headers = { apikey: publishableKey, ...options.headers };
  try {
   const response = await fetch(endpoint, { ...options, headers, signal: controller.signal, cache: 'no-store' });
   if (response.status === 404) throw new Error('絵文字配信のデータベース初期設定が必要です。');
   if (!response.ok) throw new Error('絵文字配信に接続できませんでした。');
   const [row] = await response.json();
   if (!row || typeof row.emoji !== 'string' || !Array.isArray(row.screens)) {
    throw new Error('絵文字配信の設定を取得できませんでした。');
   }
   return row;
  } finally {
   clearTimeout(timeout);
  }
 }

 async function refresh() {
  admin?.update();
  if (readPending || document.hidden || !canDisplay() || admin?.saving) return;
  const revision = version;
  readPending = true;
  try {
   const row = await request();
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

 window.setupLinkBaseEmojiBroadcast = ({ getToken, issueSession }) => {
  const setup = () => {
   const dialog = document.getElementById('displayModeDialog');
   const settings = document.getElementById('emojiBroadcastSettings');
   const emoji = document.getElementById('emojiBroadcastValue');
   const checkboxes = Array.from(settings.querySelectorAll('[name="emoji-broadcast-screen"]'));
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
     settings.hidden = !getToken();
     if (settings.hidden) return;
     settings.disabled = admin.saving || !current;
     stop.disabled = !current?.enabled;
     if (!dirty && current) {
      emoji.value = current.emoji;
      for (const box of checkboxes) box.checked = current.screens.includes(box.value);
     }
     status.textContent = admin.saving ? '送信中…'
      : current ? (current.enabled ? current.emoji + ' を配信中' : '配信停止中')
      : lastError || '配信設定を読み込み中…';
    }
   };

   async function save(enabled) {
    const token = getToken();
    if (!token || !current || admin.saving) return;
    const value = emoji.value.trim();
    const screens = checkboxes.filter(box => box.checked).map(box => box.value);
    if (enabled && (value.length > 32 || !emojiPattern.test(value))) {
     status.textContent = '絵文字を1つ入力してください。';
     emoji.focus();
     return;
    }
    if (enabled && !screens.length) {
     status.textContent = '配信する画面を1つ以上選んでください。';
     checkboxes[0].focus();
     return;
    }

    version++;
    admin.saving = true;
    admin.update();
    let errorMessage = '';
    try {
     const credentials = await issueSession();
     if (token !== getToken() || !credentials?.enabled || !credentials.topics?.includes('lc-chat-direct-admin') ||
       credentials.url !== project || !credentials.token || credentials.expiresAt <= Date.now()) {
      throw new Error('管理者としてログインし直してください。');
     }

     const row = await request({
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + credentials.token, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(enabled ? { enabled, emoji: value, screens } : { enabled })
     });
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

   settings.addEventListener('input', () => { dirty = true; });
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

 if (visitorPanel) {
  let visitorReady = canDisplay();
  new MutationObserver(() => {
   const ready = canDisplay();
   if (ready === visitorReady) return;
   visitorReady = ready;
   syncLayer();
   if (ready) void refresh();
  }).observe(visitorPanel, { attributes: true, attributeFilter: ['class', 'hidden'] });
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
