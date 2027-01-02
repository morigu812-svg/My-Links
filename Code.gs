const APP_TITLE = 'LINK BASE';
// DAILY CORE と同じスプレッドシートを使う（スクリプトプロパティに登録済みのID）
const SPREADSHEET_PROPERTY = 'DAILY_CORE_SPREADSHEET_ID';
const SHEET_NAME = 'Links';

const HEADERS = [
  'ID',
  'タイトル',
  'URL',
  'カテゴリ',
  'メモ',
  'お気に入り',
  '作成日時',
  '更新日時',
  '利用者に公開',
  '開き方',
  'NEWラベル',
  '非公開フィルター',
  'サムネイルURL',
  '初回公開日時'
];

/**
 * ?mode=bridge なら GitHub Pages 用の通信窓口、それ以外はGAS画面を返す。
 */
function doGet(e) {
  if (e && e.parameter && e.parameter.mode === 'bridge' && e.parameter.browser === 'public')
    return browserPublicBridge_();
  if (e && e.parameter && e.parameter.mode === 'auditBrowser') return auditBrowserBridge_();
  if (e && e.parameter && e.parameter.mode === 'miniRanking') {
    return miniGamesRankingDoGet_(e);
  }
  if (e && e.parameter && e.parameter.mode === 'bridge') {
    return HtmlService
      .createHtmlOutputFromFile('bridge')
      .setTitle(APP_TITLE + ' Bridge')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  ensureSheet_();

  return HtmlService
    .createHtmlOutputFromFile('index')
    .setTitle(APP_TITLE)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * 既存スプレッドシートを開き、Linksシートを返す。
 * スプレッドシートIDが未設定ならエラー（新規作成はしない）。
 * Linksシートだけは新規追加なので、無ければ作成する（既存シートは変更しない）。
 * 既存列の順序は変えず、不足列だけ末尾に追加する。
 */
function ensureSheet_() {
  const spreadsheetId = PropertiesService
    .getScriptProperties()
    .getProperty(SPREADSHEET_PROPERTY);

  if (!spreadsheetId) {
    throw new Error(
      'スプレッドシートIDが未設定です。' +
      'スクリプトプロパティ ' + SPREADSHEET_PROPERTY + ' を確認してください。'
    );
  }

  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  } else {
    const existing = sheet
      .getRange(1, 1, 1, lastColumn)
      .getDisplayValues()[0];

    HEADERS.forEach(header => {
      if (existing.indexOf(header) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
        existing.push(header);
      }
    });
  }

  return sheet;
}

/**
 * ヘッダー名 → 列番号（1始まり）。
 */
function getColumnMap_(sheet) {
  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error('シートのヘッダーがありません。');
  }

  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
  const map = {};

  headers.forEach((header, index) => {
    if (header) map[header] = index + 1;
  });

  HEADERS.forEach(header => {
    if (!map[header]) throw new Error('必要な列がありません: ' + header);
  });

  return map;
}

/**
 * 文字列を整形する。
 */
function cleanText_(value, maxLength) {
  const text = String(value == null ? '' : value).trim();

  if (maxLength && text.length > maxLength) {
    throw new Error('入力できる文字数は最大' + maxLength + '文字です。');
  }

  return text;
}

/**
 * URLを検証する。http / https のみ許可（javascript: などを防ぐ）。
 * スキームが無ければ https:// を補う。
 */
function normalizeUrl_(value) {
  let url = cleanText_(value, 2000);

  if (!url) throw new Error('URLを入力してください。');

  if (!/^https?:\/\//i.test(url)) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
      throw new Error('URLは http:// または https:// のみ利用できます。');
    }
    url = 'https://' + url;
  }

  if (!/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(url)) {
    throw new Error('URLの形式が正しくありません。http:// か https:// で始まるURLを入力してください。');
  }

  return url;
}

/**
 * セルに書く文字列の先頭が = + - @ だと数式として解釈されるため、
 * 先頭に ' を付けてテキストとして保存する。
 */
function safeCell_(text) {
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function toIso_(value) {
  return value instanceof Date && !isNaN(value.getTime())
    ? value.toISOString()
    : String(value || '');
}

/**
 * シートの1行をリンクオブジェクトに変換する。
 * 1行の不正値で全体が失敗しないよう、例外を出さない。
 */
function publicationFilterKey_(value) {
  return String(value||'').normalize('NFKC').trim().toLowerCase().replace(/[\s　]+/g,'').replace(/[‐‑‒–—−]/g,'-');
}
function normalizeExcludedFilters_(values) {
  if(!Array.isArray(values)||values.length>50)throw new Error('除外フィルターは50件以内で選択してください。');
  const unique=new Map();values.forEach(value=>{if(typeof value!=='string')throw new Error('フィルター名が不正です。');const name=value.trim();if(!name||name.length>100)throw new Error('フィルター名は1〜100文字で入力してください。');unique.set(publicationFilterKey_(name),name);});
  return Array.from(unique.values());
}
function parseExcludedFilters_(value) {
  if(value==null||value==='')return [];
  try{return normalizeExcludedFilters_(typeof value==='string'?JSON.parse(value):value);}catch{return null;}
}
function linkVisibleForFilter_(link,filter) {
  if(link.visibleToVisitors!==true||link.excludedFilters===null)return false;
  const excluded=link.excludedFilters||[];
  if(!excluded.length)return true;
  const key=publicationFilterKey_(filter);return !!key&&!excluded.some(name=>publicationFilterKey_(name)===key);
}
function linkPublicationOptions_(){
  const names=Array.from(visitorChatProfilesByBrowser_(filterAccessSpreadsheet_()).values(),profile=>profile.filter).filter(Boolean);
  return Array.from(new Set(names)).sort((a,b)=>a.localeCompare(b,'ja'));
}
function rowToLink_(row, columns) {
  const get = header => row[columns[header] - 1];
  const favorite = get('お気に入り');

  return {
    id: String(get('ID') || ''),
    title: String(get('タイトル') || ''),
    url: String(get('URL') || ''),
    category: String(get('カテゴリ') || ''),
    memo: String(get('メモ') || ''),
    thumbnailUrl: String(get('サムネイルURL') || ''),
    favorite: favorite === true || String(favorite).toLowerCase() === 'true',
    // 公開フラグが明示的に true の場合だけ公開する（空欄・不明値は非公開）。
    visibleToVisitors: get('利用者に公開') === true || String(get('利用者に公開')).toLowerCase() === 'true',
    excludedFilters: parseExcludedFilters_(get('非公開フィルター')),
    openMode: String(get('開き方') || 'internal').toLowerCase() === 'external' ? 'external' : 'internal',
    isNew: get('NEWラベル') === true || String(get('NEWラベル')).toLowerCase() === 'true',
    createdAt: toIso_(get('作成日時')),
    firstPublishedAt: get('初回公開日時')==='未公開'?'':toIso_(get('初回公開日時')),
    updatedAt: toIso_(get('更新日時'))
  };
}

/**
 * 全リンクと、カテゴリ一覧を返す。
 */
/* 短時間キャッシュ。認証後にロール別キーでのみ返し、更新時は必ず破棄する。 */
const LINKS_CACHE_TTL_SECONDS = 300;
const CHAT_CACHE_TTL_SECONDS = 8;
const LINKS_CACHE_CHUNK_LENGTH = 18000;
const LINKS_CACHE_MAX_CHUNKS = 10;
function readJsonCache_(key) {
  try {
    const raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}
function writeJsonCache_(key, value, ttl) {
  try {
    const raw = JSON.stringify(value);
    if (raw.length < 95000) CacheService.getScriptCache().put(key, raw, ttl);
  } catch (_) {}
}
function readChunkedJsonCache_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const keys = [key + '_META'];
    for (let i = 0; i < LINKS_CACHE_MAX_CHUNKS; i++) keys.push(key + '_PART_' + i);
    const cached = cache.getAll(keys);
    const metaRaw = cached[key + '_META'];
    if (!metaRaw) return null;
    const meta = JSON.parse(metaRaw);
    if (!meta || !Number.isInteger(meta.count) || meta.count < 1 || meta.count > LINKS_CACHE_MAX_CHUNKS) return null;
    const parts = [];
    for (let i = 0; i < meta.count; i++) {
      const part = cached[key + '_PART_' + i];
      if (typeof part !== 'string') return null;
      parts.push(part);
    }
    return JSON.parse(parts.join(''));
  } catch (_) { return null; }
}
function writeChunkedJsonCache_(key, value, ttl) {
  const cache = CacheService.getScriptCache();
  const oldMeta = readJsonCache_(key + '_META');
  try {
    const raw = JSON.stringify(value);
    const count = Math.ceil(raw.length / LINKS_CACHE_CHUNK_LENGTH);
    if (count < 1 || count > LINKS_CACHE_MAX_CHUNKS) {
      removeChunkedJsonCache_(key);
      return;
    }
    const values = {};
    for (let i = 0; i < count; i++) {
      values[key + '_PART_' + i] = raw.slice(i * LINKS_CACHE_CHUNK_LENGTH, (i + 1) * LINKS_CACHE_CHUNK_LENGTH);
    }
    cache.putAll(values, ttl);
    cache.put(key + '_META', JSON.stringify({count:count}), ttl);
    if (oldMeta && Number.isInteger(oldMeta.count)) {
      const stale = [];
      for (let i = count; i < Math.min(oldMeta.count, LINKS_CACHE_MAX_CHUNKS); i++) stale.push(key + '_PART_' + i);
      if (stale.length) cache.removeAll(stale);
    }
  } catch (_) {
    removeChunkedJsonCache_(key);
  }
}
function removeChunkedJsonCache_(key) {
  const cache = CacheService.getScriptCache();
  const meta = readJsonCache_(key + '_META');
  const keys = [key + '_META'];
  if (meta && Number.isInteger(meta.count)) {
    for (let i = 0; i < Math.min(meta.count, LINKS_CACHE_MAX_CHUNKS); i++) keys.push(key + '_PART_' + i);
  }
  for (let i = 0; i < LINKS_CACHE_MAX_CHUNKS; i++) keys.push(key + '_PART_' + i);
  cache.removeAll(keys);
}
function invalidateLinksCache_() {
  removeChunkedJsonCache_('LINK_CORE_LINKS_ALL_V4');
}
function invalidateChatCache_() {
  CacheService.getScriptCache().remove('LINK_CORE_CHAT_MESSAGES_V1');
}

function readLinksFromData_(data) {
  if (!data || !data.length) throw new Error('Linksシートにヘッダーがありません。');
  const headers = data[0].map(value => String(value || ''));
  const columns = {};
  headers.forEach((header, index) => { if (header) columns[header] = index + 1; });
  HEADERS.forEach(header => {
    if (header!=='非公開フィルター'&&header!=='サムネイルURL'&&header!=='初回公開日時'&&!columns[header]) throw new Error('必要な列がありません: ' + header + '。管理者画面を開いてシート構成を確認してください。');
  });
  const links = data.slice(1)
    .filter(row => row[columns['ID'] - 1] !== '' && row[columns['ID'] - 1] != null)
    .map(row => rowToLink_(row, columns));
  const categories = Array.from(new Set(links.map(link => link.category).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'ja'));
  return { links: links, categories: categories, thumbnailSupportVersion: 1 };
}
function readLinks_(sheet, columns) {
  return readLinksFromData_(sheet.getDataRange().getValues());
}
function refreshLinksCacheFromSheet_(sheet) {
  const result = readLinks_(sheet);
  writeChunkedJsonCache_('LINK_CORE_LINKS_ALL_V4', result, LINKS_CACHE_TTL_SECONDS);
  return result;
}
function readLinksForDisplay_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Linksシートがありません。管理者画面で初期設定を行ってください。');
  return readLinksFromData_(sheet.getDataRange().getValues());
}

/**
 * 初回設定状態を返す。パスワード自体は返さない。
 */
function getAdminSetupStatus() {
  // ログイン画面の表示中にリンク一覧のサーバーキャッシュを先行準備する。
  // リンク本体は返さず、認証成功後の getLinks() でのみ管理者に返却する。
  try {
    getLinksForToken_(null, false);
  } catch (error) {
    // キャッシュ準備に失敗しても、ログイン画面と認証処理は通常どおり続行する。
    console.warn('LINK BASE cache warm-up failed:', error);
  }
  return {
    configured: !!PropertiesService.getScriptProperties().getProperty('LINK_CORE_ADMIN_PASSWORD')
  };
}

// 初期パスワードは Apps Script のスクリプト プロパティで管理者が登録する。

/**
 * 管理者パスワードで認証し、短時間有効なサーバー側トークンを発行する。
 * パスワードは初回設定画面から登録され、Apps Script のスクリプトプロパティに保存される。
 */

/**
 * 認証失敗を利用者単位で短時間制限する。
 * Apps Script から接続元IPを取得できないため、仮名化された一時ユーザーキーを使用する。
 * 一時キーを取得できない環境では anonymous に集約し、全体への試行制限にフォールバックする。
 */
function getAuthRateState_(scope) {
  let userKey = 'anonymous';
  try {
    userKey = Session.getTemporaryActiveUserKey() || 'anonymous';
  } catch (_) {}
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    scope + ':' + userKey
  );
  const suffix = digest.map(byte => ('0' + ((byte + 256) % 256).toString(16)).slice(-2)).join('').slice(0, 32);
  return { cache: CacheService.getScriptCache(), key: 'LINK_CORE_AUTH_' + scope + '_' + suffix, scope:scope };
}

function checkAuthRateLimit_(state) {
  const raw = state.cache.get(state.key);
  if (!raw) return;
  let data = {};
  try { data = JSON.parse(raw) || {}; } catch (_) {}
  if (Number(data.lockedUntil || 0) > Date.now()) {
    securityEvent_('auth_locked', state.scope || 'AUTH');
    throw new Error('認証の試行回数が上限に達しました。15分ほど待ってから再試行してください。');
  }
}

// Only the reservation is serialized across LINK BASE. Never run Sheets,
// Drive, Supabase, or a sleep while holding the script-wide mutex.
// Scope names are constants, never tokens or request IDs. Script properties
// survive cache eviction. A crashed web execution cannot outlive its 7 min
// reservation (Apps Script execution limit: 6 min).
const heldResources_ = new Map();
function resourceLock_(scope) {
  const key = 'LB_WRITE_V1_' + scope;
  let held = false;
  function tryLock(ms) {
    if (held) return true;
    // Nested calls in this execution must not unlock their caller.
    const current = heldResources_.get(key);
    if (current) {
      current.depth++;
      held = true;
      return true;
    }
    const props = PropertiesService.getScriptProperties();
    const id = Utilities.getUuid();
    const deadline = Date.now() + ms;
    let delay = 80;
    do {
      const gate = LockService.getScriptLock();
      if (gate.tryLock(Math.max(1,Math.min(500,deadline-Date.now())))) {
        try {
          const value = props.getProperty(key);
          if (!value || Number(value.split(':')[0]) <= Date.now()) {
            const owner = (Date.now()+420000) + ':' + id;
            props.setProperty(key,owner);
            heldResources_.set(key,{owner,depth:1,props,started:Date.now()});
            held = true;
            return true;
          }
        } finally { gate.releaseLock(); }
      }
      const remaining = deadline-Date.now();
      if (remaining <= delay) return false;
      Utilities.sleep(Math.min(remaining,delay+Math.floor(Math.random()*60)));
      delay = Math.min(900,delay*2);
    } while (Date.now()<deadline);
    return false;
  }
  function releaseLock() {
    if (!held) return;
    held = false;
    const state = heldResources_.get(key);
    if (--state.depth) return;
    heldResources_.delete(key);
    try {
      if (scope!=='staffTransfer' && scope!=='sessions' && scope!=='games') SpreadsheetApp.flush();
    } finally {
      const elapsed=Date.now()-state.started;
      if (elapsed>5000) console.warn('LINK BASE slow write: '+scope+' '+elapsed+'ms');
      // No other execution can claim this key before expiry. Do not wait
      // for an unrelated writer to release the global gate during cleanup.
      try {
        if (state.props.getProperty(key) === state.owner) state.props.deleteProperty(key);
      } catch (_) { console.warn('LINK BASE reservation cleanup failed: '+scope); }
    }
  }
  return {tryLock,releaseLock,acquire(ms) {
    if (!tryLock(ms)) {
      console.warn('LINK BASE busy: '+scope);
      throw Error('同じデータを更新中です。少し待ってもう一度お試しください。');
    }
  }};
}

function recordAuthFailure_(state, failureScope) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) throw Error('認証処理が集中しています。少し待ってお試しください。');
  let failureCount = 0;
  try {
    let data = {};
    try { data = JSON.parse(state.cache.get(state.key) || '{}') || {}; } catch (_) {}
    const count = Number(data.count || 0) + 1;
    failureCount = count;
    const lockedUntil = count >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
    state.cache.put(state.key, JSON.stringify({ count, lockedUntil }), 15 * 60);
  } finally {
    lock.releaseLock();
  }
  securityEvent_(failureCount >= 5 ? 'auth_repeated' : 'auth_failed', failureScope || state.scope || 'AUTH', failureCount);
}

function clearAuthFailures_(state) {
  state.cache.remove(state.key);
}

/** 利用者ページの共有パスワードを検証して閲覧専用トークンを発行する。 */
function authenticateVisitor(password, browserId, browserSecret, options) {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId || ''))) throw new Error('ブラウザIDを確認できません。');
  if (isVisitorBanned_(browserId)) throw new Error('このブラウザは利用を停止されています。管理者にお問い合わせください。');
  const expected = PropertiesService.getScriptProperties().getProperty('LINK_CORE_VISITOR_PASSWORD');
  if (!expected) throw new Error('利用者用パスワードが未設定です。管理者が設定を完了するまでお待ちください。');
  if (typeof password !== 'string' || !password || password !== expected) {
    securityEvent_('auth_failed', 'VISITOR');
    throw new Error('サイトのパスワードが違います。');
  }
  const parallelKey=options && options.deferInitial===true && options.loginAttempt
    ? parallelVisitorLoginKey_(options.loginAttempt,browserId,browserSecret) : '';
  return createVisitorSession_(browserId,browserSecret,options && options.deferInitial === true,parallelKey);
}
function createVisitorSession_(browserId,browserSecret,deferInitial,parallelKey,sessionOptions){
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||'')))throw new Error('ブラウザIDを確認できません。');
  if(isVisitorBanned_(browserId))throw new Error('このブラウザは利用を停止されています。');
  requireVisitorTimeAllowed_(browserId);
  let directBound = false;
  if (supabaseChatMode_() === 'supabase') {
    const inbox = privateChatBrowserId_(browserSecret);
    if (!inbox) throw new Error('ブラウザの識別情報を確認できません。サイトデータの保存を許可して再試行してください。');
    let bound;
    try {
      bound = supabaseChatRequest_('post', 'rpc/link_core_bind_visitor_chat', {browser:browserId, inbox_id:inbox});
    } catch (_) {
      throw new Error('ブラウザの本人確認に接続できませんでした。時間をおいて再試行してください。');
    }
    if (bound !== true) {
      securityEvent_('identity_mismatch', 'VISITOR');
      const code = createVisitorIdentityRecovery_(browserId, inbox);
      throw new Error('ブラウザの識別情報が一致しません。管理者に復旧コードを伝えてください。復旧コード: ' + code);
    }
    directBound = true;
  }
  const token = Utilities.getUuid() + Utilities.getUuid();
  const bindings = {};
  bindings['LINK_CORE_VISITOR_BROWSER_'] = browserId;
  bindings['LINK_CORE_VISITOR_PROFILE_'] = browserId;
  if (directBound) bindings['LINK_CORE_VISITOR_DM_'] = browserId;
  if (directBound) bindings['LINK_CORE_VISITOR_DM_VERSION_'] =
    PropertiesService.getScriptProperties().getProperty('LINK_CORE_VISITOR_DM_VERSION_' + browserId) || 'initial';
  const session=storeSession_('VISITOR',token,undefined,Object.assign({},sessionOptions,{bindings}));

  // Preserve durable login/counter writes before returning authentication.
  // The new client reads the current profile and terms exactly once in getLinks.
  if (deferInitial === true) {
    // Revalidate after the external identity request, as the legacy profile read did.
    visitorProfileBrowser_(browserId,token);
    // Publish a private handoff only after password, browser identity, BAN and
    // downtime checks. A parallel getLinks may prepare the profile, but may not
    // return anything until this request has completed its login record.
    if(parallelKey)writeParallelVisitorLogin_(parallelKey,token,'verified');
    recordVisitorLogin_(browserId);
    const warning=visitorWarning_(browserId);
    let parallelLogin=false;
    if(parallelKey){
      try{
        // Ensure a different GAS execution sees the login history for terms.
        SpreadsheetApp.flush();
        parallelLogin=writeParallelVisitorLogin_(parallelKey,token,'complete');
      }catch(_){ /* Fall back to the authenticated sequential getLinks. */ }
    }
    return {ok:true,token:token,browserId:browserId,warning,
      initialPending:true,parallelLogin,...session};
  }
  const profile = getVisitorChatProfile(browserId, token);
  CacheService.getScriptCache().put('LINK_CORE_PROFILE_READY_' + token,
    profile.school && profile.filter ? '1' : '0', SESSION_TTL_SECONDS);
  recordVisitorLogin_(browserId);

  return {
    ok: true, token: token, browserId:browserId, profile:profile, warning:visitorWarning_(browserId), termsStatus:visitorTermsStatusForBrowser_(browserId), ...session
  };
}

// Password verification may request recovery, but only an administrator can
// replace the private-chat binding. The browser secret never leaves the client.
function createVisitorIdentityRecovery_(browserId, inbox) {
  const cache = CacheService.getScriptCache();
  const code = Utilities.getUuid().replace(/-/g, '').toLowerCase();
  cache.put('LINK_CORE_IDENTITY_RECOVERY_' + code,
    JSON.stringify({browserId:browserId, inbox:inbox, createdAt:new Date().toISOString()}), 600);
  cache.put('LINK_CORE_IDENTITY_RECOVERY_CURRENT_' + browserId, code, 600);
  return code;
}
function visitorIdentityRecovery_(code) {
  if (typeof code !== 'string' || !/^[0-9a-f]{32}$/.test(code)) throw new Error('復旧コードを確認してください。');
  const cache = CacheService.getScriptCache();
  let request;
  try { request = JSON.parse(cache.get('LINK_CORE_IDENTITY_RECOVERY_' + code) || 'null'); } catch (_) {}
  if (!request || !/^[A-Za-z0-9_-]{8,100}$/.test(request.browserId) ||
      !/^dm_[0-9a-f]{64}$/.test(request.inbox) ||
      cache.get('LINK_CORE_IDENTITY_RECOVERY_CURRENT_' + request.browserId) !== code) {
    throw new Error('復旧コードの期限が切れました。利用者にもう一度ログインを試してもらってください。');
  }
  return request;
}
function getVisitorIdentityRecovery(code, adminToken) {
  requireAdmin_(adminToken,null,'recovery');
  const request = visitorIdentityRecovery_(code);
  return {browserId:request.browserId, createdAt:request.createdAt};
}
function approveVisitorIdentityRecovery(code, adminToken) {
  requireAdmin_(adminToken, 'approveVisitorIdentityRecovery','recovery');
  const request = visitorIdentityRecovery_(code);
  const path = 'link_core_visitor_chat_identity?browser_id=eq.' + encodeURIComponent(request.browserId);
  const rows = supabaseChatRequest_('get', path + '&select=inbox&limit=1');
  if (!Array.isArray(rows) || rows.length !== 1 || !/^dm_[0-9a-f]{64}$/.test(rows[0].inbox)) {
    throw new Error('既存の識別情報を確認できませんでした。');
  }
  const changed = supabaseChatRequest_('patch', path + '&inbox=eq.' + encodeURIComponent(rows[0].inbox),
    {inbox:request.inbox}, 'return=representation');
  if (!Array.isArray(changed) || changed.length !== 1) throw new Error('識別情報が更新されました。申請を確認し直してください。');
  const cache = CacheService.getScriptCache();
  cache.remove('LINK_CORE_IDENTITY_RECOVERY_' + code);
  cache.remove('LINK_CORE_IDENTITY_RECOVERY_CURRENT_' + request.browserId);
  PropertiesService.getScriptProperties().setProperty('LINK_CORE_VISITOR_DM_VERSION_' + request.browserId,
    Utilities.getUuid());
  securityEvent_('identity_recovered', 'VISITOR', undefined, request.browserId);
  return {ok:true, browserId:request.browserId};
}

function authenticateVisitorFromAdmin(browserId,browserSecret,adminToken){
  requireAdmin_(adminToken,null,'visitor');
  const deadline=cachedSessionDeadline_('ADMIN',adminToken);
  const auth=createVisitorSession_(browserId,browserSecret,false,'',{parentAdminToken:adminToken,expiresAt:deadline});
  if(!isSessionValid_('ADMIN',adminToken))throw new Error('管理者ログインの有効期限が切れました。');
  return auth;
}

const SESSION_TTL_SECONDS = 30 * 60;
// Fixed Japan time; UTC arithmetic avoids the Apps Script project's timezone setting.
const SESSION_NIGHT_PREFIX_ = 'LINK_BASE_NIGHT_SESSION_V1_';
const SESSION_CACHE_MAX_SECONDS_ = 21600;
function sessionLocalMillis_(now) {
  return ((now + 9*3600000) % 86400000 + 86400000) % 86400000;
}
function sessionDeadline_(now) {
  const local = sessionLocalMillis_(now), midnight = now - local;
  if (local < 7*3600000) return midnight + 7*3600000;
  const daytimeDeadline = now + SESSION_TTL_SECONDS*1000;
  if (daytimeDeadline < midnight + 18*3600000) return daytimeDeadline;
  return midnight + 31*3600000;
}
function nightSessionPossible_(now) {
  const local = sessionLocalMillis_(now);
  return local < 7*3600000 || local >= 17.5*3600000;
}
function sessionCacheSeconds_(expiresAt) {
  return Math.max(1, Math.min(SESSION_CACHE_MAX_SECONDS_, Math.ceil((expiresAt-Date.now())/1000)));
}
function sessionInfo_(expiresAt) {
  return {expiresAt, expiresIn:Math.max(0, Math.ceil((expiresAt-Date.now())/1000))};
}
function nightSessionKey_(token) {
  return SESSION_NIGHT_PREFIX_ + Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token)
    .map(byte=>(byte&255).toString(16).padStart(2,'0')).join('');
}
// Overnight credentials must survive the six-hour CacheService limit. Store only
// immutable session metadata under a hashed key in the private script properties.
// Preserve room for other settings and fail back to the original 30-minute lifetime
// if storage is full or unavailable. Never delete another application's properties.
function persistNightSession_(token, role, value, bindings, expiresAt) {
  const key=nightSessionKey_(token), data=JSON.stringify({role,value,bindings,expiresAt});
  const lock=resourceLock_('sessions');
  let locked=false;
  try {
    lock.acquire(3000);locked=true;
    const props=PropertiesService.getScriptProperties(), all=props.getProperties();
    let total=0, night=0;
    for (const [k,v] of Object.entries(all)) {
      if (k.startsWith(SESSION_NIGHT_PREFIX_)) {
        let record;
        try { record=JSON.parse(v); } catch (_) {}
        if (!record || !(Number(record.expiresAt)>Date.now())) {
          props.deleteProperty(k);
          continue;
        }
        night+=3*(k.length+v.length);
      }
      total+=3*(k.length+v.length);
    }
    const bytes=3*(key.length+data.length);
    if (data.length*3>8000 || night+bytes>120000 || total+bytes>420000) return false;
    props.setProperty(key,data);
    return true;
  } catch (_) {
    console.warn('LINK BASE: overnight session storage unavailable; using short session.');
    return false;
  } finally { if(locked)lock.releaseLock(); }
}
function readSessionState_(role, token) {
  const raw=CacheService.getScriptCache().get('LINK_CORE_'+role+'_'+token);
  if(raw && !raw.endsWith(':night')) return {value:raw,bindings:null};
  if(!nightSessionPossible_(Date.now())) return null;
  let record;
  try {
    record=JSON.parse(PropertiesService.getScriptProperties().getProperty(nightSessionKey_(token))||'null');
  } catch (_) { return null; }
  if(!record || record.role!==role || typeof record.value!=='string' ||
     !record.value.endsWith(':night') || !(Number(record.expiresAt)>Date.now()) ||
     Number(record.value.split(':')[1])!==Number(record.expiresAt) ||
     !record.bindings || typeof record.bindings!=='object') return null;
  // The property is authoritative even if the long-session cache still exists:
  // logging out can never be undone by a stale cache entry.
  return {value:record.value,bindings:record.bindings};
}
function restoreNightSessionCache_(role, token, state) {
  if(!state.bindings)return;
  const expiresAt=Number(state.value.split(':')[1]);
  if(!(expiresAt>Date.now()))return;
  const values={['LINK_CORE_'+role+'_'+token]:state.value};
  const allowed=role==='VISITOR'?['LINK_CORE_VISITOR_BROWSER_','LINK_CORE_VISITOR_PROFILE_','LINK_CORE_VISITOR_DM_','LINK_CORE_VISITOR_DM_VERSION_']:role==='ADMIN'?['LINK_CORE_ADMIN_ACTIVITY_','LB_STAFF_DEVICE_V1_']:[];
  for(const key of allowed)if(typeof state.bindings[key]==='string')values[key+token]=state.bindings[key];
  const cache=CacheService.getScriptCache(), cached=cache.getAll(Object.keys(values)), missing={};
  for(const [key,value] of Object.entries(values))if(cached[key]!==value)missing[key]=value;
  if(Object.keys(missing).length)cache.putAll(missing,sessionCacheSeconds_(expiresAt));
}
function revokeNightSession_(token) {
  // Called only for an authenticated token. Also remove the durable record if
  // its cache entry vanished just before logout.
  if(!nightSessionPossible_(Date.now()))return;
  const props=PropertiesService.getScriptProperties(),key=nightSessionKey_(token);
  if(props.getProperty(key))props.deleteProperty(key);
}
function cachedSessionDeadline_(role,token) {
  const state=readSessionState_(role,token);
  const expiresAt=Number(String(state?.value||'').split(':')[1]);
  if(!(expiresAt>Date.now()))throw Error('ログインの有効期限が切れました。');
  return expiresAt;
}

const SESSION_GENERATION_PROPERTY = 'LINK_CORE_SESSION_GENERATION';

function visitorSessionGeneration_() {
  return sessionGeneration_() + '|' + (PropertiesService.getScriptProperties().getProperty('LINK_CORE_VISITOR_GENERATION') || 'yes');
}

function logoutAllVisitors(adminToken) {
  requireAdmin_(adminToken, 'logoutAllVisitors','logout');
  const lock = resourceLock_('chat'); lock.acquire(10000);
  try { requireAdmin_(adminToken,null,'logout'); PropertiesService.getScriptProperties().setProperty('LINK_CORE_VISITOR_GENERATION', Utilities.getUuid()); return {ok:true}; }
  finally { lock.releaseLock(); }
}

function sessionGeneration_() {
  return PropertiesService.getScriptProperties().getProperty(SESSION_GENERATION_PROPERTY) || 'yes';
}

function isSessionValid_(role, token, details) {
  if (typeof token !== 'string' || !/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){2}$/i.test(token)) return false;
  const state=readSessionState_(role,token);
  if(!state)return false;
  const [generation,expiresAt,parentAdminToken]=state.value.split(':');
  if (!(Number(expiresAt) > Date.now() && generation === (role === 'VISITOR' ? visitorSessionGeneration_() : role === 'AUDIT' ? auditGeneration_() : sessionGeneration_()))) return false;
  if (role === 'AUDIT' && parentAdminToken) {
    const [,,,id,serial,kind] = state.value.split(':');
    const grant = kind === 'linked' ? linkedAuditGrant_(id, generation) : auditGrant_(id, generation);
    if (!grant || !serial || grant.serial !== serial || !isSessionValid_('ADMIN',parentAdminToken)) return false;
    if (kind === 'linked') {
      const actor = activityActor_(parentAdminToken);
      if (!actor || actor.browserId !== id || actor.identityId !== grant.parentId) return false;
    }
    if (details) details.delegated = true;
  }
  if ((role==='VISITOR'||role==='MEMO') && parentAdminToken && !isSessionValid_('ADMIN',parentAdminToken))return false;
  if (role==='MEMO'&&!parentAdminToken)return false;
  if (role === 'VISITOR') {
    const browser=state.bindings?state.bindings['LINK_CORE_VISITOR_BROWSER_']:CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + token);
    if(!browser || isVisitorBanned_(browser))return false;
    requireVisitorTimeAllowed_(browser);
  }
  restoreNightSessionCache_(role,token,state);
  return true;
}

function isVisitorBanned_(browserId) {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId || ''))) return false;
  return PropertiesService.getScriptProperties().getProperty('LINK_CORE_BAN_' + browserId) === '1';
}
function setVisitorBan(browserId, banned, adminToken) {
  requireAdmin_(adminToken, 'setVisitorBan','ban');
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId || '')) || typeof banned !== 'boolean') throw new Error('ブラウザIDまたは設定が不正です。');
  const props = PropertiesService.getScriptProperties();
  const key = 'LINK_CORE_BAN_' + browserId;
  if (banned) props.setProperty(key, '1'); else props.deleteProperty(key);
  return {ok:true, banned, bannedCount:activeBanCount_()};
}

function getBanVisitors(adminToken) {
  requireAdmin_(adminToken,null,'ban');
  const props = PropertiesService.getScriptProperties();
  const spreadsheet = SpreadsheetApp.openById(props.getProperty(SPREADSHEET_PROPERTY));
  const visitors = new Map();
  const prefix = 'LINK_CORE_BAN_';
  const settings = props.getProperties();
  const names = getClickBrowserNames_(spreadsheet);
  const profiles = visitorChatProfilesByBrowser_(spreadsheet);

  function record(id, date, signedIn) {
    const browserId = String(id || '');
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(browserId)) return;
    const visitor = visitors.get(browserId) || {
      browserId, browserName: names.get(browserId) || '', lastLogin: '', lastActivity: '',
      school:profiles.get(browserId)?.school || '', filter:profiles.get(browserId)?.filter || '',
      banned: settings[prefix + browserId] === '1'
    };
    const timestamp = date ? new Date(date) : null;
    if (timestamp && Number.isFinite(timestamp.getTime())) {
      const day = timestamp.toISOString();
      if (day > visitor.lastActivity) visitor.lastActivity = day;
      if (signedIn && day > visitor.lastLogin) visitor.lastLogin = day;
    }
    visitors.set(browserId, visitor);
  }

  function readHistory(sheetName, dateColumn, idColumn, signedIn) {
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < idColumn) return;
    const rows = sheet.getRange(2, dateColumn, sheet.getLastRow() - 1, idColumn - dateColumn + 1).getValues();
    rows.forEach(row => record(row[idColumn - dateColumn], row[0], signedIn));
  }

  readHistory('VisitorLoginLogs', 1, 2, true);
  readHistory(CLICK_LOG_SHEET_NAME, 5, 6, false);
  readHistory('BAN異議申し立て', 1, 2, false);
  Object.keys(settings).forEach(key => {
    if (key.startsWith(prefix) && settings[key] === '1') record(key.slice(prefix.length));
  });
  return {logs: Array.from(visitors.values()).sort((a, b) =>
    Number(b.banned) - Number(a.banned) ||
    b.lastActivity.localeCompare(a.lastActivity) || a.browserId.localeCompare(b.browserId)
  )};
}

function getVisitorDirectory(options, adminToken) {
  // Older admin pages only pass the token.
  if (typeof options === 'string' && adminToken === undefined) { adminToken = options; options = null; }
  if(options?.downtimeList===true){
    requireAdmin_(adminToken,null,'downtime');
    return {logs:visitorDirectoryData_({separateDevices:true}).logs.map(({browserId,browserName,nickname,school})=>({browserId,browserName,nickname,school}))};
  }
  requireAdmin_(adminToken,null,'directory');
  return deskProfile_(visitorDirectoryData_(options),adminToken);
}
function visitorDirectoryData_(options) {
  if(options && Object.prototype.hasOwnProperty.call(options,'profileBrowserId'))return visitorProfileDetails_(options.profileBrowserId,options);
  const byMessage=!!options&&Object.prototype.hasOwnProperty.call(options,'profilePublicMessageId');
  const messageId=byMessage?options.profilePublicMessageId:'';
  if(byMessage&&(typeof messageId!=='string'||!/^[0-9a-f-]{36}$/i.test(messageId)))throw Error('メッセージIDが不正です。');
  const lookup=byMessage?publicChatProfileBrowserByMessage_(messageId):options?.profileLookupBrowserId;
  if(byMessage&&!lookup)return {profileMessageId:messageId,profileBrowserId:'',logs:[]};
  if(lookup!==undefined&&(typeof lookup!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(lookup)))throw Error('ブラウザIDが不正です。');
  const grouped=!options?.separateDevices;
  const selected=result=>lookup===undefined?result:{logs:result.logs.filter(item=>item.browserId===lookup||item.members?.includes(lookup)),...(byMessage?{profileMessageId:messageId,profileBrowserId:lookup}:{})};
  const now = new Date();
  const dayNumber = date => Math.floor((new Date(date).getTime() + 9 * 3600000) / 86400000);
  const today = dayNumber(now);
  const cacheKey = 'LINK_CORE_VISITOR_DIRECTORY_V1_' + today + (grouped?'_group_'+(PropertiesService.getScriptProperties().getProperty('LB_DM_REVISION')||'0'):'');
  if (!options?.refresh) {
    const cached = readChunkedJsonCache_(cacheKey);
    if (cached) return selected(cached);
  }
  const settings = PropertiesService.getScriptProperties().getProperties();
  const spreadsheetId = settings[SPREADSHEET_PROPERTY];
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const names = getClickBrowserNames_(spreadsheet);
  const profiles = visitorChatProfilesByBrowser_(spreadsheet);
  const visitors = new Map();
  const daysByBrowser = new Map();

  const groupById=new Map();
  function visitorFor(value) {
    const id=String(value||'').trim();
    if(!/^[A-Za-z0-9_-]{8,100}$/.test(id))return null;
    if(!groupById.has(id))groupById.set(id,grouped?visitorGroup_(id,settings):[id]);
    const members=groupById.get(id),browserId=members[0];
    if (!visitors.has(browserId)) {
      const profile=profiles.get(browserId);
      visitors.set(browserId, {
        ...(members.length>1?{members,memberNames:members.map(id=>names.get(id)||profiles.get(id)?.nickname||'')}:{}),
        browserId, browserName:names.get(browserId) || '', nickname:profile?.nickname || '', school:profile?.school || '',
        filter:profile?.filter || '', profileUpdatedAt:profile?.updatedAt || '', deviceInfo:profile?.deviceInfo || null,
        schoolCorrectionRequired:!!profile?.schoolCorrectionRequired, filterCorrectionRequired:!!profile?.filterCorrectionRequired,
        firstLogin:'', lastLogin:'', loginCount:0, loginDays:0, loginDayNumber:0,
        loginStreak:0, clickCount:0, lastClick:'', lastClickTitle:'',
        reports:0, appeals:0, requiredReplies:0, lastSeen:'',
        banned:settings['LINK_CORE_BAN_' + browserId] === '1'
      });
    }
    return visitors.get(browserId);
  }

  function rows(sheetName, firstColumn, width) {
    const sheet = spreadsheet.getSheetByName(sheetName);
    const last = sheet ? sheet.getLastRow() : 0;
    return last > 1 && sheet.getLastColumn() >= firstColumn + width - 1
      ? sheet.getRange(2, firstColumn, last - 1, width).getValues() : [];
  }

  function timestamp(value) {
    const time = value ? new Date(value) : null;
    return time && Number.isFinite(time.getTime()) ? time.toISOString() : '';
  }

  names.forEach((_, id) => visitorFor(id));
  profiles.forEach((_, id) => visitorFor(id));
  rows('VisitorLoginLogs', 1, 2).forEach(([value, id]) => {
    const visitor = visitorFor(id);
    const date = timestamp(value);
    if (!visitor || !date) return;
    const day = dayNumber(date);
    if (day > today) return;
    if (!daysByBrowser.has(visitor.browserId)) daysByBrowser.set(visitor.browserId, new Set());
    daysByBrowser.get(visitor.browserId).add(day);
    visitor.loginCount++;
    if (!visitor.firstLogin || date < visitor.firstLogin) visitor.firstLogin = date;
    if (date > visitor.lastLogin) visitor.lastLogin = date;
  });

  rows(CLICK_LOG_SHEET_NAME, 3, 4).forEach(([title,, value, id]) => {
    const visitor = visitorFor(id);
    const date = timestamp(value);
    if (!visitor || !date) return;
    visitor.clickCount++;
    if (date >= visitor.lastClick) {
      visitor.lastClick = date;
      visitor.lastClickTitle = String(title || '');
    }
  });
  rows(LINK_REPORT_SHEET, 4, 1).forEach(([id]) => {
    const visitor = visitorFor(id);
    if (visitor) visitor.reports++;
  });
  rows('BAN異議申し立て', 2, 1).forEach(([id]) => {
    const visitor = visitorFor(id);
    if (visitor) visitor.appeals++;
  });

  Object.entries(settings).forEach(([key, value]) => {
    if (key.startsWith('LINK_CORE_BAN_') && value === '1') visitorFor(key.slice('LINK_CORE_BAN_'.length));
    if (!key.startsWith('LINK_CORE_REQUIRED_REPLY_')) return;
    let pending;
    try { pending = JSON.parse(value); } catch (_) { return; }
    if (!Array.isArray(pending) || !pending.length) return;
    const visitor = visitorFor(key.slice('LINK_CORE_REQUIRED_REPLY_'.length));
    if (visitor) visitor.requiredReplies = pending.length;
  });

  visitorOnlineSnapshot_('', '', false, true, true).logs.forEach(item => {
    const visitor = visitorFor(item.browserId);
    if (visitor && item.lastSeen>visitor.lastSeen) visitor.lastSeen = item.lastSeen;
  });
  daysByBrowser.forEach((days, id) => {
    const visitor = visitors.get(id);
    visitor.loginDays = days.size;
    visitor.loginDayNumber = today - dayNumber(visitor.firstLogin) + 1;
    let cursor = days.has(today) ? today : today - 1;
    while (days.has(cursor)) { visitor.loginStreak++; cursor--; }
  });

  const logs = Array.from(visitors.values(), visitor => ({
    visitor, activity:[visitor.lastSeen, visitor.lastLogin, visitor.lastClick].sort().pop()
  })).sort((a,b) => b.activity.localeCompare(a.activity) ||
    a.visitor.browserId.localeCompare(b.visitor.browserId)).map(item => item.visitor);
  const result = {logs};
  writeChunkedJsonCache_(cacheKey, result, 20);
  return selected(result);
}

/** Read one authorized browser's existing records. No credentials, anonymous data,
 * raw session tokens or private chat contents are joined into this response. */
function visitorProfileDetails_(browser, options) {
  if(typeof browser!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(browser))throw Error('ブラウザIDが不正です。');
  const ss=visitorAccessSpreadsheet_(),now=Date.now();
  const iso=value=>{if(value==null||value==='')return '';const d=new Date(value);return Number.isFinite(d.getTime())?d.toISOString():'';};
  const day=value=>{const stamp=iso(value);return stamp?new Date(Date.parse(stamp)+32400000).toISOString().slice(0,10):'';};
  const today=day(now), cutoff=day(now-29*86400000);
  const members=visitorGroup_(browser);
  // Scan in bounded chunks, then send at most 50 rows of each history per response.
  const pageSize=50;
  function matching(name,width,idCol,visit) {
    const sheet=ss.getSheetByName(name),last=sheet?sheet.getLastRow():0;
    if(last<2||sheet.getLastColumn()<idCol)return;
    const columns=Math.min(width,sheet.getLastColumn());
    for(let start=2;start<=last;start+=5000){
      const data=sheet.getRange(start,1,Math.min(5000,last-start+1),columns).getValues();
      for(const row of data)if(members.includes(String(row[idCol-1]||'')))visit(row);
    }
  }
  const kind=options.profileHistory||'',offset=Number.isSafeInteger(options.offset)?options.offset:0;
  const kinds=['logins','clicks','reports','appeals','filterReports','consents','noticeReads','sidebarDays'];
  if((kind&&!kinds.includes(kind))||offset<0||offset>1000000)throw Error('履歴の指定が不正です。');
  const out={browserId:browser,generatedAt:iso(now),histories:{}};
  const sorted=(rows,key='date')=>rows.sort((a,b)=>String(b[key]||'').localeCompare(String(a[key]||'')));
  function page(name,rows,key='date'){
    sorted(rows,key);const start=kind===name?offset:0;
    out.histories[name]={total:rows.length,offset:start,items:rows.slice(start,start+pageSize),nextOffset:start+pageSize<rows.length?start+pageSize:null};
  }
  const want=name=>!kind||kind===name;
  if(want('logins')){
    const rows=[];matching('VisitorLoginLogs',2,2,row=>{const date=iso(row[0]);if(date)rows.push({date});});
    page('logins',rows);
    if(!kind){
      const days=new Set(rows.map(r=>day(r.date)).filter(Boolean));
      out.loginActivity={today:rows.filter(r=>day(r.date)===today).length,last30Days:rows.filter(r=>day(r.date)>=cutoff&&day(r.date)<=today).length,activeDays30:Array.from(days).filter(d=>d>=cutoff&&d<=today).length};
    }
  }
  if(want('clicks')){
    const rows=[],links=new Map();let seconds=0,measured=0,todayClicks=0,monthClicks=0;
    matching(CLICK_LOG_SHEET_NAME,8,6,row=>{
      const date=iso(row[4]);if(!date)return;
      const duration=row[6]!==''&&row[6]!=null&&Number.isFinite(Number(row[6]))&&Number(row[6])>=0&&Number(row[6])<=86400?Number(row[6]):null;
      const title=String(row[2]||''),linkId=String(row[1]||'');
      rows.push({date,title,seconds:duration,returnedAt:iso(row[7])});
      if(duration!==null){seconds+=duration;measured++;}
      const d=day(date);if(d===today)todayClicks++;if(d>=cutoff&&d<=today)monthClicks++;
      const key=linkId||title;if(key){const item=links.get(key)||{title,count:0};item.count++;links.set(key,item);}
    });
    page('clicks',rows);
    if(!kind)out.clickActivity={totalSeconds:seconds,measured,averageSeconds:measured?Math.round(seconds/measured):null,today:todayClicks,last30Days:monthClicks,distinctLinks:links.size,topLinks:Array.from(links.values()).sort((a,b)=>b.count-a.count).slice(0,10)};
  }
  if(want('reports')){
    const rows=[];matching('LinkReports',5,4,row=>{if(row[0])rows.push({date:iso(row[1]),url:String(row[2]||''),checked:!!row[4],checkedAt:iso(row[4])});});page('reports',rows);
    if(!kind)out.uncheckedReports=rows.filter(r=>!r.checked).length;
  }
  if(want('appeals')){
    const rows=[];matching('BAN異議申し立て',3,2,row=>rows.push({date:iso(row[0]),message:String(row[2]||'')}));page('appeals',rows);
  }
  if(want('filterReports')){
    const rows=[];matching('FilterAccessReports',9,1,row=>{if(['allowed','blocked'].includes(row[4]))rows.push({date:iso(row[5]),filter:String(row[2]||''),school:String(row[3]||''),result:row[4],title:String(row[6]||'')});});page('filterReports',rows);
    if(!kind)out.filterActivity={allowed:rows.filter(r=>r.result==='allowed').length,blocked:rows.filter(r=>r.result==='blocked').length};
  }
  if(want('consents')){
    const rows=[];matching('VisitorTermsConsents',3,1,row=>rows.push({date:iso(row[2]),version:typeof row[1]==='number'&&row[1]===1?'1.0':String(row[1]||'')}));page('consents',rows);
    if(!kind)out.terms={version:VISITOR_TERMS_VERSION_,accepted:rows.some(r=>r.version===VISITOR_TERMS_VERSION_),acceptedAt:rows.find(r=>r.version===VISITOR_TERMS_VERSION_)?.date||''};
  }
  if(want('noticeReads')){
    const rows=[];matching('NoticeReads',3,2,row=>{if(row[0])rows.push({date:iso(row[2]),noticeId:String(row[0])});});page('noticeReads',rows);
  }
  if(want('sidebarDays')){
    const days=new Map();
    matching('RightSidebarUsage',5,5,row=>{
      const d=day(row[1]),ms=Number(row[3]);if(row[2]!=='VISITOR'||!d||!Number.isFinite(ms)||ms<0||ms>86400000)return;
      days.set(d,(days.get(d)||0)+ms);
    });
    const rows=Array.from(days,([date,ms])=>({date,ms}));
    page('sidebarDays',rows);
    if(!kind)out.sidebar=rows.length?{totalMs:rows.reduce((sum,r)=>sum+r.ms,0),todayMs:days.get(today)||0,last30DaysMs:rows.filter(r=>r.date>=cutoff&&r.date<=today).reduce((sum,r)=>sum+r.ms,0),activeDays:rows.length}:null;
  }
  if(!kind){
    const config=visitorDowntimeConfig_(browser),state=downtimeWindow_(config,now);
    out.downtime={enabled:config.enabled,start:config.start,end:config.end,active:state.active,invalid:!!state.invalid};
    const warning=visitorWarning_(browser);
    out.warning=warning?{message:warning.message,issuedAt:warning.issuedAt}:null;
    const profiles=visitorChatProfilesByBrowser_(ss);
    if(members.length>1)out.members=members.map(id=>{
      const p=profiles.get(id)||{};
      return {id,nickname:p.nickname,school:p.school,filter:p.filter,device:p.deviceInfo?.device,browser:p.deviceInfo?.browser};
    });
    const profile=profiles.get(browser)||members.map(id=>profiles.get(id)).find(Boolean);
    out.registration=profile?{nickname:profile.nickname,school:profile.school,filter:profile.filter,deviceInfo:profile.deviceInfo,updatedAt:profile.updatedAt}:null;
  }
  return out;
}


function storeSession_(role,token,generation,options) {
  const opts=options||{}, now=Date.now(), parent=opts.parentAdminToken||'';
  const currentGeneration=role==='VISITOR'?visitorSessionGeneration_():generation;
  let expiresAt=Math.min(sessionDeadline_(now),Number.isFinite(opts.expiresAt)?opts.expiresAt:Infinity);
  if(!(expiresAt>now))throw Error('ログインの有効期限が切れました。');
  let bindings=Object.assign({},opts.bindings||{});
  let value=currentGeneration+':'+expiresAt+(parent?':'+parent:'');
  if(expiresAt-now>SESSION_TTL_SECONDS*1000) {
    const durableBindings=Object.assign({},bindings);
    let ready=true;
    if(role==='ADMIN') {
      try { durableBindings['LINK_CORE_ADMIN_ACTIVITY_']=JSON.stringify(newAdminActivityActor_(opts.activityContext)); }
      catch (_) { ready=false; }
    }
    const durableValue=currentGeneration+':'+expiresAt+':'+parent+':night';
    if(ready&&persistNightSession_(token,role,durableValue,durableBindings,expiresAt)){
      value=durableValue;bindings=durableBindings;
    }else{
      expiresAt=Math.min(expiresAt,now+SESSION_TTL_SECONDS*1000);
      value=currentGeneration+':'+expiresAt+(parent?':'+parent:'');
    }
  }
  const cacheValues={['LINK_CORE_'+role+'_'+token]:value};
  for(const [key,binding] of Object.entries(bindings))cacheValues[key+token]=binding;
  CacheService.getScriptCache().putAll(cacheValues,sessionCacheSeconds_(expiresAt));
  return sessionInfo_(expiresAt);
}

function logoutCurrentSession(token) {
  requireLinkViewer_(token);
  if (isSessionValid_('ADMIN',token)) auditAdminOperation_(token,'logout');
  const browser = CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + token);
  if (browser) {
    try { visitorOnlineSnapshot_(token, browser, false, false); } catch (_) { /* Session revocation must still succeed. */ }
  }
  revokeNightSession_(token);
  CacheService.getScriptCache().removeAll(['LINK_CORE_ADMIN_' + token, 'LINK_CORE_ADMIN_ACTIVITY_' + token, 'LB_STAFF_DEVICE_V1_' + token, 'LB_DESK_OWNER_V1_' + token, 'LINK_CORE_VISITOR_' + token, 'LINK_CORE_VISITOR_DM_' + token, 'LINK_CORE_VISITOR_DM_VERSION_' + token, 'LINK_CORE_VISITOR_PROFILE_' + token, 'LINK_CORE_PROFILE_READY_' + token, 'LINK_CORE_VISITOR_BROWSER_' + token]);
  return { ok: true };
}

function checkViewerSession(token, browserId, browserSecret) {
  if (token === '' && typeof browserId === 'string') {
    const status={ok: true, banned: isVisitorBanned_(browserId), downtime:visitorDowntimeState_(browserId), warning:visitorWarning_(browserId)};
    if(typeof browserSecret==='string'&&!status.banned&&!status.downtime?.active&&!status.downtime?.invalid){
      try{status.loginSupport=loginSupportStatusForBrowser_(browserId,browserSecret);}catch(_){/* Support availability must not interrupt ordinary login. */}
    }
    return status;
  }
  requireLinkViewer_(token);
  const browser=CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_'+token);
  return { ok: true, downtime:browser?visitorDowntimeState_(browser):null, warning:browser?visitorWarning_(browser):null, termsStatus:browser?visitorTermsStatusForBrowser_(browser):null };
}

function logoutAllBrowsers(adminToken) {
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken, 'logoutAllBrowsers','logout');
    // Keep existing mobile chat grants on their original generation, even while the app is closed.
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('LB_MOBILE_CHAT_GENERATION_V1')) {
      props.setProperty('LB_MOBILE_CHAT_GENERATION_V1', sessionGeneration_());
    }
    props.setProperty(SESSION_GENERATION_PROPERTY, Utilities.getUuid());
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function requireLinkViewer_(token,feature) {
  if(isSessionValid_('ADMIN',token)){
    if(feature)deskRequire_(token,feature);
    return;
  }
  if(isSessionValid_('VISITOR',token))return;
  if (typeof token === 'string' && /^[0-9a-f-]{72}$/i.test(token)) {
    const browser = CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + token);
    if (isVisitorBanned_(browser)) throw new Error('このブラウザは利用を停止されています。管理者にお問い合わせください。');
  }
  securityEvent_('viewer_denied', 'VISITOR');
  throw new Error('閲覧にはサイトのパスワード認証が必要です。');
}

function authenticateAdminWithSupabase(accessToken, activityContext) {
  const generation = sessionGeneration_();
  const rateState = getAuthRateState_('ADMIN');
  checkAuthRateLimit_(rateState);
  if (typeof accessToken !== 'string' || accessToken.length > 16384 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(accessToken)) {
    throw new Error('Supabaseのログイン情報が不正です。');
  }
  const {url, props} = supabaseChatConfig_();
  const key = props.getProperty('LINK_CORE_SUPABASE_PUBLISHABLE_KEY');
  if (!key) throw new Error('Supabaseの公開キーが未設定です。');
  const response = UrlFetchApp.fetch(url + '/rest/v1/rpc/link_core_check_staff_login', {
    method:'post', headers:{apikey:key, Authorization:'Bearer ' + accessToken},
    contentType:'application/json', payload:'{}', muteHttpExceptions:true
  });
  const status = response.getResponseCode();
  if (status === 401 || status === 403 || (status === 200 && response.getContentText() !== 'true')) {
    recordAuthFailure_(rateState);
    throw new Error('管理者権限を確認できません。アカウント登録とAuth Hooksの設定を確認してください。');
  }
  if (status !== 200) throw new Error('Supabaseの管理者認証に接続できませんでした。');
  clearAuthFailures_(rateState);
  const token = Utilities.getUuid() + Utilities.getUuid();
  const session=storeSession_('ADMIN',token,generation,{activityContext,bindings:deskBinding_(activityContext)});
  session.staffAccess=deskLogin_(token);
  auditAdminLogin_(token, activityContext, 'Supabase認証');
  return {ok:true,token,...session};
}

function authenticateAdmin(password, includeLinks, activityContext) {
  const generation = sessionGeneration_();
  const rateState = getAuthRateState_('ADMIN');
  checkAuthRateLimit_(rateState);
  const properties = PropertiesService.getScriptProperties();
  if (typeof password === 'string' && password.startsWith('K:')) {
    const auditCredential = readAdminAuditCredential_(properties);
    const auditPassword = password.slice(2);
    if (auditCredential.hash === null && !auditCredential.legacy) throw new Error('管理者アクティビティのパスワードが未設定です。');
    if (!verifyAdminAuditPassword_(auditPassword, auditCredential)) {
      recordAuthFailure_(rateState, 'AUDIT');
      throw new Error('管理者アクティビティのパスワードが違います。');
    }

    if (auditPassword === properties.getProperty('LINK_CORE_ADMIN_PASSWORD')) throw new Error('通常管理者と監査用のパスワードは別の値に設定してください。');
    if (!activityContext || activityContext.supportsAuditLogin !== true) {
      throw new Error('この管理者画面は監査用ログインに未対応の古い版です。管理者ページを再読み込みしてから専用パスワードを入力してください。');
    }
    clearAuthFailures_(rateState);
    const auditToken = Utilities.getUuid() + Utilities.getUuid();
    // Bind the token to the value just verified, even if a rotation races this login.
    const auditGeneration = adminAuditCredentialGeneration_(auditCredential);
    if (auditGeneration !== auditGeneration_()) throw new Error('認証設定が更新されました。もう一度ログインしてください。');
    const session=storeSession_('AUDIT',auditToken,auditGeneration);
    return {ok:true,role:'audit',token:auditToken,...session};
  }
  const expected = PropertiesService.getScriptProperties().getProperty('LINK_CORE_ADMIN_PASSWORD');
  if (!expected) throw new Error('管理者パスワードが未設定です。Apps Script のスクリプト プロパティに LINK_CORE_ADMIN_PASSWORD を登録してください。');
  if (typeof password !== 'string' || !password || password !== expected) {
    recordAuthFailure_(rateState);
    throw new Error('管理者パスワードが違います。');
  }
  clearAuthFailures_(rateState);
  const token = Utilities.getUuid() + Utilities.getUuid();
  const session=storeSession_('ADMIN',token,generation,{activityContext,bindings:deskBinding_(activityContext)});
  session.staffAccess=deskLogin_(token);
  auditAdminLogin_(token, activityContext, 'パスワード認証');

  // 管理画面だけ、認証成功後に一覧を同じ応答で返す。メモ帳はトークンだけ受け取る。
  if (includeLinks === true) {
    try {
      const { links, categories } = getLinksForToken_(token, true);
      return { ok: true, token: token, ...session, links: links, categories: categories };
    } catch (error) {
      console.warn('LINK BASE initial admin links failed:', error);
      // 一覧の一時エラーで認証成功を取り消さない。管理画面から再取得できる。
    }
  }
  return {
    ok: true,
    token: token,
    ...session
  };
}

/** 書き込み系関数は必ずサーバー側で管理者トークンを検証する。 */
function requireAdmin_(token, activityMethod, feature) {
  if (typeof token !== 'string' || !token ||
      !isSessionValid_('ADMIN', token)) {
    securityEvent_('admin_denied', 'ADMIN');
    throw new Error('管理者ログインが必要です。ログインし直してください。');
  }
  if (feature) deskRequire_(token,feature);
  if (activityMethod) auditAdminOperation_(token, activityMethod);
}

function visitorChatReadSheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const sheet = ss.getSheetByName('AdminVisitorChatRead') || ss.insertSheet('AdminVisitorChatRead');
  if (!sheet.getLastRow()) sheet.appendRow(['管理者ブラウザID','メッセージID','既読日時']);
  return sheet;
}
function getAdminVisitorChatRead(browserId, adminToken) {
  requireAdmin_(adminToken,null,'publicChat|direct');
  if (!/^staff-[0-9a-f]{32}$/.test(String(browserId || ''))) throw new Error('管理者ブラウザIDが不正です。');
  const sheet = visitorChatReadSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return {ids:[]};
  return {ids:sheet.getRange(2,1,last-1,2).getDisplayValues().filter(row=>row[0]===browserId).map(row=>row[1]).slice(-1000)};
}
function markAdminVisitorChatRead(browserId, ids, adminToken) {
  requireAdmin_(adminToken,null,'publicChat|direct');
  if (!/^staff-[0-9a-f]{32}$/.test(String(browserId || '')) || !Array.isArray(ids) || ids.length>200 ||
      ids.some(id=>typeof id!=='string' || !/^[0-9a-f-]{36}$/i.test(id))) throw new Error('既読情報が不正です。');
  const lock = resourceLock_('receipts');lock.acquire(10000);
  try {
    const sheet = visitorChatReadSheet_();const last=sheet.getLastRow();
    const saved = new Set(last<2?[]:sheet.getRange(2,1,last-1,2).getDisplayValues().filter(row=>row[0]===browserId).map(row=>row[1]));
    const added = [...new Set(ids)].filter(id=>!saved.has(id));
    if (added.length) sheet.getRange(last+1,1,added.length,3).setValues(added.map(id=>[browserId,id,new Date()]));
    return {ok:true,ids:[...saved,...added].slice(-1000)};
  } finally {lock.releaseLock();}
}

const LINK_REPORT_SHEET = 'LinkReports';
function banAppealSheet_(create) {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(id);
  let sheet = spreadsheet.getSheetByName('BAN異議申し立て');
  if (!sheet && create) sheet = spreadsheet.insertSheet('BAN異議申し立て');
  if (sheet && create && !sheet.getLastRow()) sheet.appendRow(['受信日時', 'ブラウザID', '理由']);
  return sheet;
}

function submitBanAppeal(browserId, text) {
  const message = typeof text === 'string' ? text.trim() : '';
  if (!message || message.length > 1000) throw new Error('理由を1〜1000文字で入力してください。');
  if (!isVisitorBanned_(browserId)) throw new Error('利用停止中のブラウザから送信してください。');
  const lock = resourceLock_('appeals');
  lock.acquire(10000);
  try {
    if (!isVisitorBanned_(browserId)) throw new Error('利用停止は解除されています。ページを更新してください。');
    const sheet = banAppealSheet_(true);
    const last = sheet.getLastRow();
    if (last > 1) {
      const entries = sheet.getRange(2, 2, last - 1, 1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findAll();
      const latest = entries.reduce((highest, entry) => Math.max(highest, entry.getRow()), 0);
      if (latest && Date.now() - new Date(sheet.getRange(latest, 1).getValue()).getTime() < 86400000) {
        throw new Error('このブラウザからは送信済みです。次の送信は24時間後にできます。');
      }
    }
    sheet.appendRow([new Date(), safeCell_(String(browserId)), safeCell_(message)]);
    SpreadsheetApp.flush();
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function getBanAppeals(adminToken) {
  requireAdmin_(adminToken,null,'ban');
  const sheet = banAppealSheet_(false);
  const last = sheet ? sheet.getLastRow() : 0;
  if (last < 2) return {logs: []};
  const count = Math.min(last - 1, 200);
  return {logs: sheet.getRange(last - count + 1, 1, count, 3).getValues().reverse()
    .map(([date, browserId, message]) => ({
      date: toIso_(date),
      browserId: String(browserId),
      message: String(message),
      banned: isVisitorBanned_(String(browserId))
    }))};
}

function linkReportSheet_(create) {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(LINK_REPORT_SHEET);
  if (!sheet && create) sheet = ss.insertSheet(LINK_REPORT_SHEET);
  if (sheet && !sheet.getLastRow()) sheet.appendRow(['ID', '報告日時', 'URL', 'ブラウザID', '確認日時']);
  return sheet;
}
function submitLinkReport(url, browserId, visitorToken) {
  if (!isSessionValid_('VISITOR', visitorToken)) throw new Error('利用者ログインが必要です。');
  const value = String(url || '').trim();
  if (value.length > 2048 || !/^https?:\/\//i.test(value)) throw new Error('http:// または https:// のURLを入力してください。');
  if (!/^https?:\/\/[^\s/@?#]+(?:[/?#]|$)/i.test(value) || /[\s\u0000-\u001f]/.test(value)) {
    throw new Error('URLの形式が正しくありません。');
  }
  const browser = visitorProfileBrowser_(browserId, visitorToken);
  const lock = resourceLock_('reports'); lock.acquire(10000);
  try { linkReportSheet_(true).appendRow([Utilities.getUuid(), new Date(), safeCell_(value), safeCell_(browser), '']); }
  finally { lock.releaseLock(); }
  return {ok:true};
}
function getLinkReports(options, adminToken) {
  if(typeof options==='string'&&adminToken===undefined){adminToken=options;options={};}
  requireAdmin_(adminToken,null,'reports');
  const bannedCount = activeBanCount_();
  const sheet = linkReportSheet_(false);
  if (!sheet || sheet.getLastRow() < 2) return {reports:[], unread:0, bannedCount};
  const last = sheet.getLastRow();
  const rows = sheet.getRange(2, 1, last - 1, 5).getValues();
  const unread=rows.filter(row=>row[0] && !row[4]).length;
  if(options?.summary===true)return {bannedCount,unread};
  return {bannedCount, unread,
    reports:rows.slice(-200).reverse().filter(row=>row[0]).map(row=>({id:String(row[0]), date:toIso_(row[1]), url:String(row[2]), browserId:String(row[3]), checked:!!row[4]}))};
}
function markLinkReportChecked(id, checkedOrToken, adminToken) {
  const checked = typeof checkedOrToken === 'boolean' ? checkedOrToken : true;
  if (typeof checkedOrToken !== 'boolean') adminToken = checkedOrToken;
  requireAdmin_(adminToken, 'markLinkReportChecked','reports');
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw new Error('報告IDが不正です。');
  const lock = resourceLock_('reports'); lock.acquire(10000);
  try {
    const sheet = linkReportSheet_(false);
    if (!sheet) throw new Error('報告が見つかりません。');
    const found = sheet.getRange(2, 1, Math.max(1, sheet.getLastRow()-1), 1).createTextFinder(id).matchEntireCell(true).findNext();
    if (!found) throw new Error('報告が見つかりません。');
    sheet.getRange(found.getRow(), 5).setValue(checked ? new Date() : '');
    return {ok:true};
  } finally { lock.releaseLock(); }
}

/**
 * 画面表示用に全リンクを返す。
 */
function getLinksForToken_(viewerToken, knownIsAdmin, performanceData, knownProfile) {
  const isAdmin = typeof knownIsAdmin === 'boolean'
    ? knownIsAdmin
    : isSessionValid_('ADMIN', viewerToken);

  if (!isAdmin && (knownProfile ? !visitorProfileComplete_(knownProfile) : visitorProfileRequired_(viewerToken))) return {links:[], categories:[], profileRequired:true};
  if (!isAdmin && visitorReplyGate_(viewerToken)) return {links:[], categories:[], replyRequired:true};
  const cacheStartedAt = Date.now();
  let result = readChunkedJsonCache_('LINK_CORE_LINKS_ALL_V4');
  if (performanceData) {
    performanceData.cacheReadMs = Date.now() - cacheStartedAt;
    performanceData.cacheHit = !!result;
  }

  if (!result) {
    const sheetStartedAt = Date.now();
    result = readLinksForDisplay_();
    if (performanceData) performanceData.sheetReadMs = Date.now() - sheetStartedAt;
    const cacheWriteStartedAt = Date.now();
    writeChunkedJsonCache_('LINK_CORE_LINKS_ALL_V4', result, LINKS_CACHE_TTL_SECONDS);
    if (performanceData) performanceData.cacheWriteMs = Date.now() - cacheWriteStartedAt;
  } else if (performanceData) {
    performanceData.sheetReadMs = 0;
    performanceData.cacheWriteMs = 0;
  }

  // キャッシュはサーバー内に全件を保持し、利用者には返却直前に公開リンクだけを渡す。
  if (!isAdmin) {
    const filterStartedAt = Date.now();
    const profile=knownProfile || getVisitorChatProfile(visitorProfileBrowser_('',viewerToken),viewerToken);
    const visibleLinks = result.links.filter(link => linkVisibleForFilter_(link,profile.filter));
    const filtered = {
      links: visibleLinks,
      categories: Array.from(new Set(visibleLinks.map(link => link.category).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ja'))
    };
    if (performanceData) performanceData.filterMs = Date.now() - filterStartedAt;
    return filtered;
  }
  if (performanceData) performanceData.filterMs = 0;
  return result;
}

/** Terms version and grace period use the same JST first-login day number as the directory. */
const VISITOR_TERMS_VERSION_='1.0';
function visitorTermsDay_(value){
 const time=value instanceof Date?value.getTime():new Date(value).getTime();
 return Number.isFinite(time)?Math.floor((time+9*3600000)/86400000):null;
}
function visitorTermsSheet_(ss,create){
 let sheet=ss.getSheetByName('VisitorTermsConsents');
 if(!sheet&&create){sheet=ss.insertSheet('VisitorTermsConsents');sheet.appendRow(['ブラウザID','規約バージョン','同意日時']);}
 return sheet;
}
function visitorTermsStatusForBrowser_(browser, fresh){
 const today=visitorTermsDay_(new Date()),version=VISITOR_TERMS_VERSION_;
 const cache=CacheService.getScriptCache(),key='LINK_BASE_TERMS_'+version+'_'+today+'_'+browser;
 if(!fresh){const cached=cache.get(key);if(cached){try{const status=JSON.parse(cached);if(status.version===version&&(status.accepted===true||status.required===false))return status;}catch(_){}}}
 const ss=visitorAccessSpreadsheet_();
 let first=null,accepted=false;
 const logs=ss.getSheetByName('VisitorLoginLogs');
 if(logs&&logs.getLastRow()>1){
  const rows=logs.getRange(2,2,logs.getLastRow()-1,1).createTextFinder(browser).matchEntireCell(true).matchCase(true).findAll();
  if(rows.length){
   const indices=rows.map(cell=>cell.getRow()),start=indices.reduce((a,b)=>Math.min(a,b)),end=indices.reduce((a,b)=>Math.max(a,b));
   const dates=logs.getRange(start,1,end-start+1,1).getValues();
   indices.forEach(row=>{const day=visitorTermsDay_(dates[row-start][0]);if(day!==null&&day<=today&&(first===null||day<first))first=day;});
  }
 }
 const loginDayNumber=first===null?1:today-first+1;
 const consents=visitorTermsSheet_(ss,false);
 if(consents&&consents.getLastRow()>1){
  const rows=consents.getRange(2,1,consents.getLastRow()-1,1).createTextFinder(browser).matchEntireCell(true).matchCase(true).findAll();
  if(rows.length){
   const indices=rows.map(cell=>cell.getRow()),start=indices.reduce((a,b)=>Math.min(a,b)),end=indices.reduce((a,b)=>Math.max(a,b));
   const versions=consents.getRange(start,2,end-start+1,1).getValues();
   // Preserve historical numeric version 1 as a valid 1.0 consent.
   accepted=indices.some(row=>{const stored=versions[row-start][0];return stored===version||(version==='1.0'&&typeof stored==='number'&&stored===1);});
  }
 }
 const result={version,loginDayNumber,accepted,required:loginDayNumber>=4&&!accepted};
 // Do not cache a required/unaccepted result: a concurrent read must not hide a newly saved consent.
 if(!result.required)cache.put(key,JSON.stringify(result),300);
 return result;
}
function acceptVisitorTerms(version,visitorToken){
 const browser=visitorProfileBrowser_('',visitorToken);
 if(version!==VISITOR_TERMS_VERSION_)throw new Error('最新の利用規約を確認してください。');
 const lock=resourceLock_('terms');lock.acquire(10000);
 try{
  visitorProfileBrowser_(browser,visitorToken);
  const status=visitorTermsStatusForBrowser_(browser,true);
  if(!status.accepted){
   const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
   const sheet=visitorTermsSheet_(ss,true),row=sheet.getLastRow()+1;
   if(row>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),1);
   sheet.getRange(row,2).setNumberFormat('@');
   sheet.getRange(row,1,1,3).setValues([[browser,version,new Date()]]);
   SpreadsheetApp.flush();
  }
  status.accepted=true;status.required=false;
  CacheService.getScriptCache().put('LINK_BASE_TERMS_'+version+'_'+visitorTermsDay_(new Date())+'_'+browser,JSON.stringify(status),300);
  return status;
 }finally{lock.releaseLock();}
}

/**
 * A random 256-bit per-attempt proof joins two independent GAS requests.
 * It is never a session token. No client-selected token is accepted or issued.
 * Cache entries contain only server-issued tokens and expire automatically.
 */
function parallelVisitorLoginKey_(attempt,browserId,browserSecret){
  if(typeof attempt!=='string'||! /^[0-9a-f]{64}$/.test(attempt)||
     typeof browserId!=='string'||! /^[A-Za-z0-9_-]{8,100}$/.test(browserId)||
     typeof browserSecret!=='string'||(browserSecret!==''&&! /^[0-9a-f]{64}$/.test(browserSecret)))return '';
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,attempt+'|'+browserId+'|'+browserSecret)
    .map(byte=>('0'+(byte&255).toString(16)).slice(-2)).join('');
  return 'LINK_CORE_PARALLEL_LOGIN_'+digest;
}
function writeParallelVisitorLogin_(key,token,phase){
  try{CacheService.getScriptCache().put(key,JSON.stringify({token,phase}),60);return true;}
  catch(_){return false;}
}
function readParallelVisitorLogin_(key){
  try{
    const value=JSON.parse(CacheService.getScriptCache().get(key)||'null');
    if(value&&typeof value.token==='string'&&(value.phase==='verified'||value.phase==='complete'))return value;
  }catch(_){}
  return null;
}
function awaitParallelVisitorLogin_(key,expectedToken,complete,deadline){
  // Do not hold a ScriptLock or run indefinitely while the other RPC executes.
  // GAS may schedule the two calls serially; return a normal fallback in that case.
  do{
    const state=readParallelVisitorLogin_(key);
    if(state){
      if(expectedToken&&state.token!==expectedToken)return null;
      if(!complete||state.phase==='complete')return state;
    }
    if(Date.now()>=deadline)break;
    Utilities.sleep(250);
  }while(Date.now()<deadline);
  return null;
}
function parallelVisitorLinks_(attempt){
  // A password check prevents arbitrary unauthenticated callers from starting
  // expensive work. Only authenticateVisitor can publish the trusted handoff.
  if(!attempt||typeof attempt!=='object')return {parallelPending:true};
  const expected=PropertiesService.getScriptProperties().getProperty('LINK_CORE_VISITOR_PASSWORD');
  if(!expected||typeof attempt.password!=='string'||attempt.password!==expected)return {parallelPending:true};
  const key=parallelVisitorLoginKey_(attempt.id,attempt.browserId,attempt.browserSecret);
  if(!key)return {parallelPending:true};
  const deadline=Date.now()+6000;
  const verified=awaitParallelVisitorLogin_(key,'',false,deadline);
  if(!verified)return {parallelPending:true};
  const token=verified.token;
  // This verifies the actual server-issued token and its canonical browser.
  const browser=visitorProfileBrowser_(attempt.browserId,token);
  // Overlap profile and actual link retrieval/filtering with the authentication
  // RPC's history/counter and warning work. Keep all prepared data server-side.
  const profile=readVisitorChatProfile_(browser,token);
  const preparedLinks=getLinksForToken_(token,false,null,profile);
  const complete=awaitParallelVisitorLogin_(key,token,true,deadline);
  if(!complete)return {parallelPending:true};
  visitorProfileBrowser_(browser,token);
  // Terms are checked only after the login record is complete. No prepared
  // links are returned if consent/profile/reply/session gates are not satisfied.
  const result=visitorLinksForValidatedSession_(token,browser,true,profile,preparedLinks);
  result.loginAttempt=attempt.id;
  return result;
}

function getLinks(viewerToken, options) {
  if(viewerToken===''&&options&&options.parallelLogin)return parallelVisitorLinks_(options.parallelLogin);
  const startedAt = Date.now();
  // トークン種別を一度だけ確認し、後続処理で同じCacheService照会を繰り返さない。
  const authStartedAt = Date.now();
  const isAdmin = typeof viewerToken === 'string' && viewerToken &&
    isSessionValid_('ADMIN', viewerToken);
  const isVisitor = isAdmin || (typeof viewerToken === 'string' && viewerToken &&
    isSessionValid_('VISITOR', viewerToken));
  const authMs = Date.now() - authStartedAt;
  if (!isVisitor) throw new Error('閲覧にはサイトのパスワード認証が必要です。');

  if(!isAdmin){
    // The visitor token has already passed generation, parent, BAN and downtime checks.
    const browser=CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_'+viewerToken);
    if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browser||'')))throw new Error('ログイン情報を確認できません。再ログインしてください。');
    return visitorLinksForValidatedSession_(viewerToken,browser,options && options.visitorBootstrap===true);
  }
  const performanceData = { authMs: authMs };
  const memberId=deskMemberId_(viewerToken);
  const result = {...getLinksForToken_(viewerToken, true, performanceData),staffAccess:deskSnapshot_(memberId,deskMember_(memberId),viewerToken)};
  if (performanceData) {
    performanceData.serverTotalMs = Date.now() - startedAt;
    performanceData.linkCount = result.links.length;
    result._performance = performanceData;
  }
  if(isAdmin){result.publicationRulesVersion=1;try{result.publicationFilters=linkPublicationOptions_();}catch(_){result.publicationFilters=[];}}
  return result;
}

/** Only called after server-side validation; never exposed as a bridge RPC. */
function visitorProfileComplete_(profile) {
  return !!(profile && String(profile.school||'').trim() && String(profile.filter||'').trim() &&
    !profile.schoolCorrectionRequired && !profile.filterCorrectionRequired);
}
function visitorLinksForValidatedSession_(token,browser,bootstrap,knownProfile,preparedLinks) {
  const termsStatus=visitorTermsStatusForBrowser_(browser);
  if(termsStatus.required && !bootstrap)return {links:[],categories:[],termsRequired:true,termsStatus};
  // Read once within this request; do not trust client-supplied profile/filter or cache a stale profile.
  const profile=knownProfile || readVisitorChatProfile_(browser,token);
  CacheService.getScriptCache().put('LINK_CORE_PROFILE_READY_'+token,visitorProfileComplete_(profile)?'1':'0',SESSION_TTL_SECONDS);
  const result=termsStatus.required
    ? {links:[],categories:[],termsRequired:true,termsStatus}
    : (preparedLinks || getLinksForToken_(token,false,null,profile));
  if(!result.termsRequired&&!result.profileRequired&&!result.replyRequired)
    result.blockedLinkIds=visitorBlockedLinkIds_(browser,profile.filter,result.links);
  // Preserve the original reply/profile gates and recheck the session before exposing the data.
  visitorProfileBrowser_(browser,token);
  if(visitorReplyGate_(token)){
    result.links=[];result.categories=[];delete result.blockedLinkIds;result.replyRequired=true;
  }
  if(bootstrap){result.bootstrapVersion=1;result.profile=profile;result.termsStatus=termsStatus;}
  return result;
}

/**
 * リンクを新規作成または更新する。
 */
function saveLink(input, adminToken) {
  requireAdmin_(adminToken, 'saveLink','add|edit');
  if (!input || typeof input !== 'object') {
    throw new Error('リンクの入力内容がありません。');
  }

  const lock = resourceLock_('links');
  lock.acquire(10000);

  try {
    const sheet = ensureSheet_();
    const columns = getColumnMap_(sheet);
    const now = new Date();

    const id = cleanText_(input.id, 200) || Utilities.getUuid();
    const title = cleanText_(input.title, 200);
    const url = normalizeUrl_(input.url);
    const category = cleanText_(input.category, 50);
    const memo = cleanText_(input.memo, 10000);

    if (!title) throw new Error('タイトルを入力してください。');

    const lastRow = sheet.getLastRow();
    const width = sheet.getLastColumn();
    let targetRow = 0;
    let rowValues = new Array(width).fill('');
    let createdAt = now;

    if (lastRow >= 2) {
      const ids = sheet
        .getRange(2, columns['ID'], lastRow - 1, 1)
        .getDisplayValues();

      for (let i = 0; i < ids.length; i++) {
        if (ids[i][0] === id) {
          targetRow = i + 2;
          // 既存行の値を保持し、HEADERS以外の列を壊さない
          rowValues = sheet.getRange(targetRow, 1, 1, width).getValues()[0];
          createdAt = rowValues[columns['作成日時'] - 1] || now;
          break;
        }
      }
    }


    // New links already have a client-generated ID. Only the stored row determines the operation.
    requireAdmin_(adminToken,null,targetRow?'edit':'add');
    let firstPublishedAt=targetRow ? (rowValues[columns['初回公開日時']-1]||'') : '未公開';
    if(firstPublishedAt==='未公開'&&input.visibleToVisitors!==false)firstPublishedAt=now;
    const action = targetRow ? '編集' : '追加';
    if (!targetRow) targetRow = lastRow + 1;

    const valuesByHeader = {
      'ID': id,
      'タイトル': safeCell_(title),
      'URL': url,
      'カテゴリ': safeCell_(category),
      'メモ': safeCell_(memo),
      'サムネイルURL': input.thumbnailUrl===undefined ? String(rowValues[columns['サムネイルURL']-1]||'') : normalizeThumbnailUrl_(input.thumbnailUrl),
      '利用者に公開': input.visibleToVisitors !== false,
      '非公開フィルター': JSON.stringify(normalizeExcludedFilters_(input.excludedFilters===undefined?(parseExcludedFilters_(rowValues[columns['非公開フィルター']-1])||[]):input.excludedFilters)),
      '開き方': input.openMode === 'external' ? 'external' : 'internal',
      'NEWラベル': input.isNew === true,
      '作成日時': createdAt,
      '初回公開日時': firstPublishedAt,
      '更新日時': now
    };

    if(Object.prototype.hasOwnProperty.call(input,'expectedUpdatedAt') && (action==='編集' ? input.expectedUpdatedAt!==toIso_(rowValues[columns['更新日時']-1]) : input.expectedUpdatedAt!==null)) {
      const same=action==='編集'&&Object.keys(valuesByHeader).filter(h=>!['作成日時','更新日時','初回公開日時'].includes(h)).every(h=>String(rowValues[columns[h]-1]??'')===String(valuesByHeader[h]??''));
      if(same)return refreshLinksCacheFromSheet_(sheet);
      throw new Error('別の変更が保存されています。入力を保持したまま最新の内容を確認してください。');
    }
    Object.keys(valuesByHeader).forEach(header => {
      rowValues[columns[header] - 1] = valuesByHeader[header];
    });

    sheet.getRange(targetRow, 1, 1, width).setValues([rowValues]);
    recordLinkOperation_(sheet, action, id, title);

    invalidateLinksCache_();
    return refreshLinksCacheFromSheet_(sheet);
  } finally {
    lock.releaseLock();
  }
}


/** Rename a real category and all its descendants without changing link IDs or URLs. */
function planLinkFolderRename_(rows,source,newName){
  const path=value=>String(value||'').split('/').map(part=>part.trim()).filter(Boolean).join('/');
  if(typeof source!=='string'||source!==path(source)||!source||source==='__uncategorized__'||typeof newName!=='string')throw Error('フォルダ名が不正です。');
  const name=newName.trim();
  if(!name||name.includes('/')||/[\u0000-\u001f\u007f]/.test(name)||name==='__uncategorized__')throw Error('フォルダ名に使用できない文字が含まれています。');
  const parts=source.split('/');parts.pop();parts.push(name);
  const destination=parts.join('/');
  if(destination.length>50)throw Error('フォルダの階層を含めて50文字以内にしてください。');
  if(destination===source)return {destination,changes:[]};
  const contains=(value,prefix)=>value===prefix||value.startsWith(prefix+'/');
  if(rows.some(row=>contains(path(row.category),destination)))throw Error('同じ階層に同名のフォルダがあります。');
  const changes=[];
  rows.forEach(row=>{
    const old=path(row.category);
    if(!contains(old,source))return;
    const category=destination+old.slice(source.length);
    if(category.length>50)throw Error('子フォルダを含めた名前が50文字を超えます。');
    changes.push({row:row.row,category});
  });
  if(!changes.length)throw Error('対象のフォルダが見つかりません。画面を更新してください。');
  return {destination,changes};
}
function renameLinkFolder(source,newName,adminToken){
  requireAdmin_(adminToken,'renameLinkFolder','edit');
  const lock=resourceLock_('links');lock.acquire(10000);
  let writing=false;
  try{
    requireAdmin_(adminToken,null,'edit');
    const sheet=ensureSheet_(),columns=getColumnMap_(sheet),last=sheet.getLastRow();
    if(last<2)throw Error('対象のフォルダが見つかりません。');
    const catCol=columns['カテゴリ'],updatedCol=columns['更新日時'],idCol=columns['ID'];
    const categories=sheet.getRange(2,catCol,last-1,1).getValues();
    const ids=sheet.getRange(2,idCol,last-1,1).getValues();
    const rows=categories.map((r,i)=>({row:i+2,category:r[0]})).filter(r=>ids[r.row-2][0]!==''&&ids[r.row-2][0]!=null);
    const plan=planLinkFolderRename_(rows,source,newName);
    if(!plan.changes.length)return {...refreshLinksCacheFromSheet_(sheet),renamedFolder:plan.destination,renamedCount:0};
    // Use a single category-column write for the entire rename. Preserve formulas and values on all untouched rows.
    const first=plan.changes[0].row,end=plan.changes[plan.changes.length-1].row;
    const range=sheet.getRange(first,catCol,end-first+1,1),formulas=range.getFormulas();
    const changed=new Map(plan.changes.map(x=>[x.row,x.category]));
    const literal=value=>typeof value==='string'?(value.startsWith("'")?"'"+value:safeCell_(value)):value;
    const values=categories.slice(first-2,end-1).map((row,i)=>[changed.has(first+i)?literal(changed.get(first+i)):(formulas[i][0]||literal(row[0]))]);
    const columnLetter=n=>{let s='';for(;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
    const updatedLetter=columnLetter(updatedCol),updatedRanges=[];
    let start=first,prev=first;
    for(const item of plan.changes.slice(1)){
      if(item.row===prev+1){prev=item.row;continue;}
      updatedRanges.push(updatedLetter+start+':'+updatedLetter+prev);start=prev=item.row;
    }
    updatedRanges.push(updatedLetter+start+':'+updatedLetter+prev);
    writing=true;
    range.setValues(values);
    sheet.getRangeList(updatedRanges).setValue(new Date());
    SpreadsheetApp.flush();
    invalidateLinksCache_();
    recordLinkOperation_(sheet,'フォルダ名変更','',source+' → '+plan.destination);
    return {...refreshLinksCacheFromSheet_(sheet),renamedFolder:plan.destination,renamedCount:plan.changes.length};
  }finally{
    if(writing)invalidateLinksCache_();
    lock.releaseLock();
  }
}

const VISITOR_FAVORITES_SHEET = 'VisitorFavorites';
const CLICK_BROWSER_NAMES_SHEET = 'ClickBrowserNames';

function twoColumnRecordsSheet_(name, headers, create) {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(id);
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet && create) sheet = spreadsheet.insertSheet(name);
  if (create && sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, 2).setValues([headers]);
  return sheet;
}

function matchingRecordRows_(sheet, key) {
  const last = sheet ? sheet.getLastRow() : 0;
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, 1).createTextFinder(key).matchCase(true).matchEntireCell(true).findAll();
}

function visitorFavoritesProfile_(secret, token) {
  if (typeof token !== 'string' || !token || !isSessionValid_('VISITOR', token)) {
    throw new Error('閲覧にはサイトのパスワード認証が必要です。');
  }
  if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/.test(secret)) {
    throw new Error('お気に入りを利用するにはブラウザで保存を許可してください。');
  }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'favorites:' + secret, Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}

function getVisitorFavorites(secret, token) {
  const profile = visitorFavoritesProfile_(secret, token);
  const sheet = twoColumnRecordsSheet_(VISITOR_FAVORITES_SHEET, [], false);
  const last = sheet ? sheet.getLastRow() : 0;
  if (last < 2) return {ids: []};
  const rows = sheet.getRange(2, 1, last - 1, 2).getDisplayValues();
  return {ids: rows.filter(row => row[0] === 'visitor-' + profile).map(row => row[1])};
}

function setVisitorFavorite(linkId, favorite, secret, token) {
  const profile = 'visitor-' + visitorFavoritesProfile_(secret, token);
  const id = cleanText_(linkId, 200);
  if (!id || typeof favorite !== 'boolean') throw new Error('お気に入りの指定が不正です。');
  const lock = resourceLock_('links');
  lock.acquire(10000);
  try {
    visitorFavoritesProfile_(secret, token);
    if (favorite && !getLinksForToken_(token, false).links.some(link => link.id === id)) {
      throw new Error('利用者に公開されているリンクが見つかりません。');
    }
    const sheet = twoColumnRecordsSheet_(VISITOR_FAVORITES_SHEET, ['利用者', 'リンクID'], favorite);
    const last = sheet ? sheet.getLastRow() : 0;
    const records = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 2).getDisplayValues();
    const rows = [];
    records.forEach((row, index) => {
      if (row[0] === profile && row[1] === id) rows.push(index + 2);
    });
    if (favorite && !rows.length) sheet.appendRow([profile, safeCell_(id)]);
    if (!favorite) rows.reverse().forEach(row => sheet.deleteRow(row));
    return {ok: true, favorite};
  } finally {
    lock.releaseLock();
  }
}

/**
 * リンクを削除する。行を即座に消すのではなく、まず Trash シートへ移動する。
 * Trash への保存に失敗した場合は Links から削除しない（誤削除の防止）。
 * 管理画面の「元に戻す」は restoreTrash で Trash から Links へ戻す。
 */
function deleteLink(id, adminToken) {
  requireAdmin_(adminToken, 'deleteLink','remove');
  const linkId = cleanText_(id, 200);
  if (!linkId) throw new Error('削除するリンクIDがありません。');

  const lock = resourceLock_('links');
  lock.acquire(10000);

  try {
    const sheet = ensureSheet_();
    const columns = getColumnMap_(sheet);
    const lastRow = sheet.getLastRow();

    if (lastRow >= 2) {
      const ids = sheet
        .getRange(2, columns['ID'], lastRow - 1, 1)
        .getDisplayValues();

      for (let i = ids.length - 1; i >= 0; i--) {
        if (ids[i][0] === linkId) {
          const targetRow = i + 2;
          const rowValues = sheet.getRange(targetRow, 1, 1, sheet.getLastColumn()).getValues()[0];
          // Trash へ先に保存してから Links から削除する。
          moveRowToTrash_(rowValues, columns);
          sheet.deleteRow(targetRow);
          recordLinkOperation_(sheet, '削除', linkId, rowValues[columns['タイトル'] - 1]);
          break;
        }
      }
    }

    invalidateLinksCache_();
    return refreshLinksCacheFromSheet_(sheet);
  } finally {
    lock.releaseLock();
  }
}


/* ゴミ箱：削除したリンクを Trash シートへ退避し、復元・完全削除できるようにする。
   対象は通常リンクのみ。公式リンク（OfficialLinks）の削除は従来どおり即削除のまま。 */
const TRASH_SHEET_NAME = 'Trash';
const TRASH_HEADERS = ['ID', 'タイトル', 'URL', 'カテゴリ', 'メモ', 'お気に入り', '作成日時', '更新日時', '利用者に公開', '開き方', 'NEWラベル', '削除日時', '非公開フィルター', 'サムネイルURL', '初回公開日時'];

function ensureTrashSheet_() {
  const spreadsheetId = PropertiesService
    .getScriptProperties()
    .getProperty(SPREADSHEET_PROPERTY);
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  let sheet = spreadsheet.getSheetByName(TRASH_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(TRASH_SHEET_NAME);
  const lastColumn = sheet.getLastColumn();
  if (lastColumn === 0) {
    sheet.getRange(1, 1, 1, TRASH_HEADERS.length).setValues([TRASH_HEADERS]);
  } else {
    const existing = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
    TRASH_HEADERS.forEach(header => {
      if (existing.indexOf(header) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
        existing.push(header);
      }
    });
  }
  return sheet;
}

function getTrashColumnMap_(sheet) {
  const lastColumn = sheet.getLastColumn();
  if (lastColumn < 1) throw new Error('Trashシートのヘッダーがありません。');
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
  const map = {};
  headers.forEach((header, index) => {
    if (header) map[header] = index + 1;
  });
  TRASH_HEADERS.forEach(header => {
    if (!map[header]) throw new Error('Trashシートに必要な列がありません: ' + header);
  });
  return map;
}

function rowToTrashValues_(rowValues, columns) {
  const get=header=>rowValues[columns[header]-1];
  return TRASH_HEADERS.map(header=>header==='削除日時'?new Date():(get(header)??''));
}

/** Links の1行分を Trash シートへ追加する。deleteLink 内（ロック取得中）から呼ぶ。 */
function moveRowToTrash_(rowValues, columns) {
  const trashSheet = ensureTrashSheet_();
  const width = Math.max(TRASH_HEADERS.length, trashSheet.getLastColumn());
  const values = rowToTrashValues_(rowValues, columns), mapped=new Array(width).fill(''), trashColumns=getTrashColumnMap_(trashSheet);
  TRASH_HEADERS.forEach((header,index)=>{mapped[trashColumns[header]-1]=values[index];});
  trashSheet.appendRow(mapped);
}

function trashRowToItem_(row, columns) {
  const get = header => row[columns[header] - 1];
  const favorite = get('お気に入り');
  return {
    id: String(get('ID') || ''),
    title: String(get('タイトル') || ''),
    url: String(get('URL') || ''),
    category: String(get('カテゴリ') || ''),
    memo: String(get('メモ') || ''),
    thumbnailUrl: String(get('サムネイルURL') || ''),
    favorite: favorite === true || String(favorite).toLowerCase() === 'true',
    visibleToVisitors: get('利用者に公開') === true || String(get('利用者に公開')).toLowerCase() === 'true',
    excludedFilters: parseExcludedFilters_(get('非公開フィルター')),
    openMode: String(get('開き方') || 'internal').toLowerCase() === 'external' ? 'external' : 'internal',
    isNew: get('NEWラベル') === true || String(get('NEWラベル')).toLowerCase() === 'true',
    createdAt: toIso_(get('作成日時')),
    firstPublishedAt: get('初回公開日時')==='未公開'?'':toIso_(get('初回公開日時')),
    updatedAt: toIso_(get('更新日時')),
    deletedAt: toIso_(get('削除日時'))
  };
}

/** ゴミ箱の一覧を返す（新しい削除順）。管理者のみ。 */
function getTrash(adminToken) {
  requireAdmin_(adminToken,null,'trash');
  const sheet = ensureTrashSheet_();
  const columns = getTrashColumnMap_(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { trash: [] };
  const width = sheet.getLastColumn();
  const rows = sheet.getRange(2, 1, lastRow - 1, width).getValues();
  const trash = rows
    .filter(row => String(row[columns['ID'] - 1] || '') !== '')
    .map(row => trashRowToItem_(row, columns))
    .reverse();
  return { trash: trash };
}

/**
 * ゴミ箱の1件を Links へ復元する。作成日時・更新日時も元のまま戻す。
 * 同じIDのリンクが既に Links にある場合は、重複を避けるため復元せずエラーにする。
 * 戻り値は getLinks と同じ形（{links, categories}）で、管理画面の apply() がそのまま使える。
 */
function restoreTrash(id, adminToken) {
  requireAdmin_(adminToken, 'restoreTrash','trash');
  const trashId = cleanText_(id, 200);
  if (!trashId) throw new Error('復元するリンクIDがありません。');

  const lock = resourceLock_('links');
  lock.acquire(10000);

  try {
    const trashSheet = ensureTrashSheet_();
    const trashColumns = getTrashColumnMap_(trashSheet);
    const trashLastRow = trashSheet.getLastRow();
    let trashRowIndex = -1;
    let trashRowValues = null;
    if (trashLastRow >= 2) {
      const ids = trashSheet
        .getRange(2, trashColumns['ID'], trashLastRow - 1, 1)
        .getDisplayValues();
      for (let i = 0; i < ids.length; i++) {
        if (ids[i][0] === trashId) {
          trashRowIndex = i + 2;
          trashRowValues = trashSheet.getRange(trashRowIndex, 1, 1, trashSheet.getLastColumn()).getValues()[0];
          break;
        }
      }
    }
    if (trashRowIndex === -1) throw new Error('ゴミ箱にそのリンクがありません。');

    const sheet = ensureSheet_();
    const columns = getColumnMap_(sheet);
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, columns['ID'], lastRow - 1, 1).getDisplayValues();
      for (let i = 0; i < ids.length; i++) {
        if (ids[i][0] === trashId) throw new Error('同じIDのリンクが既にあります。ゴミ箱の項目を削除してから再登録してください。');
      }
    }

    const width = sheet.getLastColumn();
    const rowValues = new Array(width).fill('');
    TRASH_HEADERS.forEach(header => {
      if (header === '削除日時' || !columns[header]) return;
      rowValues[columns[header] - 1] = trashRowValues[trashColumns[header] - 1];
    });
    sheet.getRange(lastRow + 1, 1, 1, width).setValues([rowValues]);

    trashSheet.deleteRow(trashRowIndex);
    invalidateLinksCache_();
    return refreshLinksCacheFromSheet_(sheet);
  } finally {
    lock.releaseLock();
  }
}

/** ゴミ箱の1件を完全に削除する（復元不可）。管理者のみ。 */
function deleteTrashPermanently(id, adminToken) {
  requireAdmin_(adminToken, 'deleteTrashPermanently','trash');
  const trashId = cleanText_(id, 200);
  if (!trashId) throw new Error('削除するリンクIDがありません。');

  const lock = resourceLock_('links');
  lock.acquire(10000);

  try {
    const sheet = ensureTrashSheet_();
    const columns = getTrashColumnMap_(sheet);
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, columns['ID'], lastRow - 1, 1).getDisplayValues();
      for (let i = ids.length - 1; i >= 0; i--) {
        if (ids[i][0] === trashId) {
          sheet.deleteRow(i + 2);
          break;
        }
      }
    }
    return getTrash(adminToken);
  } finally {
    lock.releaseLock();
  }
}

/** ゴミ箱をすべて空にする（復元不可）。管理者のみ。 */
function emptyTrash(adminToken) {
  requireAdmin_(adminToken, 'emptyTrash','trash');
  const lock = resourceLock_('links');
  lock.acquire(10000);
  try {
    const sheet = ensureTrashSheet_();
    const lastRow = sheet.getLastRow();
    const deleted = Math.max(0, lastRow - 1);
    if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
    SpreadsheetApp.flush();
    return { ok: true, deleted: deleted, trash: [] };
  } finally {
    lock.releaseLock();
  }
}


const OFFICIAL_SHEET_NAME = 'OfficialLinks';
const OFFICIAL_HEADERS = ['ID', 'サイト名', 'URL', '説明', 'アイコン', '種別', '作成日時', '更新日時'];

function ensureOfficialSheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  let sheet = spreadsheet.getSheetByName(OFFICIAL_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(OFFICIAL_SHEET_NAME);
  const lastColumn = sheet.getLastColumn();
  if (lastColumn === 0) {
    sheet.getRange(1, 1, 1, OFFICIAL_HEADERS.length).setValues([OFFICIAL_HEADERS]);
  } else {
    const existing = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
    OFFICIAL_HEADERS.forEach(header => {
      if (existing.indexOf(header) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
        existing.push(header);
      }
    });
  }
  return sheet;
}

const OFFICIAL_CACHE_TTL_SECONDS = 300;
function invalidateOfficialLinksCache_() {
  CacheService.getScriptCache().remove('LINK_CORE_OFFICIAL_LINKS_V1');
}
function getOfficialLinks(viewerToken) {
  requireLinkViewer_(viewerToken);
  if (!isSessionValid_('ADMIN', viewerToken) && visitorProfileRequired_(viewerToken)) return {links:[], profileRequired:true};
  if (!isSessionValid_('ADMIN', viewerToken) && visitorReplyGate_(viewerToken)) return {links:[], replyRequired:true};
  const cached = readJsonCache_('LINK_CORE_OFFICIAL_LINKS_V1');
  if (cached) return cached;
  const sheet = ensureOfficialSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) {
    const empty = {links:[]};
    writeJsonCache_('LINK_CORE_OFFICIAL_LINKS_V1', empty, OFFICIAL_CACHE_TTL_SECONDS);
    return empty;
  }
  const headers = data[0].map(String), col = {};
  headers.forEach((h, i) => { if (h) col[h] = i; });
  const links = data.slice(1).filter(row => row[col['ID']] !== '').map(row => ({
    id: String(row[col['ID']] || ''),
    name: String(row[col['サイト名']] || ''),
    url: String(row[col['URL']] || ''),
    description: String(row[col['説明']] || ''),
    icon: String(row[col['アイコン']] || ''),
    kind: String(row[col['種別']] || 'custom'),
    createdAt: toIso_(row[col['作成日時']]),
    updatedAt: toIso_(row[col['更新日時']])
  }));
  const result = {links};
  writeJsonCache_('LINK_CORE_OFFICIAL_LINKS_V1', result, OFFICIAL_CACHE_TTL_SECONDS);
  return result;
}

function saveOfficialLink(input, adminToken) {
  requireAdmin_(adminToken, 'saveOfficialLink','official');
  if (!input || typeof input !== 'object') throw new Error('公式リンクの入力内容がありません。');
  const id = cleanText_(input.id, 200) || Utilities.getUuid();
  const name = cleanText_(input.name, 200), url = normalizeUrl_(input.url);
  const description = cleanText_(input.description, 1000);
  const icon = cleanText_(input.icon, 20), kind = cleanText_(input.kind, 40) || 'custom';
  if (!name) throw new Error('サイト名を入力してください。');
  const lock = resourceLock_('links');
  lock.acquire(10000);
  try {
    const sheet = ensureOfficialSheet_();
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0], col = {};
    headers.forEach((h, i) => { if (h) col[h] = i; });
    const lastRow = sheet.getLastRow();
    let target = 0, values = new Array(headers.length).fill(''), createdAt = new Date();
    if (lastRow >= 2) {
      const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i][col['ID']]) === id) {
          target = i + 2; values = rows[i]; createdAt = values[col['作成日時']] || createdAt; break;
        }
      }
    }
    if (!target) target = lastRow + 1;
    const now = new Date();
    const fields = {
      'ID': id, 'サイト名': safeCell_(name), 'URL': url, '説明': safeCell_(description),
      'アイコン': safeCell_(icon), '種別': safeCell_(kind), '作成日時': createdAt, '更新日時': now
    };
    Object.keys(fields).forEach(key => { values[col[key]] = fields[key]; });
    sheet.getRange(target, 1, 1, headers.length).setValues([values]);
    invalidateOfficialLinksCache_();
    return getOfficialLinks(adminToken);
  } finally { lock.releaseLock(); }
}

function deleteOfficialLink(id, adminToken) {
  requireAdmin_(adminToken, 'deleteOfficialLink','official');
  const linkId = cleanText_(id, 200);
  if (!linkId) throw new Error('削除する公式リンクIDがありません。');
  const lock = resourceLock_('links');
  lock.acquire(10000);
  try {
    const sheet = ensureOfficialSheet_(), headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const idColumn = headers.indexOf('ID') + 1, lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, idColumn, lastRow - 1, 1).getDisplayValues();
      for (let i = ids.length - 1; i >= 0; i--) if (ids[i][0] === linkId) { sheet.deleteRow(i + 2); break; }
    }
    invalidateOfficialLinksCache_();
    return getOfficialLinks(adminToken);
  } finally { lock.releaseLock(); }
}


const MEMOS_SHEET_NAME = 'Memos';
const MEMOS_HEADERS = ['ID', 'タイトル', '本文', '作成日時', '更新日時'];

function ensureMemosSheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  let sheet = spreadsheet.getSheetByName(MEMOS_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(MEMOS_SHEET_NAME);
  const lastColumn = sheet.getLastColumn();
  if (lastColumn === 0) {
    sheet.getRange(1, 1, 1, MEMOS_HEADERS.length).setValues([MEMOS_HEADERS]);
  } else {
    const existing = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
    MEMOS_HEADERS.forEach(header => {
      if (existing.indexOf(header) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
        existing.push(header);
      }
    });
  }
  return sheet;
}

const MEMOS_CACHE_TTL_SECONDS = 60;
function invalidateMemosCache_() {
  CacheService.getScriptCache().remove('LINK_CORE_MEMOS_V1');
}
function authenticateMemo(password, adminToken) {
  requireAdmin_(adminToken,null,'memos');
  const state = getAuthRateState_('MEMO');
  checkAuthRateLimit_(state);
  const properties = PropertiesService.getScriptProperties();
  const expected = properties.getProperty('LINK_CORE_MEMO_PASSWORD');
  if (!expected || expected === properties.getProperty('LINK_CORE_ADMIN_PASSWORD')) {
    throw new Error('GASで管理者用とは別のメモ帳パスワードを設定してください。');
  }
  if (typeof password !== 'string' || password !== expected) {
    recordAuthFailure_(state);
    throw new Error('メモ帳のパスワードが違います。');
  }
  clearAuthFailures_(state);
  const token = Utilities.getUuid() + Utilities.getUuid();
  const session=storeSession_('MEMO',token,sessionGeneration_(),{parentAdminToken:adminToken,expiresAt:cachedSessionDeadline_('ADMIN',adminToken)});
  return {token,...session};
}

function requireMemo_(memoToken, adminToken) {
  requireAdmin_(adminToken,null,'memos');
  if (typeof memoToken !== 'string' || !/^[0-9a-f-]{72}$/i.test(memoToken))
    throw new Error('メモ帳の認証が必要です。メモ帳を開き直してください。');
  const cache=CacheService.getScriptCache(), key='LINK_CORE_MEMO_'+memoToken;
  // Old deployment tokens were stored as just the parent token.
  if(cache.get(key)===adminToken)return;
  if(!isSessionValid_('MEMO',memoToken)||String(cache.get(key)||'').split(':')[2]!==adminToken)
    throw new Error('メモ帳の認証が必要です。メモ帳を開き直してください。');
}

function getMemos(memoToken, adminToken) {
  requireMemo_(memoToken, adminToken);
  const cached = readJsonCache_('LINK_CORE_MEMOS_V1');
  if (cached) return cached;
  const sheet = ensureMemosSheet_();
  const data = sheet.getDataRange().getValues();
  if (!data.length) {
    const empty = {memos:[]};
    writeJsonCache_('LINK_CORE_MEMOS_V1', empty, MEMOS_CACHE_TTL_SECONDS);
    return empty;
  }
  const headers = data[0].map(String), col = {};
  headers.forEach((header, i) => { if (header) col[header] = i; });
  ['ID', 'タイトル', '本文', '作成日時', '更新日時'].forEach(h => {
    if (col[h] === undefined) throw new Error('必要な列がありません: ' + h);
  });
  const memos = data.slice(1).filter(row => row[col['ID']] !== '')
    .map(row => ({
      id: String(row[col['ID']] || ''),
      title: String(row[col['タイトル']] || ''),
      body: String(row[col['本文']] || ''),
      createdAt: toIso_(row[col['作成日時']]),
      updatedAt: toIso_(row[col['更新日時']])
    }));
  memos.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const result = {memos};
  writeJsonCache_('LINK_CORE_MEMOS_V1', result, MEMOS_CACHE_TTL_SECONDS);
  return result;
}

function saveMemo(input, memoToken, adminToken) {
  requireMemo_(memoToken, adminToken);
  auditAdminOperation_(adminToken, 'saveMemo');
  if (!input || typeof input !== 'object') throw new Error('メモの入力内容がありません。');
  const title = cleanText_(input.title, 200);
  const body = cleanText_(input.body, 20000);
  if (!title) throw new Error('タイトルを入力してください。');
  if (!body) throw new Error('本文を入力してください。');

  const lock = resourceLock_('memos');
  lock.acquire(10000);
  try {
    const sheet = ensureMemosSheet_();
    const width = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    const col = {};
    headers.forEach((h, i) => { if (h) col[h] = i; });
    const id = cleanText_(input.id, 200) || Utilities.getUuid();
    const now = new Date();
    const lastRow = sheet.getLastRow();
    let targetRow = 0;
    let values = new Array(width).fill('');
    let createdAt = now;

    if (lastRow >= 2) {
      const rows = sheet.getRange(2, 1, lastRow - 1, width).getValues();
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i][col['ID']] || '') === id) {
          targetRow = i + 2;
          values = rows[i];
          createdAt = values[col['作成日時']] || now;
          break;
        }
      }
    }
    if (!targetRow) targetRow = lastRow + 1;
    values[col['ID']] = id;
    values[col['タイトル']] = safeCell_(title);
    values[col['本文']] = safeCell_(body);
    values[col['作成日時']] = createdAt;
    values[col['更新日時']] = now;
    sheet.getRange(targetRow, 1, 1, width).setValues([values]);
    invalidateMemosCache_();
    return getMemos(memoToken, adminToken);
  } finally {
    lock.releaseLock();
  }
}

function deleteMemo(id, memoToken, adminToken) {
  requireMemo_(memoToken, adminToken);
  auditAdminOperation_(adminToken, 'deleteMemo');
  const memoId = cleanText_(id, 200);
  if (!memoId) throw new Error('削除するメモIDがありません。');
  const lock = resourceLock_('memos');
  lock.acquire(10000);
  try {
    const sheet = ensureMemosSheet_();
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const idColumn = headers.indexOf('ID') + 1;
    if (!idColumn) throw new Error('メモID列がありません。');
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, idColumn, lastRow - 1, 1).getDisplayValues();
      for (let i = ids.length - 1; i >= 0; i--) {
        if (ids[i][0] === memoId) {
          sheet.deleteRow(i + 2);
          break;
        }
      }
    }
    invalidateMemosCache_();
    return getMemos(memoToken, adminToken);
  } finally {
    lock.releaseLock();
  }
}


/* LINK BASE shared chat. Existing Links / OfficialLinks / Memos sheets remain untouched. */
const CHAT_SHEET_NAME = 'ChatMessages';
const CHAT_HEADERS = ['ID', '投稿者', 'メッセージ', '送信日時'];
const CHAT_MAX_MESSAGES = 200;
const CHAT_MAX_LENGTH = 1000;
const CHAT_IMAGE_HEADERS = ['画像データ1', '画像データ2', '画像データ3'];
const CHAT_IMAGE_CHUNK_LENGTH = 45000;
const CHAT_IMAGE_MAX_LENGTH = 130000;
function ensureChatSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(CHAT_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CHAT_SHEET_NAME);
  const width = sheet.getLastColumn();
  if (!width) sheet.getRange(1,1,1,CHAT_HEADERS.length).setValues([CHAT_HEADERS]);
  else {
    const existing = sheet.getRange(1,1,1,width).getDisplayValues()[0];
    CHAT_HEADERS.forEach(h => { if (existing.indexOf(h) < 0) { sheet.getRange(1,sheet.getLastColumn()+1).setValue(h); existing.push(h); } });
  }
  return sheet;
}
function getChatMessages(viewerToken, options) {
  if (options && options.summary === true) {
    requireAdmin_(viewerToken,null,'publicChat');
    const rows = supabaseChatMode_() === 'supabase'
      ? supabaseChatRows_({kind:'eq.public',select:'id,author',order:'seq.desc',limit:CHAT_MAX_MESSAGES})
      : getPublicChatMessages_(viewerToken).messages;
    return {incomingIds:rows.filter(row=>row.id && !row.private && row.author!=='管理者').map(row=>row.id)};
  }
  requireLinkViewer_(viewerToken,'publicChat');
  return getPublicChatMessages_(viewerToken);
}

function privateChatBrowserId_(secret) {
  if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/.test(secret)) return '';
  return 'dm_' + Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret)
    .map(byte => ('0' + (byte & 255).toString(16)).slice(-2)).join('');
}

function privateChatSheet_(create) {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(id);
  let sheet = spreadsheet.getSheetByName('PrivateChatMessages');
  if (!sheet && create) {
    sheet = spreadsheet.insertSheet('PrivateChatMessages');
    sheet.appendRow(['ID', '宛先ID', 'メッセージ', '送信日時']);
  }
  return sheet;
}


function deleteVisitorChatMessage(messageId, isPrivate, adminToken) {
  requireAdmin_(adminToken, 'deleteVisitorChatMessage','publicChat');
  if (typeof messageId !== 'string' || !messageId || messageId.length > 200 ||
      typeof isPrivate !== 'boolean') throw new Error('メッセージIDが不正です。');
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,'publicChat');
    requireChatWritable_();
    if (supabaseChatMode_() === 'supabase') {
      supabaseChatDelete_(isPrivate ? 'direct' : 'public', messageId);
      return {ok:true};
    }
    const sheet = isPrivate ? privateChatSheet_(false) : ensureChatSheet_();
    const last = sheet ? sheet.getLastRow() : 0;
    if (last >= 2) {
      const idColumn = isPrivate ? 1 :
        sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].indexOf('ID') + 1;
      const match = sheet.getRange(2, idColumn, last - 1, 1).createTextFinder(messageId)
        .matchCase(true).matchEntireCell(true).findNext();
      if (match) {
        sheet.deleteRow(match.getRow());
        SpreadsheetApp.flush();
      }
    }
    if (!isPrivate) invalidateChatCache_();
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function getPublicChatMessages_(viewerToken) {
  requireLinkViewer_(viewerToken,'publicChat');
  if (supabaseChatMode_() === 'supabase') return {messages:supabasePublicMessages_(), screenshotsEnabled:true};
  const cached = readJsonCache_('LINK_CORE_CHAT_MESSAGES_V1');
  if (cached) return cached;
  const sheet = ensureChatSheet_(), last = sheet.getLastRow();
  if (last < 2) {
    const empty = {messages:[],screenshotsEnabled:true};
    writeJsonCache_('LINK_CORE_CHAT_MESSAGES_V1', empty, CHAT_CACHE_TTL_SECONDS);
    return empty;
  }
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0], col = {};
  headers.forEach((h,i)=>{if(h)col[h]=i;});
  CHAT_HEADERS.forEach(h=>{if(col[h]===undefined)throw new Error('チャットシートに必要な列がありません: '+h);});
  const first = Math.max(2,last-CHAT_MAX_MESSAGES+1);
  const screenshotColumn = col[CHAT_IMAGE_HEADERS[0]];
    const dataWidth = Math.max(...CHAT_HEADERS.map(header=>col[header]))+1;
  const rows = sheet.getRange(first,1,last-first+1,dataWidth).getValues();
  const screenshotIds = screenshotColumn === undefined ? new Set() :
    new Set(sheet.getRange(first,screenshotColumn+1,last-first+1,1)
      .createTextFinder('data:image/jpeg;base64,').findAll().map(cell=>cell.getRow()));
  const result = {messages:rows.map((r,i)=>r[col['ID']]===''?null:({
    id:String(r[col['ID']]||''),author:String(r[col['投稿者']]||'利用者'),
    message:String(r[col['メッセージ']]||''),createdAt:toIso_(r[col['送信日時']]),
    hasScreenshot:screenshotIds.has(first+i)
  })).filter(Boolean),screenshotsEnabled:true};
  writeJsonCache_('LINK_CORE_CHAT_MESSAGES_V1', result, CHAT_CACHE_TTL_SECONDS);
  return result;
}
function sendChatMessage(message, viewerToken) {
  return postPublicChat_(message, viewerToken, '');
}

function sendChatReply(message, chatType, destination, targetId, browserId, messageId, viewerToken) {
  requireLinkViewer_(viewerToken,chatType==='staff'?'staff':'publicChat');
  if (supabaseChatMode_() !== 'supabase') throw new Error('引用返信はチャットの移行完了後に利用できます。');
  const body = cleanText_(message, CHAT_MAX_LENGTH);
  if (!body || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(body)) throw new Error('メッセージを確認してください。');
  if (typeof targetId !== 'string' || !/^[0-9a-f-]{36}$/i.test(targetId)) throw new Error('返信先が不正です。');
  if (typeof messageId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId)) throw new Error('送信IDが不正です。');
  const isAdmin = isSessionValid_('ADMIN', viewerToken);
  if (!['public','staff'].includes(chatType) || (chatType !== 'public' && !isAdmin)) throw new Error('返信先の権限がありません。');
  let recipient = '';
  let sender = '';
  if (chatType === 'staff') {
    sender = staffChatMailboxId_(browserId);
    if (!sender) throw new Error('管理者ブラウザIDが不正です。');
    recipient = staffChatPrivateRecipient_(destination, browserId);
  } else if (destination) throw new Error('公開チャットに宛先は指定できません。');
  const rate = CacheService.getScriptCache(), rateKey='LINK_CORE_REPLY_RATE_'+viewerToken;
  if (rate.get(rateKey)) throw new Error('少し待ってから再送してください。');
  const lock = resourceLock_('chat');lock.acquire(10000);
  try {
    requireLinkViewer_(viewerToken,chatType==='staff'?'staff':'publicChat');
    // 通信が切れた直後に直接送信が完了していても、同じIDで二重投稿しない。
    const existing = supabaseChatRows_({kind:'eq.'+chatType,id:'eq.'+messageId,
      select:'body,recipient,sender,reply_to',limit:1})[0];
    if (existing) {
      if (existing.body===body && existing.recipient===recipient && existing.reply_to===targetId &&
          (chatType!=='staff' || existing.sender===sender)) return {ok:true};
      throw new Error('送信IDが既に使われています。');
    }
    const targets = supabaseChatRows_({kind:'eq.'+chatType,id:'eq.'+targetId,select:'sender,recipient',limit:1});
    const target=targets[0];
    if (!target || (chatType!=='staff' && target.recipient!==recipient) ||
        (chatType==='staff' && !((!recipient && !target.recipient) ||
          (recipient && ((target.sender===sender && target.recipient===recipient) ||
            (target.sender===recipient && target.recipient===sender)))))) throw new Error('返信先のメッセージが見つかりません。');
    requireChatWritable_();
    try {
      supabaseChatRequest_('post','link_core_chat',{kind:chatType,id:messageId,
        created_at:new Date().toISOString(),author:chatType==='public'?publicChatAuthor_(viewerToken):'管理者',body,recipient,sender,reply_to:targetId,
        public_visitor_browser_id:chatType==='public'?publicChatVisitorBrowser_(viewerToken):null},'return=minimal');
    } catch (error) {
      const committed = supabaseChatRows_({kind:'eq.'+chatType,id:'eq.'+messageId,
        select:'body,recipient,sender,reply_to',limit:1})[0];
      if (!committed || committed.body!==body || committed.recipient!==recipient ||
          committed.reply_to!==targetId || (chatType==='staff' && committed.sender!==sender)) throw error;
    }
    rate.put(rateKey,'1',3);
    return {ok:true};
  }finally{lock.releaseLock();}
}

function visitorChatProfileSheet_() {
  const ss = visitorAccessSpreadsheet_();
  const sheet = ss.getSheetByName('VisitorChatProfiles') || ss.insertSheet('VisitorChatProfiles');
  if (!sheet.getLastRow()) sheet.appendRow(['ブラウザID', '学校名', 'フィルターの種類', '更新日時']);
  return sheet;
}
function requestVisitorSchoolCorrection(browserId, adminToken) {
  return requestVisitorProfileCorrection_(browserId, [0], adminToken);
}

function requestVisitorFilterCorrection(browserId, adminToken) {
  return requestVisitorProfileCorrection_(browserId, [1], adminToken);
}

function requestVisitorSchoolAndFilterCorrection(browserId, adminToken) {
  return requestVisitorProfileCorrection_(browserId, [0, 1], adminToken);
}

function requestVisitorProfileCorrection_(browserId, fields, adminToken) {
  requireAdmin_(adminToken, 'requestVisitorProfileCorrection_','correction');
  if (typeof browserId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(browserId)) throw new Error('ブラウザIDが不正です。');
  const lock = resourceLock_('profiles');
  lock.acquire(10000);
  try {
    const sheet = visitorChatProfileSheet_();
    const last = sheet.getLastRow();
    const found = last < 2 ? null : sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
    if (!found) throw new Error('登録済みの利用者情報が見つかりません。');
    const labels = ['学校名', 'フィルター'];
    const values = sheet.getRange(found.getRow(), 2, 1, 2).getDisplayValues()[0];
    const headers = sheet.getRange(1, 5, 1, 2);
    const headerValues = headers.getValues()[0];
    const requests = sheet.getRange(found.getRow(), 5, 1, 2);
    const pending = requests.getValues()[0];
    fields.forEach(field => {
      if (!values[field].trim()) throw new Error('登録済みの' + labels[field] + 'が見つかりません。');
      if (!headerValues[field]) headerValues[field] = labels[field] + '再入力リクエスト';
      if (!pending[field]) pending[field] = Utilities.getUuid();
    });
    headers.setValues([headerValues]);
    requests.setValues([pending]);
    SpreadsheetApp.flush();
    invalidateVisitorDirectory_();
    return {ok:true};
  } finally { lock.releaseLock(); }
}

function invalidateVisitorDirectory_() {
  const day = Math.floor((Date.now() + 9 * 3600000) / 86400000);
  CacheService.getScriptCache().remove('LINK_CORE_VISITOR_DIRECTORY_V1_' + day + '_META');
}

// Coarse compatibility information disclosed before login. No raw user agent, screen size or device identifier.
const VISITOR_DEVICE_TYPES_ = ['iPad','iPhone','Androidスマートフォン','Androidタブレット','Windows PC','Mac','Chromebook','Linux PC','その他・不明'];
const VISITOR_BROWSER_TYPES_ = ['Safari','Chrome','Edge','Firefox','Samsung Internet','Opera','その他・不明'];
function normalizeVisitorDeviceInfo_(value) {
  if (!value || typeof value !== 'object' || !VISITOR_DEVICE_TYPES_.includes(value.device) || !VISITOR_BROWSER_TYPES_.includes(value.browser)) return null;
  return {device:value.device,browser:value.browser};
}
function parseVisitorDeviceInfo_(value) {
  try { return normalizeVisitorDeviceInfo_(JSON.parse(value || 'null')); } catch (_) { return null; }
}
function setVisitorDeviceInfo(info, visitorToken) {
  const browserId = visitorProfileBrowser_('', visitorToken);
  if(!visitorTermsStatusForBrowser_(browserId).accepted)throw new Error('端末情報の登録には利用規約への同意が必要です。');
  const normalized = normalizeVisitorDeviceInfo_(info);
  if (info !== null && !normalized) throw new Error('端末情報が不正です。');
  const lock=resourceLock_('profiles'); lock.acquire(10000);
  try {
    visitorProfileBrowser_(browserId, visitorToken);
    const sheet=visitorChatProfileSheet_(),last=sheet.getLastRow();
    const found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
    if (!found) throw new Error('先に利用者情報を登録してください。');
    const cell=sheet.getRange(found.getRow(),8);
    const next=normalized?JSON.stringify(normalized):'';
    if (cell.getDisplayValue()!==next) {
      sheet.getRange(1,8).setValue('端末の種類・ブラウザ名');
      if(next)cell.setValue(next);else cell.clearContent();
      SpreadsheetApp.flush();
      invalidateVisitorDirectory_();
    }
    return {ok:true,deviceInfo:normalized};
  } finally { lock.releaseLock(); }
}

function getVisitorChatProfile(browserId, visitorToken) {
  browserId = visitorProfileBrowser_(browserId, visitorToken);
  return readVisitorChatProfile_(browserId,visitorToken);
}
function readVisitorChatProfile_(browserId,visitorToken) {
  const sheet = visitorChatProfileSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return {school:'', filter:''};
  const found = sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
  if (!found) return {school:'', filter:''};
  const [school, filter,, schoolRequest, filterRequest, nickname, deviceInfo] = sheet.getRange(found.getRow(),2,1,7).getDisplayValues()[0];
  const observed = {};
  if (schoolRequest) observed['LINK_CORE_SCHOOL_CORRECTION_' + visitorToken] = schoolRequest;
  if (filterRequest) observed['LINK_CORE_FILTER_CORRECTION_' + visitorToken] = filterRequest;
  if (schoolRequest || filterRequest) CacheService.getScriptCache().putAll(observed, SESSION_TTL_SECONDS);
  return {
    nickname:nickname || '', deviceInfo:parseVisitorDeviceInfo_(deviceInfo),
    school:schoolRequest ? '' : school, filter:filterRequest ? '' : filter,
    schoolCorrectionRequired:!!schoolRequest, filterCorrectionRequired:!!filterRequest
  };
}
function saveVisitorChatProfile(browserId, school, filter, visitorToken) {
  browserId = visitorProfileBrowser_(browserId, visitorToken);
  const name = cleanText_(school,80), kind = cleanText_(filter,80);
  if (!name || !kind || /[\u0000-\u001f]/.test(name+kind)) throw new Error('学校名とフィルターの種類を入力してください。');
  const lock = resourceLock_('profiles'); lock.acquire(10000);
  try {
    const sheet = visitorChatProfileSheet_();
    const last = sheet.getLastRow();
    const found = last < 2 ? null : sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
    const row = found ? found.getRow() : last+1;
    const [schoolRequest, filterRequest] = found ? sheet.getRange(row,5,1,2).getDisplayValues()[0] : ['', ''];
    if (schoolRequest || filterRequest) {
      const schoolKey = 'LINK_CORE_SCHOOL_CORRECTION_' + visitorToken;
      const filterKey = 'LINK_CORE_FILTER_CORRECTION_' + visitorToken;
      const observed = CacheService.getScriptCache().getAll([schoolKey, filterKey]);
      if ((schoolRequest && observed[schoolKey] !== schoolRequest) ||
          (filterRequest && observed[filterKey] !== filterRequest)) {
        throw new Error('管理者から再入力が求められています。ログインし直してください。');
      }
    }
    sheet.getRange(row,1,1,6).setValues([[browserId,safeCell_(name),safeCell_(kind),new Date(),'','']]);
    SpreadsheetApp.flush();
    if (schoolRequest || filterRequest) invalidateVisitorDirectory_();
    CacheService.getScriptCache().put('LINK_CORE_PROFILE_READY_' + visitorToken, '1', SESSION_TTL_SECONDS);
    return {school:name,filter:kind};
  } finally { lock.releaseLock(); }
}

function sendChatScreenshot(image, viewerToken) {
  requireLinkViewer_(viewerToken,'publicChat');
  if (typeof image !== 'string' || image.length > CHAT_IMAGE_MAX_LENGTH ||
      !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    throw new Error('スクリーンショットは JPEG 画像で送信してください。');
  }
  return postPublicChat_('スクリーンショット', viewerToken, image);
}

function getChatScreenshot(messageId, viewerToken) {
  requireLinkViewer_(viewerToken,'publicChat');
  if (typeof messageId !== 'string' || !/^[0-9a-f-]{36}$/.test(messageId)) {
    throw new Error('メッセージIDが不正です。');
  }
  if (supabaseChatMode_() === 'supabase') {
    const [row] = supabaseChatRows_({kind:'eq.public', id:supabaseChatIdFilter_(messageId), select:'image', limit:1});
    if (!row?.image) throw new Error('画像が見つかりません。');
    return {image:row.image};
  }
  const sheet = ensureChatSheet_();
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  const imageColumns = CHAT_IMAGE_HEADERS.map(header=>headers.indexOf(header)+1);
  const last = sheet.getLastRow();
  if (last < 2 || imageColumns.some(column=>!column)) throw new Error('画像が見つかりません。');
  const first = Math.max(2,last-CHAT_MAX_MESSAGES+1);
  const match = sheet.getRange(first,headers.indexOf('ID')+1,last-first+1,1)
    .createTextFinder(messageId).matchEntireCell(true).findNext();
  if (!match) throw new Error('画像が見つかりません。');
  const row = sheet.getRange(match.getRow(),1,1,headers.length).getDisplayValues()[0];
  const image = imageColumns.map((column,i)=>i===0?row[column-1]:row[column-1].slice(4)).join('');
  if (!image) throw new Error('画像が見つかりません。');
  return {image};
}

// Keep the author role distinct from the nickname: visitor names must never
// become the privileged "管理者" author used by chat moderation and unread logic.
// Server-verified browser binding; never trust a nickname or a caller-supplied ID.
function publicChatVisitorBrowser_(viewerToken) {
  if(isSessionValid_('ADMIN',viewerToken))return null;
  try {
    const browser=visitorProfileBrowser_('',viewerToken);
    return /^[A-Za-z0-9_-]{8,100}$/.test(String(browser||''))?browser:null;
  }catch(_){return null;}
}

// Internal only: getVisitorDirectory authenticates administrators before calling.
// The public chat read/RPC responses do not contain this field.
function publicChatProfileBrowserByMessage_(messageId) {
  if(typeof messageId!=='string'||!/^[0-9a-f-]{36}$/i.test(messageId))return '';
  let browser='',author='';
  if(supabaseChatMode_()==='supabase'){
    const row=supabaseChatRows_({kind:'eq.public',id:'eq.'+messageId,select:'author,public_visitor_browser_id',limit:1})[0];
    browser=row?.public_visitor_browser_id;author=row?.author;
  }else{
    const sheet=ensureChatSheet_(),last=sheet.getLastRow();
    if(last<2)return '';
    const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    const idColumn=headers.indexOf('ID')+1,browserColumn=headers.indexOf('送信元ブラウザID')+1,authorColumn=headers.indexOf('投稿者')+1;
    if(!idColumn||!browserColumn||!authorColumn)return '';
    const found=sheet.getRange(2,idColumn,last-1,1).createTextFinder(messageId).matchEntireCell(true).matchCase(true).findNext();
    if(!found)return '';
    const row=sheet.getRange(found.getRow(),1,1,headers.length).getDisplayValues()[0];
    browser=row[browserColumn-1];author=row[authorColumn-1];
  }
  return typeof browser==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(browser)&&typeof author==='string'&&author.startsWith('利用者')?browser:'';
}

function publicChatAuthor_(viewerToken) {
  if (isSessionValid_('ADMIN', viewerToken)) return '管理者';
  // A valid visitor can still send when a legacy session has no browser binding
  // or its profile sheet is temporarily unavailable. Authentication is checked
  // by the public chat entry points before this display-only lookup.
  try {
    const browser = visitorProfileBrowser_('', viewerToken);
    const nickname = String(readVisitorChatProfile_(browser, viewerToken).nickname || '').trim();
    return nickname ? '利用者 · ' + nickname.slice(0, 24) : '利用者';
  } catch (_) {
    return '利用者';
  }
}

function postPublicChat_(message, viewerToken, image) {
  requireLinkViewer_(viewerToken,'publicChat');
  const body = cleanText_(message,CHAT_MAX_LENGTH);
  if(!body)throw new Error('メッセージを入力してください。');
  if(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(body))throw new Error('使用できない制御文字が含まれています。');
  const cache=CacheService.getScriptCache(), rateKey='LINK_CORE_CHAT_RATE_'+viewerToken;
  if(cache.get(rateKey))throw new Error('連続送信はできません。少し待ってから送信してください。');
  const lock=resourceLock_('chat');lock.acquire(10000);
  try{
    if(cache.get(rateKey))throw new Error('連続送信はできません。少し待ってから送信してください。');
    requireChatWritable_();
    if (supabaseChatMode_() === 'supabase') {
      supabaseChatInsert_('public', {author:publicChatAuthor_(viewerToken), body, image, public_visitor_browser_id:publicChatVisitorBrowser_(viewerToken)});
      cache.put(rateKey,'1',3);
      return {ok:true};
    }
    const sheet=ensureChatSheet_();
    const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    const verifiedBrowser=publicChatVisitorBrowser_(viewerToken);
    if(verifiedBrowser&&!headers.includes('送信元ブラウザID')){
      const col=headers.length+1;if(col>sheet.getMaxColumns())sheet.insertColumnsAfter(sheet.getMaxColumns(),col-sheet.getMaxColumns());
      sheet.getRange(1,col).setValue('送信元ブラウザID');headers.push('送信元ブラウザID');
    }
    if (image) {
      const missing = CHAT_IMAGE_HEADERS.filter(header=>!headers.includes(header));
      if (missing.length) {
        const lastColumn = sheet.getLastColumn();
        if (lastColumn + missing.length > sheet.getMaxColumns()) {
          sheet.insertColumnsAfter(sheet.getMaxColumns(),missing.length);
        }
        sheet.getRange(1,lastColumn+1,1,missing.length).setValues([missing]);
        headers.push(...missing);
      }
    }
    const col={};
    headers.forEach((h,i)=>{if(h)col[h]=i;});
    const row=new Array(headers.length).fill('');
    row[col['ID']]=Utilities.getUuid();row[col['投稿者']]=publicChatAuthor_(viewerToken);
    if(verifiedBrowser&&col['送信元ブラウザID']!==undefined)row[col['送信元ブラウザID']]=safeCell_(verifiedBrowser);
    row[col['メッセージ']]=safeCell_(body);row[col['送信日時']]=new Date();
    if (image) CHAT_IMAGE_HEADERS.forEach((header,i)=>{
      const chunk = image.slice(i*CHAT_IMAGE_CHUNK_LENGTH,(i+1)*CHAT_IMAGE_CHUNK_LENGTH);
      row[col[header]]=i===0?chunk:'b64:'+chunk;
    });
    sheet.getRange(sheet.getLastRow()+1,1,1,row.length).setValues([row]);
    invalidateChatCache_();
    cache.put(rateKey,'1',3);
  }finally{lock.releaseLock();}
  return getPublicChatMessages_(viewerToken);
}


/* LINK BASE click history. Only authenticated visitors can write; only admins can read. */
const CLICK_LOG_SHEET_NAME = 'ClickLogs';
const CLICK_LOG_HEADERS = ['ID', 'リンクID', 'リンク名', 'URL', 'クリック日時', 'ブラウザID', '推定閲覧秒数', '戻った日時'];
function ensureClickLogSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(CLICK_LOG_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CLICK_LOG_SHEET_NAME);
    sheet.getRange(1, 1, 1, CLICK_LOG_HEADERS.length).setValues([CLICK_LOG_HEADERS]);
  } else if (sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, CLICK_LOG_HEADERS.length).setValues([CLICK_LOG_HEADERS]);
  }
  if (sheet.getLastColumn() < CLICK_LOG_HEADERS.length) sheet.getRange(1, 1, 1, CLICK_LOG_HEADERS.length).setValues([CLICK_LOG_HEADERS]);
  return sheet;
}
function recordLinkClick(linkId, browserId, visitorToken, visitId) {
  let stage = '利用者認証';
  try {
    if (typeof visitorToken !== 'string' || !visitorToken ||
        !isSessionValid_('VISITOR', visitorToken)) {
      throw new Error('利用者ログインが必要です。ログインの有効期限が切れている可能性があります。');
    }

    stage = 'リンクID・ブラウザIDの確認';
    const id = cleanText_(linkId, 200);
    const browser = cleanText_(browserId, 100);
    if (!id) throw new Error('リンクIDがありません。');
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(browser)) throw new Error('ブラウザIDが不正です。');
    if (CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + visitorToken) !== browser) throw new Error('ブラウザIDが一致しません。');

    stage = 'リンク一覧の読み込み';
    // 一覧キャッシュを再利用し、クリックのたびに Links シートを開かない。
    const cachedLinks = getLinksForToken_(visitorToken);
    const selected = cachedLinks.links.find(link => link.id === id);
    if (!selected || selected.visibleToVisitors !== true) {
      throw new Error('対象リンクが見つからないか、利用者に公開されていません。');
    }

    if (visitId !== undefined && (typeof visitId !== 'string' || !/^[0-9a-f-]{36}$/i.test(visitId))) throw new Error('閲覧記録IDが不正です。');
    stage = 'ClickLogsシートへの保存';
    const lock = resourceLock_('views');
    lock.acquire(10000);
    try {
      const viewSheet = linkViewsSheet_();
      const logSheet = ensureClickLogSheet_();
      const logId = visitId || Utilities.getUuid();
      if (visitId && logSheet.getLastRow()>1) {
        const existing = logSheet.getRange(2,1,logSheet.getLastRow()-1,1).createTextFinder(logId).matchEntireCell(true).matchCase(true).findNext();
        if(existing){const values=logSheet.getRange(existing.getRow(),2,1,5).getDisplayValues()[0];if(values[0]!==id||values[4]!==browser)throw new Error('閲覧記録IDが一致しません。');return {ok:true,visitId:logId,title:selected.title};}
      }
      logSheet.appendRow([logId, safeCell_(selected.id), safeCell_(selected.title), safeCell_(selected.url), new Date(), safeCell_(browser), '', '']);
      incrementLinkView_(viewSheet, selected.id);
      return {ok: true, visitId:logId, title: selected.title, savedAt: new Date().toISOString()};
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    const detail = error && error.message ? error.message : String(error);
    console.error('[LINK BASE] recordLinkClick failed at ' + stage + ': ' + detail);
    throw new Error('クリック履歴の保存処理（' + stage + '）で失敗しました：' + detail);
  }
}
function setClickBrowserName(browserId, name, adminToken) {
  requireAdmin_(adminToken, 'setClickBrowserName','correction');
  const id = cleanText_(browserId, 100);
  const label = cleanText_(name, 40);
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) throw new Error('ブラウザIDが不正です。');
  const lock = resourceLock_('profiles');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,'correction');
    const sheet = twoColumnRecordsSheet_(CLICK_BROWSER_NAMES_SHEET, ['ブラウザID', '名前'], !!label);
    const row = matchingRecordRows_(sheet, id)[0];
    if (row && label) sheet.getRange(row.getRow(), 2).setValue(safeCell_(label));
    else if (row) sheet.deleteRow(row.getRow());
    else if (label) sheet.appendRow([safeCell_(id), safeCell_(label)]);
    return {ok: true, name: label};
  } finally {
    lock.releaseLock();
  }
}

function getClickBrowserNames_(spreadsheet) {
  const namesSheet = spreadsheet ? spreadsheet.getSheetByName(CLICK_BROWSER_NAMES_SHEET) : twoColumnRecordsSheet_(CLICK_BROWSER_NAMES_SHEET, [], false);
  const namesLast = namesSheet ? namesSheet.getLastRow() : 0;
  return new Map(namesLast < 2 ? [] : namesSheet.getRange(2, 1, namesLast - 1, 2).getDisplayValues());
}

function getClickLogs(options, adminToken) {
  // Keep old callers working while the static site and GAS are updated.
  if (typeof options === 'string' && adminToken === undefined) { adminToken = options; options = {}; }
  requireAdmin_(adminToken,null,'clicks');
  options = options || {};
  const cursor = options.cursor;
  const browser = options.browserId;
  if (browser !== undefined && (typeof browser !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(browser))) {
    throw new Error('ブラウザIDが不正です。');
  }
  const pageSize = browser ? 50 : 500;
  if (cursor != null && (!Number.isSafeInteger(cursor.beforeRow) || cursor.beforeRow < 2 ||
      typeof cursor.anchor !== 'string' || cursor.anchor.length > 200)) {
    throw new Error('クリック履歴の読み込み位置が不正です。');
  }
  const lock = resourceLock_('views');
  lock.acquire(10000);
  try {
    const properties = PropertiesService.getScriptProperties().getProperties();
    const spreadsheetId = properties[SPREADSHEET_PROPERTY];
    if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    const sheet = spreadsheet.getSheetByName(CLICK_LOG_SHEET_NAME);
    const last = sheet ? sheet.getLastRow() : 0;
    const empty = {logs:[], nextCursor:null, pageSize};
    if (last < 2) return empty;
    let beforeRow = last + 1;
    if (cursor) {
      beforeRow = cursor.beforeRow;
      // Appends do not move this anchor. Locate it again after a row deletion.
      if (beforeRow > last || String(sheet.getRange(beforeRow, 1).getDisplayValue()) !== cursor.anchor) {
        if (!cursor.anchor) return {logs:[], nextCursor:null, pageSize, resetRequired:true};
        const match = sheet.getRange(2, 1, last - 1, 1).createTextFinder(cursor.anchor)
          .matchEntireCell(true).useRegularExpression(false).findNext();
        if (!match) return {logs:[], nextCursor:null, pageSize, resetRequired:true};
        beforeRow = match.getRow();
      }
    }
    const upper = Math.min(last, beforeRow - 1);
    if (upper < 2) return empty;
    const members=browser?visitorGroup_(browser,properties):[];
    const first = browser ? 2 : Math.max(2, upper - pageSize + 1);
    const rows = sheet.getRange(first, 1, upper - first + 1, Math.min(CLICK_LOG_HEADERS.length, sheet.getMaxColumns())).getValues();
    let selected = rows;
    // Use a matching row as the cursor anchor for a filtered page.
    let nextCursor = first > 2 ? {beforeRow:first, anchor:String(rows[0][0] || '')} : null;
    if (browser) {
      selected = [];
      let oldestSelected = -1;
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        if (!row[0] || !members.includes(String(row[5]))) continue;
        if (selected.length === pageSize) {
          nextCursor = {beforeRow:first + oldestSelected, anchor:String(rows[oldestSelected][0])};
          break;
        }
        selected.push(row);
        oldestSelected = i;
      }
      selected.reverse();
    }
    const names = getClickBrowserNames_(spreadsheet);
    const logs = selected.filter(row => row[0] !== '').slice().reverse().map(row => {
      const browserId = String(row[5] || '');
      return {
        id:String(row[0] || ''), linkId:String(row[1] || ''), title:String(row[2] || ''),
        url:String(row[3] || ''), clickedAt:toIso_(row[4]), browserId:browserId,
        estimatedViewSeconds:row[6]!=='' && row[6]!==undefined && Number.isFinite(Number(row[6])) ? Number(row[6]) : null,
        returnedAt:row[7] ? toIso_(row[7]) : '',
        browserName:names.get(browserId) || '',
        banned:/^[A-Za-z0-9_-]{8,100}$/.test(browserId) && properties['LINK_CORE_BAN_' + browserId] === '1'
      };
    });
    return {logs:logs, nextCursor:nextCursor, pageSize,...(members.length>1?{members}:{})};
  } finally { lock.releaseLock(); }
}


/* 管理者によるクリック履歴の全削除 */
function deleteClickLogs(adminToken) {
  requireAdmin_(adminToken, 'deleteClickLogs',['clicks','purge']);
  const lock = resourceLock_('views');
  lock.acquire(10000);
  try {
    const sheet = ensureClickLogSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
    SpreadsheetApp.flush();
    return {ok: true, deleted: Math.max(0, lastRow - 1)};
  } finally {
    lock.releaseLock();
  }
}


/* 管理者によるクリック履歴の個別削除 */
function deleteClickLog(logId, adminToken) {
  requireAdmin_(adminToken, 'deleteClickLog',['clicks','purge']);
  const id = cleanText_(logId, 200);
  if (!id) throw new Error('削除対象の履歴IDがありません。');
  const lock = resourceLock_('views');
  lock.acquire(10000);
  try {
    const sheet = ensureClickLogSheet_();
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return {ok: false, deleted: 0};
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) === id) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return {ok: true, deleted: 1};
      }
    }
    return {ok: false, deleted: 0};
  } finally {
    lock.releaseLock();
  }
}


/* LINK BASE notice read receipts. One receipt per browser and notice. */
const NOTICE_READ_SHEET_NAME = 'NoticeReads';
function ensureNoticeReadSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(NOTICE_READ_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(NOTICE_READ_SHEET_NAME);
  if (sheet.getLastColumn() === 0) sheet.getRange(1,1,1,3).setValues([['お知らせID','ブラウザID','既読日時']]);
  return sheet;
}
function getNoticeReadCount(noticeId, viewerToken) {
  // 管理者画面の serverCall() は認証トークンを引数の最後に追加する。
  if (typeof viewerToken !== 'string' || !viewerToken ||
      !isSessionValid_('ADMIN', viewerToken)) {
    throw new Error('既読件数の確認は管理者のみ利用できます。');
  }
  deskRequire_(viewerToken,'broadcast');
  const id = cleanText_(noticeId,80);
  if (!id) throw new Error('お知らせIDが不正です。');
  const sheet=ensureNoticeReadSheet_(),last=sheet.getLastRow();
  if(last<2)return {count:0};
  const rows=sheet.getRange(2,1,last-1,2).getDisplayValues();
  return {count:rows.filter(row=>row[0]===id).length};
}
function markNoticeRead(viewerToken, noticeId, browserId) {
  requireLinkViewer_(viewerToken,'broadcast');
  const id=cleanText_(noticeId,80),browser=cleanText_(browserId,100);
  if(!id||!/^[A-Za-z0-9_-]{8,100}$/.test(browser))throw new Error('既読情報が不正です。');
  if (!isSessionValid_('ADMIN', viewerToken)) visitorProfileBrowser_(browser, viewerToken);
  const lock=resourceLock_('notices');lock.acquire(10000);
  try{
    const sheet=ensureNoticeReadSheet_(),last=sheet.getLastRow();
    let rows=last>=2?sheet.getRange(2,1,last-1,2).getDisplayValues():[];
    if(rows.some(row=>row[0]===id&&row[1]===browser))return isSessionValid_('ADMIN',viewerToken) ? {added:false,count:rows.filter(row=>row[0]===id).length} : {added:false};
    sheet.appendRow([id,browser,new Date()]);
    rows=sheet.getRange(2,1,sheet.getLastRow()-1,2).getDisplayValues();
    return isSessionValid_('ADMIN',viewerToken) ? {added:true,count:rows.filter(row=>row[0]===id).length} : {added:true};
  }finally{lock.releaseLock();}
}

/* リンク診断：重複チェック＋リンク切れチェック（管理者のみ。読み取り専用）。
   診断はリンクを変更・削除しない。死活チェックは GAS（UrlFetchApp）から行う。
   ブラウザーから直接 fetch すると CORS でブロックされるため、サーバー側で行う。
   1回の呼び出しは 8 URL ずつ処理する（管理画面は 15 秒の応答制限があるため、
   フロントエンドが offset を進めながら繰り返し呼ぶ）。 */
const DIAGNOSIS_BATCH_SIZE = 8;
const DIAGNOSIS_TRACKING_PARAMS = ['fbclid', 'gclid', 'gbraid', 'wbraid', 'igshid', 'msclkid', 'yclid', 'dclid', '_ga', '_gl', 'mc_cid', 'mc_eid', 'vero_id', 'fb_action_ids', 'fb_source', 'twclid', 'li_fat_id', 'srsltid'];
const DIAGNOSIS_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * 比較用の URL 正規化。normalizeUrl_ より強い正規化で、実質同じリンクを同一とみなす。
 * - ホスト小文字化、www. 除去、既定ポート（:80 / :443）除去
 * - パス末尾の / 除去、フラグメント除去
 * - utm_* などの追跡パラメーター除去、残りのクエリは並べ替え
 * - スキームは https にそろえる（http/https の違いだけの重複も検出するため）
 * 正規化できない URL は null を返す。
 */
function normalizeUrlForCompare_(value) {
  var url;
  try {
    url = normalizeUrl_(value);
  } catch (_) {
    return null;
  }
  var match = url.match(/^https?:\/\/([^\/:?#]+)(?::(\d+))?([^?#]*)(\?[^#]*)?(#.*)?$/i);
  if (!match) return null;
  var host = match[1].toLowerCase();
  if (host.indexOf('www.') === 0) host = host.slice(4);
  var port = match[2] || '';
  if (port === '80' || port === '443') port = '';
  var path = match[3] || '';
  if (path.length > 1 && path.slice(-1) === '/') path = path.slice(0, -1);
  if (path === '/') path = '';
  var query = '';
  if (match[4]) {
    var kept = match[4].slice(1).split('&').filter(function(part) {
      if (!part) return false;
      var name = part.split('=')[0].toLowerCase();
      return name.indexOf('utm_') !== 0 && DIAGNOSIS_TRACKING_PARAMS.indexOf(name) === -1;
    });
    kept.sort();
    if (kept.length) query = '?' + kept.join('&');
  }
  return 'https://' + host + (port ? ':' + port : '') + path + query;
}

/**
 * 重複グループを返す。同じ正規化 URL を持つリンクが 2 件以上ある組だけを返す。
 * 件数の多い組から並べる。
 */
function diagnoseDuplicates_(links) {
  var groups = {};
  var order = [];
  links.forEach(function(link) {
    var key = normalizeUrlForCompare_(link.url);
    if (!key) return;
    if (!groups[key]) {
      groups[key] = {key: key, url: link.url, links: []};
      order.push(key);
    }
    groups[key].links.push({id: link.id, title: link.title, category: link.category, createdAt: link.createdAt, url: link.url});
  });
  return order.map(function(key) { return groups[key]; })
    .filter(function(group) { return group.links.length > 1; })
    .sort(function(a, b) {
      return b.links.length - a.links.length || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    });
}

function checkOneUrlResult_(response) {
  var code = response.getResponseCode();
  if (code >= 200 && code < 400) return {status: 'ok', code: code, reason: ''};
  if (code === 403) return {status: 'unknown', code: code, reason: 'アクセスが拒否されました（403）。ボット対策の可能性があります。'};
  if (code >= 400) return {status: 'dead', code: code, reason: 'HTTP ' + code + ' が返されました。'};
  return {status: 'unknown', code: code, reason: 'HTTP ' + code + ' が返されました。'};
}

/**
 * 複数 URL の死活を並行確認する。fetchAll が1件の失敗で全体を投げた場合は
 * 1件ずつ確認し直す（1件の失敗でバッチ全体を落とさない）。
 * UrlFetchApp にリクエスト単位のタイムアウト指定はないため、バッチを小さくして
 * 1回の呼び出し時間を抑えている。
 */
function checkBatchUrls_(urls) {
  var results = {};
  var requests = urls.map(function(url) {
    return {url: url, muteHttpExceptions: true, followRedirects: true, headers: {'User-Agent': DIAGNOSIS_USER_AGENT}};
  });
  try {
    var responses = UrlFetchApp.fetchAll(requests);
    responses.forEach(function(response, i) {
      if (!response) {
        results[urls[i]] = {status: 'unknown', code: 0, reason: '応答がありませんでした。'};
        return;
      }
      results[urls[i]] = checkOneUrlResult_(response);
    });
  } catch (e) {
    urls.forEach(function(url) {
      if (results[url]) return;
      try {
        var response = UrlFetchApp.fetch(url, {muteHttpExceptions: true, followRedirects: true, headers: {'User-Agent': DIAGNOSIS_USER_AGENT}});
        results[url] = checkOneUrlResult_(response);
      } catch (err) {
        results[url] = {status: 'unknown', code: 0, reason: String(err && err.message ? err.message : err)};
      }
    });
  }
  return results;
}

/**
 * リンク診断を1バッチ分実行する（管理者のみ）。
 * offset は重複を除いた URL 一覧の中の開始位置。フロントエンドが done になるまで
 * offset を進めながら繰り返し呼ぶ。
 * 戻り値：{totalLinks, totalUrls, checked, nextOffset(-1 なら完了), done, duplicates, results}
 * results の1件：{url, status('ok'|'dead'|'unknown'), code, reason, linkIds}
 * - ok: 2xx、またはリダイレクト後の 3xx
 * - dead: 4xx / 5xx
 * - unknown: タイムアウト・取得失敗・403 など。切れているとは断定しない。
 * 診断は読み取り専用で、リンクの追加・変更・削除はしない。
 */
function diagnoseLinks(offset, adminToken) {
  requireAdmin_(adminToken,null,'diagnosis');
  var start = Math.max(0, parseInt(offset, 10) || 0);
  var links = readLinksForDisplay_().links;
  var duplicates = diagnoseDuplicates_(links);
  var targets = [];
  var seen = {};
  links.forEach(function(link) {
    var key = normalizeUrlForCompare_(link.url);
    if (!key) {
      targets.push({key: 'INVALID:' + link.id, url: link.url, linkIds: [link.id], invalid: true});
      return;
    }
    if (seen[key]) {
      seen[key].linkIds.push(link.id);
      return;
    }
    var target = {key: key, url: link.url, linkIds: [link.id], invalid: false};
    seen[key] = target;
    targets.push(target);
  });
  var batch = targets.slice(start, start + DIAGNOSIS_BATCH_SIZE);
  var fetchUrls = batch.filter(function(target) { return !target.invalid; }).map(function(target) { return target.url; });
  var checked = fetchUrls.length ? checkBatchUrls_(fetchUrls) : {};
  var results = batch.map(function(target) {
    if (target.invalid) {
      return {url: target.url, status: 'unknown', code: 0, reason: 'URLの形式が正しくありません。', linkIds: target.linkIds};
    }
    var check = checked[target.url] || {status: 'unknown', code: 0, reason: '確認できませんでした。'};
    return {url: target.url, status: check.status, code: check.code, reason: check.reason, linkIds: target.linkIds};
  });
  var nextOffset = start + batch.length;
  return {
    totalLinks: links.length,
    totalUrls: targets.length,
    checked: nextOffset,
    nextOffset: nextOffset >= targets.length ? -1 : nextOffset,
    done: nextOffset >= targets.length,
    duplicates: duplicates,
    results: results
  };
}

function countOnlineStaffBrowsers_(browserId) {
  const presence = refreshStaffPresence_(browserId, '');
  return presence ? presence.count : null;
}

function getStaffChatPresence(adminToken, browserId, peerMailbox) {
  requireAdmin_(adminToken,null,'staff');
  if (typeof peerMailbox !== 'string' || (peerMailbox && !/^mbx-[0-9a-f]{64}$/.test(peerMailbox))) {
    throw new Error('トーク相手を確認できません。');
  }
  const presence = refreshStaffPresence_(browserId, peerMailbox);
  if (!presence) return null;
  const props = PropertiesService.getScriptProperties();
  return {
    count: presence.count,
    peerOnline: presence.peerOnline,
    people: presence.active.map(id => ({
      self: id === browserId,
      name: props.getProperty('LINK_CORE_STAFF_NAME_' + id) || '管理者'
    }))
  };
}

function refreshStaffPresence_(browserId, peerMailbox) {
  if (!validStaffBrowserId_(browserId)) return null;
  const cache = CacheService.getScriptCache();
  const key = 'LINK_CORE_STAFF_ONLINE_' + sessionGeneration_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(300)) return null;
  try {
    const now = Date.now();
    const online = JSON.parse(cache.get(key) || '{}');
    Object.keys(online).forEach(id => {
      if (online[id] <= now) delete online[id];
    });
    online[browserId] = now + 45000;
    cache.put(key, JSON.stringify(online), 45);
    const active = Object.keys(online);
    return {
      count: active.length, active,
      peerOnline: peerMailbox ? active.some(id => staffChatMailboxId_(id) === peerMailbox) : null
    };
  } finally {
    lock.releaseLock();
  }
}

/* 個人宛ての公開用コード（サブブラウザ連携IDそのものは公開しない）。 */
const STAFF_CHAT_MEMBER_PREFIX = 'LINK_CORE_STAFF_MAILBOX_';
function staffChatMailboxId_(browserId) {
  if (!validStaffBrowserId_(browserId)) return '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, browserId, Utilities.Charset.UTF_8);
  return 'mbx-' + bytes.map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}
function staffChatMemberDirectory_(browserId, nickname, properties) {
  const self = staffChatMailboxId_(browserId);
  if (self && properties.getProperty(STAFF_CHAT_MEMBER_PREFIX + self) === null) {
    properties.setProperty(STAFF_CHAT_MEMBER_PREFIX + self, nickname || '管理者');
  }
  const values = properties.getProperties();
  const members = Object.keys(values)
    .filter(key => key.indexOf(STAFF_CHAT_MEMBER_PREFIX) === 0)
    .map(key => ({
      mailboxId: key.slice(STAFF_CHAT_MEMBER_PREFIX.length),
      name: String(values[key] || '管理者').slice(0, 24)
    }))
    .filter(member => /^mbx-[0-9a-f]{64}$/.test(member.mailboxId) && member.mailboxId !== self);
  members.sort((a, b) => a.name.localeCompare(b.name, 'ja') || a.mailboxId.localeCompare(b.mailboxId));
  return {self, members: members.slice(0, 200)};
}
function staffChatPrivateRecipient_(recipientId, browserId) {
  const recipient = typeof recipientId === 'string' ? recipientId.trim().toLowerCase() : '';
  if (!recipient) return '';
  if (!/^mbx-[0-9a-f]{64}$/.test(recipient)) throw new Error('個人宛ての宛先コードを確認してください。');
  const self = staffChatMailboxId_(browserId);
  if (!self) throw new Error('送信元の連携IDが正しくありません。');
  if (recipient === self) throw new Error('自分自身を個人宛てに指定できません。');
  if (PropertiesService.getScriptProperties().getProperty(STAFF_CHAT_MEMBER_PREFIX + recipient) === null) {
    throw new Error('宛先の管理者が見つかりません。相手に一度管理者チャットを開いてもらってください。');
  }
  return recipient;
}
function staffChatCanView_(row, browserId) {
  const recipient = String(row[10] || '');
  return !recipient || (!!validStaffBrowserId_(browserId) &&
    (row[3] === browserId || recipient === staffChatMailboxId_(browserId)));
}

function staffChatConversationList_(sheet, last, browserId, mailbox, properties) {
  if (!mailbox || last < 2 || sheet.getMaxColumns() < 11) return [];
  const authors = sheet.getRange(2, 4, last - 1, 1).getValues();
  const recipients = sheet.getRange(2, 11, last - 1, 1).getValues();
  const conversations = new Map();
  const mailboxes = new Map();
  for (let i = recipients.length - 1; i >= 0; i--) {
    const recipient = recipients[i][0];
    const author = authors[i][0];
    if (!recipient || (author !== browserId && recipient !== mailbox)) continue;
    if (!mailboxes.has(author)) mailboxes.set(author, staffChatMailboxId_(author));
    const peer = author === browserId ? recipient : mailboxes.get(author);
    if (!peer || peer === mailbox || conversations.has(peer)) continue;
    conversations.set(peer, {
      mailboxId: peer,
      name: properties.getProperty(STAFF_CHAT_MEMBER_PREFIX + peer) || '管理者'
    });
  }
  return Array.from(conversations.values());
}

/**
 * 管理者専用チャット。通常は従来互換の直近200件取得。
 * {limit:20} で新着20件だけ、{beforeRow:N,limit:180} で古い投稿を追加取得。
 * {room:''} は全体トーク、{room:宛先コード} はその相手との個別トーク。
 * {mode:'conversations'} は送受信履歴のある相手の一覧を返す。
 * {mode:'summary'} とトーク一覧は本文を読まず、直近200行の未読件数も返す。
 */
/** 旧スプレッドシートの既読ブラウザIDを、個人トークの相手のメールボックスIDと照合する。 */
function staffPeerHasRead_(readerBrowserIds, recipientMailbox) {
  if (!/^mbx-[0-9a-f]{64}$/.test(String(recipientMailbox || ''))) return false;
  return readerBrowserIds.some(id => validStaffBrowserId_(id) &&
    staffChatMailboxId_(id) === recipientMailbox);
}

function getStaffChatMessages(adminToken, browserId, pageOptions) {
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  const opts = pageOptions && typeof pageOptions === 'object' && !Array.isArray(pageOptions)
    ? pageOptions : {};
  const summaryOnly = opts.mode === 'summary' || opts.mode === 'conversations';
  const roomScoped = Object.prototype.hasOwnProperty.call(opts, 'room');
  const room = opts.room;
  if (roomScoped && room !== '' && (typeof room !== 'string' || !/^mbx-[0-9a-f]{64}$/.test(room))) {
    throw new Error('トーク相手を確認できません。');
  }
  const browserValid = validStaffBrowserId_(browserId);
  const mailbox = browserValid ? staffChatMailboxId_(browserId) : '';
  if (roomScoped && room && (!mailbox || room === mailbox)) throw new Error('トーク相手を確認できません。');
  const olderPage = Number.isSafeInteger(opts.beforeRow) && opts.beforeRow >= 2;
  const limit = Number.isSafeInteger(opts.limit)
    ? Math.max(1, Math.min(CHAT_MAX_MESSAGES, opts.limit)) : CHAT_MAX_MESSAGES;
  // 古いページを取得するときはオンライン状況や管理者一覧を毎回再計算しない。
  const onlineCount = olderPage || opts.separatePresence === true ? null : countOnlineStaffBrowsers_(browserId);
  const properties = PropertiesService.getScriptProperties();
  const nickname = olderPage ? '' :
    (validStaffBrowserId_(browserId) ? (properties.getProperty('LINK_CORE_STAFF_NAME_' + browserId) || '') : '');
  const directory = olderPage ? {self:'', members:[]} :
    staffChatMemberDirectory_(browserId, nickname, properties);
  const metadata = olderPage ? {} : {
    onlineCount, nickname, mailboxId: directory.self, members: directory.members
  };
  if (supabaseChatMode_() === 'supabase') return supabaseStaffChatMessages_(opts, mailbox, metadata, limit);
  const sheet = staffChatSheet_(false);
  const last = sheet ? sheet.getLastRow() : 0;
  if (opts.mode === 'conversations') {
    metadata.conversations = staffChatConversationList_(sheet, last, browserId, mailbox, properties);
  }
  if (roomScoped) metadata.room = room;
  if (last < 2) return Object.assign({messages:[], nextCursor:null, unreadCount:0},metadata);
  const first = roomScoped ? 2 : Math.max(2, last - CHAT_MAX_MESSAGES + 1);
  if (summaryOnly) {
    // 本文・添付を読み取らない軽量モード。既読数はこれまでと同じ直近200件。
    const count = last - first + 1;
    const identities = sheet.getRange(first, 4, count, 2).getValues();
    const recipients = sheet.getMaxColumns() >= 11
      ? sheet.getRange(first, 11, count, 1).getValues()
      : Array.from({length:count}, () => ['']);
    let unreadCount = 0;
    let latestUnreadRoom = null;
    for (let i = 0; i < identities.length; i++) {
      const author = String(identities[i][0] || '');
      const readers = String(identities[i][1] || '').split(',').filter(Boolean);
      const recipient = String(recipients[i][0] || '');
      const canView = !recipient || (browserValid && (author === browserId || recipient === mailbox));
      if (canView && browserValid && author !== browserId && !readers.includes(browserId)) {
        unreadCount++;
        latestUnreadRoom = recipient ? (staffChatMailboxId_(author) || null) : '';
      }
    }
    return Object.assign({messages:[], nextCursor:null, unreadCount, latestUnreadRoom},metadata);
  }

  let cursor = olderPage ? Math.min(last, opts.beforeRow) : last;
  if (cursor < first) return Object.assign({messages:[],nextCursor:null}, metadata);
  const messages = [];
  const names = Object.create(null);
  function nicknameFor(id) {
    if (!validStaffBrowserId_(id)) return '';
    if (names[id] === undefined) names[id] = properties.getProperty('LINK_CORE_STAFF_NAME_' + id) || '';
    return names[id];
  }
  // ページ単位で読み取り。個人宛て非公開投稿は件数に含めず、
  // 見られる投稿を新着順で最大limit件集める。
  while (cursor >= first && messages.length < limit) {
    const start = Math.max(first, cursor - (roomScoped ? CHAT_MAX_MESSAGES : 40) + 1);
    const rows = sheet.getRange(start, 1, cursor - start + 1, Math.min(11, sheet.getMaxColumns())).getValues();
    let finished = false;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const recipient = String(row[10] || '');
      const own = browserValid && row[3] === browserId;
      if (!row[0] || (recipient && !own && recipient !== mailbox)) continue;
      if (roomScoped) {
        const peer = recipient ? (own ? recipient : staffChatMailboxId_(row[3])) : '';
        if (peer !== room) continue;
      }
      const readers = String(row[4] || '').split(',').filter(Boolean);
      messages.push({
        id: String(row[0]), author: nicknameFor(row[3]) || '管理者',
        message: String(row[1]), createdAt: toIso_(row[2]), own,
        readCount: readers.length, unread: !!browserId && !own && !readers.includes(browserId),
        // 自分が送った個人メッセージのみ、実際の相手の既読に基づく状態を返す。
        peerRead: !!roomScoped && !!room && own && recipient === room
          ? staffPeerHasRead_(readers, room) : null,
        private: !!recipient,
        recipientName: recipient ? (properties.getProperty(STAFF_CHAT_MEMBER_PREFIX + recipient) || '管理者') : '',
        attachment: row[5] ? {
          name: String(row[6] || 'attachment'), mime: String(row[7] || ''), size: Number(row[8] || 0)
        } : null
      });
      if (messages.length >= limit) {
        cursor = start + i - 1;
        finished = true;
        break;
      }
    }
    if (!finished) cursor = start - 1;
  }
  messages.reverse();
  return Object.assign({messages, nextCursor: cursor >= first ? cursor : null},metadata);
}

function markStaffChatRead(ids, browserId, adminToken) {
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  if (!validStaffBrowserId_(browserId) || !Array.isArray(ids) || ids.length > CHAT_MAX_MESSAGES) {
    throw new Error('既読にするメッセージを確認できません。');
  }
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,'staff');
    requireChatWritable_();
    if (supabaseChatMode_() === 'supabase') {
      const messageIds = ids.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 200);
      if (messageIds.length) supabaseChatRequest_('post', 'rpc/link_core_chat_staff_read',
        {message_ids:messageIds, mailbox:staffChatMailboxId_(browserId)});
      return {ok:true};
    }
    const sheet = staffChatSheet_(false);
    const last = sheet ? sheet.getLastRow() : 0;
    if (last < 2) return {ok: true};
    const wanted = new Set(ids);
    const mailbox = staffChatMailboxId_(browserId);
    for (let end = last; end >= 2 && wanted.size;) {
      const start = Math.max(2, end - CHAT_MAX_MESSAGES + 1);
      const rows = sheet.getRange(start, 1, end - start + 1, Math.min(11, sheet.getMaxColumns())).getValues();
      let changes = [];
      let changeStart = 0;
      rows.forEach((row, index) => {
        const value = String(row[4] || '');
        const recipient = String(row[10] || '');
        const readers = value.split(',').filter(Boolean);
        if (wanted.delete(String(row[0])) && row[3] !== browserId &&
            (!recipient || recipient === mailbox) && !readers.includes(browserId) && value.length < 45000) {
          if (!changes.length) changeStart = start + index;
          changes.push([readers.concat(browserId).join(',')]);
        } else if (changes.length) {
          sheet.getRange(changeStart, 5, changes.length, 1).setValues(changes);
          changes = [];
        }
      });
      if (changes.length) sheet.getRange(changeStart, 5, changes.length, 1).setValues(changes);
      end = start - 1;
    }
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function validStaffBrowserId_(id) {
  return typeof id === 'string' && /^staff-[0-9a-f]{32}$/.test(id);
}

function sendStaffChatMessage(message, adminToken, browserId, recipientId) {
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  const body = cleanText_(message, CHAT_MAX_LENGTH);
  if (!body) throw new Error('メッセージを入力してください。');
  const recipient = staffChatPrivateRecipient_(recipientId, browserId);
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,'staff');
    requireChatWritable_();
    if (supabaseChatMode_() === 'supabase') {
      supabaseChatInsert_('staff', {body, sender:staffChatMailboxId_(browserId), recipient});
      return {ok:true};
    }
    staffChatSheet_(true).appendRow([
      Utilities.getUuid(), safeCell_(body), new Date(), validStaffBrowserId_(browserId) ? browserId : '', '',
      '', '', '', '', '', recipient
    ]);
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

/* ===== 管理者専用チャット：非公開Drive添付 ===== */
const STAFF_ATTACHMENT_INLINE_MAX_BYTES = 2 * 1024 * 1024;
const STAFF_ATTACHMENT_MAX_BYTES = 40 * 1024 * 1024; // 33.8MB動画に対応する40MiB上限
const STAFF_ATTACHMENT_CHUNK_BYTES = 1024 * 1024;
const STAFF_ATTACHMENT_UPLOAD_TTL = 2 * 60 * 60;
const STAFF_ATTACHMENT_FOLDER_PROPERTY = 'LINK_CORE_STAFF_ATTACHMENTS_FOLDER_ID';
const STAFF_ATTACHMENT_MIME = Object.freeze({
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  html: 'text/html', htm: 'text/html', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v'
});

function staffAttachmentFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(STAFF_ATTACHMENT_FOLDER_PROPERTY);
  if (savedId) return DriveApp.getFolderById(savedId);
  const folder = DriveApp.createFolder('LINK CORE - Private Staff Chat Attachments');
  props.setProperty(STAFF_ATTACHMENT_FOLDER_PROPERTY, folder.getId());
  return folder;
}

function staffAttachmentFileIsInFolder_(file) {
  const id = PropertiesService.getScriptProperties().getProperty(STAFF_ATTACHMENT_FOLDER_PROPERTY);
  if (!id) return false;
  const parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === id) return true;
  return false;
}


function validateStaffAttachmentMeta_(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('添付データが不正です。');
  const filename = String(payload.name || '').replace(/[\\/]/g, '_').replace(/[\x00-\x1f\x7f]/g, '').trim();
  if (!filename || filename.length > 150 || filename.charAt(0) === '.' || /[:<>"|?*]/.test(filename)) throw new Error('ファイル名を確認してください（150文字以内）。');
  const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';
  const mime = STAFF_ATTACHMENT_MIME[ext];
  if (!mime) throw new Error('このファイル形式は添付できません。');
  const incomingMime = String(payload.mime || '').toLowerCase();
  const fileMimeAlias = (['html','htm'].includes(ext) && ['text/plain','application/octet-stream'].includes(incomingMime)) || (ext === 'csv' && incomingMime === 'application/vnd.ms-excel') ||
    (ext === 'zip' && ['application/x-zip-compressed','application/x-zip','application/octet-stream'].includes(incomingMime)) ||
    (ext === 'm4v' && incomingMime === 'video/mp4') ||
    (['mp4', 'mov', 'm4v', 'webm'].includes(ext) && incomingMime === 'application/octet-stream');
  if (incomingMime && incomingMime !== mime && !fileMimeAlias) {
    throw new Error('ファイルの拡張子と形式が一致しません。');
  }
  const size = Number(payload.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > STAFF_ATTACHMENT_MAX_BYTES) {
    throw new Error('添付ファイルは40 MiB以内にしてください。');
  }
  return {filename, mime, size, ext};
}

function validateStaffAttachment_(payload) {
  const meta = validateStaffAttachmentMeta_(payload);
  const {filename, mime, ext} = meta;
  const expectedSize = meta.size;
  if (expectedSize > STAFF_ATTACHMENT_INLINE_MAX_BYTES) {
    throw new Error('2 MiBを超えるファイルは分割アップロードで送信してください。');
  }
  const encoded = payload.base64;
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(STAFF_ATTACHMENT_INLINE_MAX_BYTES / 3) * 4 + 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('添付データの形式が不正です。');
  const bytes = Utilities.base64Decode(encoded);
  if (bytes.length !== expectedSize) throw new Error('ファイルサイズが一致しません。');
  validateAttachmentSignature_(bytes, ext);
  return {filename, mime, bytes, size:expectedSize};
}

/** 投稿とファイルを1回の呼び出しで作成。requestIdでタイムアウト後の再送を冪等化。 */
function sendStaffChatAttachment(message, payload, requestId, browserId, recipientOrToken, adminToken) {
  // 古い画面からの5引数呼び出しは全員宛てとして扱う。
  if (adminToken === undefined) { adminToken = recipientOrToken; recipientOrToken = ''; }
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  if (!validStaffBrowserId_(browserId)) throw new Error('送信元ブラウザを確認できません。');
  if (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestId)) throw new Error('送信IDが不正です。');
  const body = cleanText_(message, CHAT_MAX_LENGTH);
  const recipient = staffChatPrivateRecipient_(recipientOrToken, browserId);
  const attachment = validateStaffAttachment_(payload);
  const lock = resourceLock_('chat');
  lock.acquire(15000);
  let uploaded = null;
  try {
    requireAdmin_(adminToken,null,'staff');
    requireChatWritable_();
    if (supabaseChatMode_() === 'supabase') {
      const sender = staffChatMailboxId_(browserId);
      const [existing] = supabaseChatRows_({kind:'eq.staff', request_id:'eq.'+requestId, select:'sender,recipient', limit:1});
      if (existing) {
        if (existing.sender !== sender || existing.recipient !== recipient) throw new Error('送信IDが重複しています。');
        return {ok:true, duplicate:true};
      }
      uploaded = staffAttachmentFolder_().createFile(Utilities.newBlob(attachment.bytes, attachment.mime, attachment.filename));
      supabaseChatInsert_('staff', {body, sender, recipient, file_id:uploaded.getId(), file_name:attachment.filename,
        file_mime:attachment.mime, file_size:attachment.size, request_id:requestId});
      return {ok:true};
    }
    const sheet = staffChatSheet_(true);
    const last = sheet.getLastRow();
    if (last >= 2) {
      const ids = sheet.getRange(2, 10, last - 1, 1).getDisplayValues();
      if (ids.some(row => row[0] === requestId)) return {ok: true, duplicate: true};
    }
    const folder = staffAttachmentFolder_();
    const blob = Utilities.newBlob(attachment.bytes, attachment.mime, attachment.filename);
    uploaded = folder.createFile(blob);
    sheet.appendRow([
      Utilities.getUuid(), safeCell_(body), new Date(), browserId, '',
      uploaded.getId(), safeCell_(attachment.filename), attachment.mime, attachment.size, requestId, recipient
    ]);
    return {ok: true};
  } catch (error) {
    if (uploaded) {
      try { uploaded.setTrashed(true); } catch (cleanupError) { console.error('添付の後始末に失敗:', cleanupError); }
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}


/* ===== 大容量添付：Drive API再開可能アップロード（1MiBずつ） =====
 * OAuthトークンとDriveのアップロードURLはGASだけに保持する。
 * ブラウザ側は既存のGoogle Apps Script認証を通して各チャンクを送る。
 * 未完了データは約2時間で失効。完了後にチャット投稿と紐付ける。
 */
function staffLargeUploadKey_(requestId) {
  if (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestId)) {
    throw new Error('ファイルの送信IDが不正です。');
  }
  return 'LC_STAFF_LARGE_' + requestId;
}
function staffLargeUploadState_(requestId, browserId) {
  const state = CacheService.getScriptCache().get(staffLargeUploadKey_(requestId));
  if (!state) throw new Error('アップロードの有効期限が切れました。ファイルを選び直して送信してください。');
  const data = JSON.parse(state);
  if (data.browserId !== browserId) throw new Error('アップロード元が一致しません。');
  return data;
}
function staffSaveLargeUpload_(state) {
  CacheService.getScriptCache().put(staffLargeUploadKey_(state.requestId),
    JSON.stringify(state), STAFF_ATTACHMENT_UPLOAD_TTL);
}
function staffDriveUploadHeaders_(response) {
  return response.getAllHeaders ? response.getAllHeaders() : response.getHeaders();
}
function staffDriveUploadHeader_(response, name) {
  const headers = staffDriveUploadHeaders_(response);
  const key = Object.keys(headers).find(k => k.toLowerCase() === name.toLowerCase());
  return key ? String(headers[key]) : '';
}
function staffDriveLargeUploadStatus_(state) {
  const response = UrlFetchApp.fetch(state.sessionUrl, {
    method:'put', followRedirects:false, headers:{
      Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
      'Content-Range':'bytes */' + state.size
    },
    contentType:state.mime, payload:'', muteHttpExceptions:true
  });
  return staffDriveApplyUploadResponse_(state, response);
}
function staffDriveApplyUploadResponse_(state, response) {
  const status = response.getResponseCode();
  if (status === 308) {
    const received = staffDriveUploadHeader_(response, 'Range');
    const matched = received.match(/^bytes=0-(\d+)$/i);
    state.offset = matched ? Number(matched[1]) + 1 : 0;
    if (!Number.isSafeInteger(state.offset) || state.offset > state.size) {
      throw new Error('アップロード進捗が不正です。');
    }
  } else if (status === 200 || status === 201) {
    let item;
    try { item = JSON.parse(response.getContentText()); } catch (_) {}
    if (!item || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.id)) {
      throw new Error('Driveへのアップロード完了を確認できませんでした。');
    }
    state.fileId = item.id;
    state.offset = state.size;
  } else {
    throw new Error('Driveへのアップロードに失敗しました（HTTP ' + status + '）。');
  }
  staffSaveLargeUpload_(state);
  return {ok:true, offset:state.offset, complete:!!state.fileId};
}

function startStaffChatLargeUpload(message, payload, requestId, browserId, recipientOrToken, adminToken) {
  if (adminToken === undefined) { adminToken = recipientOrToken; recipientOrToken = ''; }
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  if (!validStaffBrowserId_(browserId)) throw new Error('送信元ブラウザを確認できません。');
  staffLargeUploadKey_(requestId);
  requireChatWritable_();
  const meta = validateStaffAttachmentMeta_(payload);
  const recipient = staffChatPrivateRecipient_(recipientOrToken, browserId);
  const body = cleanText_(message, CHAT_MAX_LENGTH);
  const transfer = resourceLock_('staffTransfer');
  const lock = resourceLock_('chat');
  transfer.acquire(20000);
  try {
    lock.acquire(20000);
    requireAdmin_(adminToken,null,'staff');
    let cached = CacheService.getScriptCache().get(staffLargeUploadKey_(requestId));
    if (cached) {
      const state = JSON.parse(cached);
      if (state.browserId !== browserId || state.recipient !== recipient ||
          state.filename !== meta.filename || state.size !== meta.size ||
          state.mime !== meta.mime || state.message !== body) {
        throw new Error('送信IDが別の添付データと重複しています。');
      }
      return {ok:true, offset:state.offset, complete:!!state.fileId,
        chunkSize:STAFF_ATTACHMENT_CHUNK_BYTES};
    }
    if (supabaseChatMode_() === 'supabase') {
      const [existing] = supabaseChatRows_({kind:'eq.staff',request_id:'eq.'+requestId,
        select:'sender,recipient', limit:1});
      if (existing) {
        if (existing.sender !== staffChatMailboxId_(browserId) || existing.recipient !== recipient) {
          throw new Error('送信IDが別の投稿に使用されています。');
        }
        return {ok:true, done:true, duplicate:true};
      }
    } else {
      const sheet = staffChatSheet_(false);
      const last = sheet ? sheet.getLastRow() : 0;
      if (last >= 2 &&
          sheet.getRange(2, 10, last - 1, 1).getDisplayValues().some(row => row[0] === requestId)) {
        return {ok:true, done:true, duplicate:true};
      }
    }
    const folder = staffAttachmentFolder_();
    const response = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size', {
      method:'post', contentType:'application/json',followRedirects:false,
      headers:{
        Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
        'X-Upload-Content-Type':meta.mime,
        'X-Upload-Content-Length':String(meta.size)
      },
      payload:JSON.stringify({name:meta.filename,mimeType:meta.mime,parents:[folder.getId()]}),
      muteHttpExceptions:true
    });
    if (response.getResponseCode() !== 200) {
      throw new Error('Driveのアップロード準備に失敗しました（HTTP ' + response.getResponseCode() + '）。');
    }
    const sessionUrl = staffDriveUploadHeader_(response, 'Location');
    if (!/^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files(?:\?|\/)/.test(sessionUrl)) {
      throw new Error('Driveのアップロード先を確認できませんでした。');
    }
    const state = {requestId,browserId,recipient,message:body,filename:meta.filename,
      mime:meta.mime,size:meta.size,offset:0,fileId:'',sessionUrl};
    staffSaveLargeUpload_(state);
    return {ok:true,offset:0,complete:false,chunkSize:STAFF_ATTACHMENT_CHUNK_BYTES};
  } finally {
    try { lock.releaseLock(); } finally { transfer.releaseLock(); }
  }
}

function appendStaffChatLargeUploadChunk(requestId, browserId, offset, base64, adminToken) {
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  if (!validStaffBrowserId_(browserId)) throw new Error('送信元ブラウザを確認できません。');
  const lock = resourceLock_('staffTransfer');
  lock.acquire(20000);
  try {
    requireAdmin_(adminToken,null,'staff');
    const state = staffLargeUploadState_(requestId, browserId);
    if (state.fileId) return {ok:true,offset:state.size,complete:true};
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > state.size) {
      throw new Error('送信位置が不正です。');
    }
    if (offset !== state.offset) {
      // 通信失敗後に同じチャンクが再送された場合は進捗のみ返す。
      return {ok:true,offset:state.offset,complete:false};
    }
    if (typeof base64 !== 'string' || base64.length > Math.ceil(STAFF_ATTACHMENT_CHUNK_BYTES / 3) * 4 + 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error('分割データが不正です。');
    const bytes = Utilities.base64Decode(base64);
    if (!bytes.length || bytes.length > STAFF_ATTACHMENT_CHUNK_BYTES ||
        offset + bytes.length > state.size ||
        (offset + bytes.length < state.size && bytes.length % (256 * 1024) !== 0)) {
      throw new Error('分割データの容量が不正です。');
    }
    if (offset === 0) validateAttachmentSignature_(bytes, state.filename.split('.').pop().toLowerCase());
    let response;
    try {
      response = UrlFetchApp.fetch(state.sessionUrl, {
        method:'put',contentType:state.mime,payload:bytes,followRedirects:false,
        headers:{
          Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
          'Content-Range':'bytes ' + offset + '-' + (offset + bytes.length - 1) + '/' + state.size
        },
        muteHttpExceptions:true
      });
    } catch (_) {
      // アップロード自体が成功し、GASへの応答だけ失われた場合に備え進捗を再照会。
      return staffDriveLargeUploadStatus_(state);
    }
    if (![200,201,308].includes(response.getResponseCode())) {
      return staffDriveLargeUploadStatus_(state);
    }
    return staffDriveApplyUploadResponse_(state, response);
  } finally {
    lock.releaseLock();
  }
}

function finishStaffChatLargeUpload(requestId, browserId, adminToken) {
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  if (!validStaffBrowserId_(browserId)) throw new Error('送信元ブラウザを確認できません。');
  const transfer = resourceLock_('staffTransfer');
  const lock = resourceLock_('chat');
  transfer.acquire(20000);
  try {
    lock.acquire(20000);
    requireAdmin_(adminToken,null,'staff');
    requireChatWritable_();
    const state = staffLargeUploadState_(requestId, browserId);
    if (!state.fileId || state.offset !== state.size) throw new Error('アップロードがまだ完了していません。');
    const uploaded = DriveApp.getFileById(state.fileId);
    if (uploaded.isTrashed() || !staffAttachmentFileIsInFolder_(uploaded) || uploaded.getSize() !== state.size) {
      throw new Error('保存された添付ファイルを確認できませんでした。');
    }
    if (supabaseChatMode_() === 'supabase') {
      const [existing] = supabaseChatRows_({kind:'eq.staff',request_id:'eq.'+requestId,
        select:'sender,recipient,file_id',limit:1});
      if (existing) {
        if (existing.sender !== staffChatMailboxId_(browserId) || existing.recipient !== state.recipient) {
          throw new Error('送信IDが別の投稿に使用されています。');
        }
        if (existing.file_id !== state.fileId) uploaded.setTrashed(true);
        CacheService.getScriptCache().remove(staffLargeUploadKey_(requestId));
        return {ok:true,duplicate:true};
      }
      supabaseChatInsert_('staff', {body:state.message, sender:staffChatMailboxId_(browserId),
        recipient:state.recipient,file_id:state.fileId,file_name:state.filename,
        file_mime:state.mime,file_size:state.size,request_id:requestId});
    } else {
      const sheet = staffChatSheet_(true);
      const last = sheet.getLastRow();
      if (last >= 2 &&
          sheet.getRange(2, 10, last - 1, 1).getDisplayValues().some(row => row[0] === requestId)) {
        CacheService.getScriptCache().remove(staffLargeUploadKey_(requestId));
        return {ok:true,duplicate:true};
      }
      sheet.appendRow([Utilities.getUuid(),safeCell_(state.message),new Date(),browserId,'',
        state.fileId,safeCell_(state.filename),state.mime,state.size,requestId,state.recipient]);
    }
    CacheService.getScriptCache().remove(staffLargeUploadKey_(requestId));
    return {ok:true};
  } finally {
    try { lock.releaseLock(); } finally { transfer.releaseLock(); }
  }
}

/** Drive共有URLは渡さず、認証済み管理者に該当投稿のデータのみ返す。 */

function staffAttachmentAuthorizedFile_(messageId, browserId) {
  if (typeof messageId !== 'string' || !/^[0-9a-f-]{36}$/i.test(messageId)) throw new Error('投稿IDが不正です。');
  let row;
  if (supabaseChatMode_() === 'supabase') {
    const [message] = supabaseChatRows_({kind:'eq.staff', id:supabaseChatIdFilter_(messageId),
      or:supabaseStaffAccess_(staffChatMailboxId_(browserId)),
      select:'file_id,file_name,file_mime,file_size',limit:1});
    if (message?.file_id) row = [,,,,,message.file_id,message.file_name,message.file_mime,message.file_size];
  } else {
    const sheet = staffChatSheet_(false);
    const last = sheet ? sheet.getLastRow() : 0;
    if (last >= 2) {
      const rows = sheet.getRange(2, 1, last - 1, Math.min(11, sheet.getMaxColumns())).getValues();
      const message = rows.find(item => String(item[0]) === messageId);
      if (message && staffChatCanView_(message, browserId)) row = message;
    }
  }
  if (!row || !row[5]) throw new Error('添付ファイルは見つかりませんでした。');
  const file = DriveApp.getFileById(String(row[5]));
  if (!staffAttachmentFileIsInFolder_(file) || file.isTrashed()) throw new Error('添付ファイルを取得できません。');
  const size = file.getSize();
  if (size < 1 || size > STAFF_ATTACHMENT_MAX_BYTES) throw new Error('添付ファイルの容量が上限を超えています。');
  return {file,size,name:String(row[6] || 'attachment'),
    mime:String(row[7] || 'application/octet-stream')};
}

/** 2MiB以下は従来のBase64、動画など大容量は分割ダウンロードに切り替える。 */
function getStaffChatAttachment(messageId, browserOrToken, adminToken) {
  const browserId = adminToken === undefined ? '' : browserOrToken;
  if (adminToken === undefined) adminToken = browserOrToken;
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  const item = staffAttachmentAuthorizedFile_(messageId, browserId);
  const meta = {name:item.name,mime:item.mime,size:item.size};
  if (item.size > STAFF_ATTACHMENT_INLINE_MAX_BYTES) {
    return Object.assign(meta,{chunked:true,chunkSize:STAFF_ATTACHMENT_CHUNK_BYTES});
  }
  return Object.assign(meta,{base64:Utilities.base64Encode(item.file.getBlob().getBytes())});
}

/** メッセージへのアクセス権を毎回確認し、DriveのRange APIから1MiBずつ返す。 */
function getStaffChatAttachmentChunk(messageId, offset, browserOrToken, adminToken) {
  const browserId = adminToken === undefined ? '' : browserOrToken;
  if (adminToken === undefined) adminToken = browserOrToken;
  requireAdmin_(adminToken,null,'staff');
  requireStaffSupabase_();
  const item = staffAttachmentAuthorizedFile_(messageId, browserId);
  if (item.size <= STAFF_ATTACHMENT_INLINE_MAX_BYTES) {
    throw new Error('このファイルは通常のダウンロードを使用してください。');
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= item.size ||
      offset % STAFF_ATTACHMENT_CHUNK_BYTES !== 0) throw new Error('ダウンロード位置が不正です。');
  const end = Math.min(offset + STAFF_ATTACHMENT_CHUNK_BYTES,item.size) - 1;
  const response = UrlFetchApp.fetch(
    'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(item.file.getId()) + '?alt=media',
    {method:'get',headers:{
      Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
      Range:'bytes=' + offset + '-' + end
    },muteHttpExceptions:true}
  );
  if (response.getResponseCode() !== 206) {
    throw new Error('Driveから動画を分割取得できませんでした（HTTP ' + response.getResponseCode() + '）。');
  }
  const bytes = response.getContent();
  if (bytes.length !== end - offset + 1) throw new Error('取得した動画データの長さが一致しません。');
  return {ok:true,base64:Utilities.base64Encode(bytes),offset,
    nextOffset:end + 1,size:item.size};
}

function deleteStaffChatMessage(id, browserId, adminToken) {
  requireAdmin_(adminToken, 'deleteStaffChatMessage','staff');
  requireStaffSupabase_();
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || !validStaffBrowserId_(browserId)) {
    throw new Error('投稿を確認できません。');
  }
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,'staff');
    requireChatWritable_();
    if (supabaseChatMode_() === 'supabase') {
      const [row] = supabaseChatRows_({kind:'eq.staff', id:supabaseChatIdFilter_(id), select:'sender,file_id', limit:1});
      if (!row) return {ok:true};
      if (row.sender !== staffChatMailboxId_(browserId)) throw new Error('自分の投稿のみ削除できます。');
      supabaseChatDelete_('staff', id);
      trashStaffChatFile_(row.file_id);
      return {ok:true};
    }
    const sheet = staffChatSheet_(false);
    const last = sheet ? sheet.getLastRow() : 0;
    if (last < 2) return {ok: true};
    const match = sheet.getRange(2, 1, last - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
    if (!match) return {ok: true};
    const row = match.getRow();
    const [author, , fileId] = sheet.getRange(row, 4, 1, 3).getValues()[0];
    if (author !== browserId) throw new Error('自分の投稿のみ削除できます。');
    const attachmentId = String(fileId || '');
    sheet.deleteRow(row);
    trashStaffChatFile_(attachmentId);
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function trashStaffChatFile_(attachmentId) {
  if (!attachmentId) return;
  try {
    const file = DriveApp.getFileById(attachmentId);
    if (staffAttachmentFileIsInFolder_(file)) file.setTrashed(true);
  } catch (error) {
    console.error('投稿削除後のDrive添付削除に失敗:', error);
  }
}

function staffChatSheet_(create) {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(id);
  let sheet = spreadsheet.getSheetByName('AdminChatMessages');
  if (!sheet && create) sheet = spreadsheet.insertSheet('AdminChatMessages');
  if (create && sheet.getLastRow() === 0) sheet.appendRow(['ID', 'メッセージ', '送信日時', '送信元ブラウザ', '既読ブラウザ']);
  if (create && sheet.getLastColumn() === 3) sheet.getRange(1, 4, 1, 2).setValues([['送信元ブラウザ', '既読ブラウザ']]);
  if (create && sheet.getLastColumn() < 10) {
    sheet.getRange(1, 6, 1, 5).setValues([['添付DriveID', '添付ファイル名', '添付MIME', '添付サイズ', '添付送信ID']]);
  }
  if (create && sheet.getLastColumn() < 11) {
    if (sheet.getMaxColumns() < 11) sheet.insertColumnsAfter(sheet.getMaxColumns(), 11 - sheet.getMaxColumns());
    sheet.getRange(1, 11).setValue('個人宛先メールボックス');
  }
  return sheet;
}

function recordLinkOperation_(linksSheet, action, id, title) {
  try {
    const spreadsheet = linksSheet.getParent();
    const sheet = spreadsheet.getSheetByName('LinkOperationLogs') || spreadsheet.insertSheet('LinkOperationLogs');
    if (!sheet.getLastRow()) sheet.appendRow(['日時', '操作', 'リンクID', 'リンク名']);
    sheet.appendRow([new Date(), action, safeCell_(String(id)), safeCell_(String(title || ''))]);
  } catch (error) {
    console.error('リンク操作履歴を保存できませんでした。', error.message);
  }
}

function getLinkOperationLogs(adminToken) {
  requireAdmin_(adminToken,null,'operations');
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const sheet = SpreadsheetApp.openById(id).getSheetByName('LinkOperationLogs');
  const last = sheet ? sheet.getLastRow() : 0;
  if (last < 2) return {logs: []};
  const first = Math.max(2, last - 199);
  const logs = sheet.getRange(first, 1, last - first + 1, 4).getValues().reverse()
    .map(([date, action, linkId, title]) => ({
      date: toIso_(date), action: String(action), linkId: String(linkId), title: String(title)
    }));
  return {logs};
}

/* ===== 利用者来客数：日本時間の日別ユニークブラウザ =====
 * 既存のVisitorLoginLogsとは独立したVisitorCounterVisitsシート。
 * 1行 = 1ブラウザ・1日。複数回のログインや再読み込みで重複しない。
 * ブラウザIDはスクリプト固有saltによるHMAC-SHA256のみ保存し、生IDは記録しない。
 * この統計は導入後の訪問が対象で、過去ログの削除や編集で変化しない。
 */
const VISITOR_COUNTER_SHEET = 'VisitorCounterVisits';
const VISITOR_COUNTER_SALT_PROPERTY = 'LINK_CORE_VISITOR_COUNT_SALT';
const VISITOR_COUNTER_TIMEZONE = 'Asia/Tokyo';
// 2026年11月13日以前はカウントしない（11月14日から集計）。
const VISITOR_COUNTER_MIN_DATE = '2026-11-14';

function visitorCounterToday_() {
  return Utilities.formatDate(new Date(), VISITOR_COUNTER_TIMEZONE, 'yyyy-MM-dd');
}
function visitorCounterDateKey_(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return Utilities.formatDate(value, VISITOR_COUNTER_TIMEZONE, 'yyyy-MM-dd');
  }
  const day = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
}
function visitorCounterSheet_(create) {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if (!id) throw new Error('スプレッドシートIDが未設定です。');
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(VISITOR_COUNTER_SHEET);
  if (!sheet && create) {
    sheet = ss.insertSheet(VISITOR_COUNTER_SHEET);
    // yyyy-MM-ddがスプレッドシートのタイムゾーンで日付に変換されないよう文字列形式で保存。
    sheet.getRange(1, 1, sheet.getMaxRows(), 1).setNumberFormat('@');
  }
  if (sheet && create && sheet.getLastRow() === 0) {
    sheet.appendRow(['日付（JST）', 'ブラウザ識別子（ハッシュ）', '当日の初回来客日時']);
  }
  return sheet;
}
function visitorCounterSalt_() {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty(VISITOR_COUNTER_SALT_PROPERTY);
  if (!salt) {
    salt = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty(VISITOR_COUNTER_SALT_PROPERTY, salt);
  }
  return salt;
}
function visitorCounterDigest_(browserId, salt) {
  return Utilities.computeHmacSha256Signature(browserId, salt)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}
function recordVisitorCounter_(browserId, lockedSpreadsheet) {
  if (typeof browserId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(browserId)) return;
  const cache = CacheService.getScriptCache();
  const day = visitorCounterToday_();
  if (day < VISITOR_COUNTER_MIN_DATE) return;
  const digest = visitorCounterDigest_(browserId, visitorCounterSalt_());
  const cacheKey = 'LINK_CORE_COUNTED_V1_' + day + '_' + digest;
  if (cache.get(cacheKey) === '1') return;
  const lock = lockedSpreadsheet ? null : resourceLock_('logins');
  let acquired = false;
  try {
    if (lock) { lock.acquire(10000); acquired = true; }
    if (cache.get(cacheKey) === '1') return;
    let sheet = lockedSpreadsheet ? lockedSpreadsheet.getSheetByName(VISITOR_COUNTER_SHEET) : null;
    if (!sheet || sheet.getLastRow() === 0) sheet = visitorCounterSheet_(true);
    const last = sheet.getLastRow();
    // Search this browser's history rather than transferring every visitor's rows.
    const matches = last > 1 ? sheet.getRange(2, 2, last - 1, 1)
      .createTextFinder(digest).matchEntireCell(true).matchCase(true).findAll() : [];
    // One date read for the matching span instead of a remote request per visit.
    let counted = false;
    if (matches.length) {
      const rowNumbers = matches.map(cell => cell.getRow());
      const first = rowNumbers.reduce((a,b) => Math.min(a,b)), lastMatch = rowNumbers.reduce((a,b) => Math.max(a,b));
      const dates = sheet.getRange(first, 1, lastMatch - first + 1, 1).getValues();
      counted = rowNumbers.some(row => visitorCounterDateKey_(dates[row - first][0]) === day);
    }
    if (!counted) sheet.appendRow([day, digest, new Date()]);
    // Cache is only an optimization. A miss always checks the persisted records under the lock.
    cache.put(cacheKey, '1', 21600);
  } catch (error) {
    console.error('利用者来客カウンターを記録できませんでした。', error && error.message ? error.message : error);
  } finally {
    if (acquired) lock.releaseLock();
  }
}


/** 過去ログの日時を日本時間の日付に揃える。文字列はシートに表示された日付形式のみ許可。 */
function visitorCounterLegacyDate_(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return Utilities.formatDate(value, VISITOR_COUNTER_TIMEZONE, 'yyyy-MM-dd');
  }
  const match = String(value || '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\s|$)/);
  if (!match) return '';
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

/**
 * 管理者専用：VisitorLoginLogs の指定期間をカウンターに取り込む。
 * 既存記録と同一ブラウザ/同一日はスキップし、何回実行しても結果は増えない。
 * 空欄のIDは来客を特定できないため除外する。生のブラウザIDは移行先に残さない。
 */
function backfillVisitorCounterFromLogs(startDate, endDate, adminToken) {
  requireAdmin_(adminToken,null,'dashboard');
  if (typeof startDate !== 'string' || typeof endDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
      startDate > endDate || startDate < VISITOR_COUNTER_MIN_DATE) {
    throw new Error('来客カウンターには2026年11月14日以降の履歴のみ取り込めます。');
  }
  const firstDay = new Date(startDate + 'T00:00:00Z');
  const lastDay = new Date(endDate + 'T00:00:00Z');
  const span = Math.round((lastDay - firstDay) / 86400000);
  if (!Number.isFinite(span) || span < 0 || span > 31) {
    throw new Error('一度に取り込める期間は32日以内です。');
  }
  const lock = resourceLock_('logins');
  lock.acquire(20000);
  try {
    requireAdmin_(adminToken,null,'dashboard');
    const source = visitorLoginLogSheet_();
    if (!source || source.getLastRow() < 2) {
      throw new Error('VisitorLoginLogs に過去のログがありません。');
    }
    const values = source.getRange(2, 1, source.getLastRow() - 1, 2).getValues();
    const target = visitorCounterSheet_(true);
    const existingRows = target.getLastRow();
    const known = new Set();
    if (existingRows >= 2) {
      const existing = target.getRange(2, 1, existingRows - 1, 2).getValues();
      existing.forEach(row => {
        const day = visitorCounterDateKey_(row[0]);
        const digest = String(row[1] || '');
        if (day && digest) known.add(day + ':' + digest);
      });
    }
    const salt = visitorCounterSalt_();
    const pending = [];
    const byDay = Object.create(null);
    let examined = 0, emptyIds = 0, duplicates = 0;
    values.forEach(row => {
      const dateKey = visitorCounterLegacyDate_(row[0]);
      if (!dateKey || dateKey < startDate || dateKey > endDate) return;
      examined++;
      const browserId = String(row[1] || '').trim();
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(browserId)) {
        emptyIds++;
        return;
      }
      const digest = visitorCounterDigest_(browserId, salt);
      const key = dateKey + ':' + digest;
      if (known.has(key)) {
        duplicates++;
        return;
      }
      known.add(key);
      // 元ログの時刻を可能なら保持。文字列だった場合はJSTのその日00:00を使用。
      const firstSeen = row[0] instanceof Date && !Number.isNaN(row[0].getTime())
        ? row[0] : new Date(dateKey + 'T00:00:00+09:00');
      pending.push([dateKey, digest, firstSeen]);
      byDay[dateKey] = (byDay[dateKey] || 0) + 1;
    });
    if (pending.length) {
      const firstRow = target.getLastRow() + 1;
      const requiredRows = firstRow + pending.length - 1;
      if (target.getMaxRows() < requiredRows) {
        target.insertRowsAfter(target.getMaxRows(), requiredRows - target.getMaxRows());
      }
      target.getRange(firstRow, 1, pending.length, 3).setValues(pending);
    }
    return {
      ok: true, startDate, endDate,
      scanned: examined, imported: pending.length,
      skippedMissingId: emptyIds, skippedDuplicate: duplicates,
      importedDays: Object.keys(byDay).sort().map(date => ({date, count: byDay[date]}))
    };
  } finally {
    lock.releaseLock();
  }
}


/**
 * 管理者のみ：来客カウンターの2026-11-13以前の行を物理削除する。
 * VisitorLoginLogs（ログイン履歴）は削除しない。再実行しても安全。
 */


/** 利用者には当日と累計、管理者には日付別履歴も返す。 */
function getVisitorCounterStats(viewerToken) {
  requireLinkViewer_(viewerToken,'dashboard');
  const today = visitorCounterToday_();
  const sheet = visitorCounterSheet_(false);
  const last = sheet ? sheet.getLastRow() : 0;
  const counts = Object.create(null);
  let total = 0;
  const uniqueBrowsers = new Set();
  if (last >= 2) {
    const values = sheet.getRange(2, 1, last - 1, 2).getValues();
    values.forEach(row => {
      const day = visitorCounterDateKey_(row[0]);
      if (!day || day < VISITOR_COUNTER_MIN_DATE) return;
      counts[day] = (counts[day] || 0) + 1;
      total++;
      const digest=String(row[1]||'').trim().toLowerCase();
      if(/^[a-f0-9]{64}$/.test(digest))uniqueBrowsers.add(digest);
    });
  }
  const result = {today: counts[today] || 0, total: total, date: today, estimatedUsers:uniqueBrowsers.size};
  if (isSessionValid_('ADMIN', viewerToken)) {
    // 直近30日については来客0の日も表示する。
    const keys = new Set(Object.keys(counts));
    const [year, month, day] = today.split('-').map(Number);
    for (let offset = 0; offset < 30; offset++) {
      const dateKey = new Date(Date.UTC(year, month - 1, day - offset)).toISOString().slice(0, 10);
      if (dateKey >= VISITOR_COUNTER_MIN_DATE) keys.add(dateKey);
    }
    result.days = Array.from(keys).sort().reverse().slice(0, 1000)
      .map(date => ({date: date, count: counts[date] || 0}));
  }
  return result;
}

function recordVisitorLogin_(browserId) {
  const idForLog = typeof browserId === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(browserId) ? browserId : '';
  const lock = resourceLock_('logins');
  let locked = false;
  try {
    lock.acquire(5000);
    locked = true;
    const spreadsheet = visitorAccessSpreadsheet_();
    const sheet = spreadsheet.getSheetByName('VisitorLoginLogs') || spreadsheet.insertSheet('VisitorLoginLogs');
    const lastRow = sheet.getLastRow();
    if (!lastRow) sheet.appendRow(['ログイン日時', 'ブラウザID', '履歴ID']);
    else if (sheet.getLastColumn() === 1) sheet.getRange(1, 2).setValue('ブラウザID');
    sheet.appendRow([new Date(), safeCell_(idForLog), Utilities.getUuid()]);
    recordVisitorCounter_(browserId, spreadsheet);
  } catch (error) {
    console.error('利用者ログイン履歴の保存に失敗しました。', error.message);
  } finally {
    if (locked) lock.releaseLock();
  }
}

function getVisitorLoginLogs(adminToken) {
  requireAdmin_(adminToken,null,'logins');
  const properties = PropertiesService.getScriptProperties().getProperties();
  const spreadsheetId = properties[SPREADSHEET_PROPERTY];
  if (!spreadsheetId) throw new Error('スプレッドシートIDが未設定です。');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const lock = resourceLock_('logins');
  let rows, history;
  lock.acquire(10000);
  try {
    const sheet = spreadsheet.getSheetByName('VisitorLoginLogs');
    const last = sheet ? sheet.getLastRow() : 0;
    if (last < 2) return {logs: []};
    const first = Math.max(2, last - 199);
    rows = sheet.getRange(first, 1, last - first + 1, 3).getValues();
    // Only legacy rows need repair. Normal reads do not write to the sheet.
    if (rows.some(row => row[0] && !row[2])) {
      rows.forEach(row => { if (row[0] && !row[2]) row[2] = Utilities.getUuid(); });
      sheet.getRange(first, 3, rows.length, 1).setValues(rows.map(row => [row[2]]));
      sheet.getRange(1, 3).setValue('履歴ID');
    }
    // Keep all dates for an exact streak, but reuse the page when it is complete.
    history = first === 2 ? rows : sheet.getRange(2, 1, last - 1, 2).getValues();
  } finally {
    lock.releaseLock();
  }
  const names = getClickBrowserNames_(spreadsheet);
  const profiles = visitorChatProfilesByBrowser_(spreadsheet);
  const browsers = new Set(rows.filter(row => row[0]).map(row => String(row[1] || '')));
  const streaks = visitorLoginStreaks_(history, browsers, Date.now());
  return {logs: rows.slice().reverse().filter(row => row[0]).map(([date, browserId, id]) => {
    const browser = String(browserId || '');
    const streak = streaks.get(browser) || 0;
    return {
      date:toIso_(date), browserId:browser, id:String(id),
      browserName:names.get(browser) || '',
      school:profiles.get(browser)?.school || '', filter:profiles.get(browser)?.filter || '',
      banned:/^[A-Za-z0-9_-]{8,100}$/.test(browser) && properties['LINK_CORE_BAN_' + browser] === '1',
      loginStreak:streak, regularVisitor:streak >= 3
    };
  })};
}

/** JST has a fixed UTC+9 offset. No remote date formatting is needed per row. */
function visitorLoginStreaks_(history, browsers, now) {
  const dayNumber = value => {
    const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isFinite(timestamp) ? Math.floor((timestamp + 9 * 3600000) / 86400000) : null;
  };
  const today = dayNumber(now);
  const daysByBrowser = new Map();
  history.forEach(([date, browser]) => {
    const key = String(browser || '');
    if (!date || !key || !browsers.has(key)) return;
    const day = dayNumber(date);
    if (day === null || day > today) return;
    if (!daysByBrowser.has(key)) daysByBrowser.set(key, new Set());
    daysByBrowser.get(key).add(day);
  });
  const streaks = new Map();
  daysByBrowser.forEach((days, browser) => {
    let cursor = days.has(today) ? today : today - 1;
    let streak = 0;
    while (days.has(cursor)) { streak++; cursor--; }
    streaks.set(browser, streak);
  });
  return streaks;
}

function visitorLoginLogSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  return SpreadsheetApp.openById(id).getSheetByName('VisitorLoginLogs');
}

function deleteVisitorLoginLog(id, adminToken) {
  requireAdmin_(adminToken, 'deleteVisitorLoginLog',['logins','purge']);
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('履歴IDが不正です。');
  const lock = resourceLock_('logins');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,['logins','purge']);
    const sheet = visitorLoginLogSheet_();
    const last = sheet ? sheet.getLastRow() : 0;
    if (last > 1) {
      const row = sheet.getRange(2, 3, last - 1, 1).getValues().findIndex(value => value[0] === id);
      if (row >= 0) sheet.deleteRow(row + 2);
    }
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function deleteVisitorLoginLogs(adminToken) {
  requireAdmin_(adminToken, 'deleteVisitorLoginLogs',['logins','purge']);
  const lock = resourceLock_('logins');
  lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,['logins','purge']);
    const sheet = visitorLoginLogSheet_();
    const last = sheet ? sheet.getLastRow() : 0;
    if (last > 1) sheet.deleteRows(2, last - 1);
    return {ok: true};
  } finally {
    lock.releaseLock();
  }
}

function setStaffNickname(browserId, nickname, adminToken) {
  requireAdmin_(adminToken, 'setStaffNickname','staff');
  if (!validStaffBrowserId_(browserId)) throw new Error('連携IDが不正です。');
  const name = typeof nickname === 'string' ? nickname.trim() : '';
  if (!name || name.length > 24 || /[\x00-\x1F\x7F]/.test(name)) throw new Error('ニックネームは1〜24文字で入力してください。');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('LINK_CORE_STAFF_NAME_' + browserId, name);
  props.setProperty(STAFF_CHAT_MEMBER_PREFIX + staffChatMailboxId_(browserId), name);
  return {nickname: name};
}

/* Supabase chat storage. Link data, session validation, and Drive attachments remain in GAS. */
function supabaseChatMode_() {
  return PropertiesService.getScriptProperties().getProperty('LINK_CORE_CHAT_BACKEND') || 'sheets';
}

function requireChatWritable_() {
  if (supabaseChatMode_() === 'migrating') throw new Error('チャット履歴の移行中です。完了後に再試行してください。');
}

function supabaseChatConfig_() {
  const props = PropertiesService.getScriptProperties();
  const url = String(props.getProperty('LINK_CORE_SUPABASE_URL') || '').replace(/\/$/, '');
  const credential = props.getProperty('LINK_CORE_SUPABASE_SERVER_KEY');
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !credential) {
    throw new Error('Supabaseの接続設定を確認してください。');
  }
  return {url, credential, props};
}

function supabaseChatRequest_(method, path, payload, preference) {
  const {url, credential} = supabaseChatConfig_();
  const headers = {apikey: credential};
  if (!credential.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + credential;
  if (preference) headers.Prefer = preference;
  const options = {method, headers, muteHttpExceptions: true};
  if (payload !== undefined) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(payload);
  }
  const response = UrlFetchApp.fetch(url + '/rest/v1/' + path, options);
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) throw new Error('Supabaseチャットへの接続に失敗しました（HTTP ' + status + '）。');
  const text = response.getContentText();
  return text ? JSON.parse(text) : null;
}

function supabaseChatRows_(parameters) {
  const query = Object.keys(parameters).map(key => encodeURIComponent(key) + '=' + encodeURIComponent(parameters[key])).join('&');
  return supabaseChatRequest_('get', 'link_core_chat?' + query);
}

function supabaseChatIdFilter_(id) {
  return 'eq.' + id;
}

function supabaseChatInsert_(kind, fields) {
  supabaseChatRequest_('post', 'link_core_chat', Object.assign({
    kind, id: Utilities.getUuid(), created_at: new Date().toISOString()
  }, fields), 'return=minimal');
}

function supabaseChatDelete_(kind, id) {
  supabaseChatRequest_('delete', 'link_core_chat?kind=eq.' + kind +
    '&id=' + encodeURIComponent(supabaseChatIdFilter_(id)), undefined, 'return=minimal');
}

function supabasePublicMessages_() {
  const rows = supabaseChatRows_({kind:'eq.public', select:'id,author,body,created_at,has_image,reply_to', order:'seq.desc', limit:CHAT_MAX_MESSAGES});
  const targets = new Map(rows.map(row => [row.id, row]));
  return rows.reverse().map(row => ({id:row.id, author:row.author, message:row.body,
    createdAt:row.created_at, hasScreenshot:!!row.has_image,
    reply:targets.has(row.reply_to) ? {author:targets.get(row.reply_to).author || '利用者',
      message:String(targets.get(row.reply_to).body || 'メッセージ').slice(0,120)} : undefined}));
}

function supabaseStaffAccess_(mailbox) {
  return mailbox ? '(is_direct.eq.false,recipient.eq.' + mailbox + ',sender.eq.' + mailbox + ')' : '(is_direct.eq.false)';
}

function supabaseStaffChatMessages_(opts, mailbox, metadata, limit) {
  const roomScoped = Object.prototype.hasOwnProperty.call(opts, 'room');
  const base = {kind:'eq.staff', order:'seq.desc', or:supabaseStaffAccess_(mailbox)};
  const summary = opts.mode === 'summary' || opts.mode === 'conversations';
  if (roomScoped) metadata.room = opts.room;
  if (summary) {
    const result = supabaseChatRequest_('post', 'rpc/link_core_staff_summary',
      {mailbox:mailbox || '', include_conversations:opts.mode === 'conversations'});
    if (!result || !Array.isArray(result.messages)) throw new Error('管理者チャット一覧を取得できませんでした。');
    if (opts.mode === 'conversations') {
      if (!Array.isArray(result.conversations)) throw new Error('トーク一覧の応答が不正です。');
      const names = PropertiesService.getScriptProperties().getProperties();
      result.conversations = result.conversations.map(peer => ({
        mailboxId:peer.mailboxId, name:names[STAFF_CHAT_MEMBER_PREFIX + peer.mailboxId] || '管理者'
      }));
    }
    return Object.assign(result, metadata);
  }
  const query = Object.assign(base, {select:'seq,id,sender,recipient,body,created_at,readers,file_name,file_mime,file_size,reply_to', limit:limit+1});
  if (roomScoped) {
    if (opts.room) query.or = '(and(sender.eq.' + mailbox + ',recipient.eq.' + opts.room +
      '),and(sender.eq.' + opts.room + ',recipient.eq.' + mailbox + '))';
    else { delete query.or; query.is_direct = 'eq.false'; }
  }
  if (Number.isSafeInteger(opts.beforeRow) && opts.beforeRow >= 2) query.seq = 'lte.' + (opts.beforeRow-1);
  const rows = supabaseChatRows_(query);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const names = PropertiesService.getScriptProperties().getProperties();
  const targets = new Map(page.map(row => [row.id, row]));
  const messages = page.slice().reverse().map(row => ({
    id:row.id, author:names[STAFF_CHAT_MEMBER_PREFIX+row.sender] || '管理者',
    message:row.body, createdAt:row.created_at, own:!!mailbox && row.sender===mailbox,
    readCount:row.readers.length, unread:!!mailbox && row.sender!==mailbox && !row.readers.includes(mailbox),
    reply:targets.has(row.reply_to) ? {author:names[STAFF_CHAT_MEMBER_PREFIX+targets.get(row.reply_to).sender] || '管理者',
      senderMailbox:targets.get(row.reply_to).sender,
      message:String(targets.get(row.reply_to).body || targets.get(row.reply_to).file_name || 'メッセージ').slice(0,120)} : undefined,
    peerRead:roomScoped && !!opts.room && row.sender===mailbox && row.recipient===opts.room
      ? row.readers.includes(opts.room) : null,
    private:!!row.recipient, recipientName:names[STAFF_CHAT_MEMBER_PREFIX+row.recipient] || '管理者',
    attachment:row.file_name ? {name:row.file_name, mime:row.file_mime, size:row.file_size} : null
  }));
  return Object.assign({messages, nextCursor:hasMore ? page[page.length-1].seq : null}, metadata);
}

function visitorDmSessionCurrent_(browser, token) {
  const saved = CacheService.getScriptCache().get('LINK_CORE_VISITOR_DM_VERSION_' + token) || 'initial';
  const current = PropertiesService.getScriptProperties().getProperty('LINK_CORE_VISITOR_DM_VERSION_' + browser) || 'initial';
  return saved === current;
}
function getChatRealtimeSession(viewerToken, browserSecret, staffBrowserId) {
  requireLinkViewer_(viewerToken);
  // The existing Supabase staff session includes multiple capabilities. Use GAS polling
  // for a partial grant and never hand that combined bearer token to a limited account.
  if(isSessionValid_('ADMIN',viewerToken)){
    const grants=deskFeatures_(viewerToken);
    if(!['staff','publicChat','direct','broadcast'].every(k=>grants.includes(k)))return {enabled:false};
  }
  return chatCredentials_(viewerToken,staffBrowserId);
}
function chatCredentials_(viewerToken,staffBrowserId) {
  if (supabaseChatMode_() !== 'supabase') return {enabled:false};
  const {url, props} = supabaseChatConfig_();
  const key = props.getProperty('LINK_CORE_SUPABASE_PUBLISHABLE_KEY');
  const signingSecret = props.getProperty('LINK_CORE_SUPABASE_JWT_SECRET');
  if (!key || !signingSecret) throw new Error('Supabase Realtimeの設定を確認してください。');
  const topics = ['lc-chat-public'];
  const directClaims = {};
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'chat-writer:' + viewerToken);
  directClaims.link_core_writer = digest.map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
  if (isSessionValid_('ADMIN', viewerToken)) {
    topics.push('lc-chat-direct-admin', 'lc-chat-staff-all');
    const staffMailbox = staffChatMailboxId_(staffBrowserId);
    if (staffMailbox) {
      topics.push('lc-chat-staff-' + staffMailbox);
      directClaims.link_core_staff_mailbox = staffMailbox;
      const propsByName = props.getProperties();
      directClaims.link_core_staff_name = propsByName[STAFF_CHAT_MEMBER_PREFIX + staffMailbox] || '管理者';
      directClaims.link_core_staff_recipients = Object.keys(propsByName)
        .filter(key => key.startsWith(STAFF_CHAT_MEMBER_PREFIX))
        .map(key => key.slice(STAFF_CHAT_MEMBER_PREFIX.length))
        .filter(id => /^mbx-[0-9a-f]{64}$/.test(id) && id !== staffMailbox)
        .slice(0, 80);
    }
  } else {
    const browser = CacheService.getScriptCache().get('LINK_CORE_VISITOR_DM_' + viewerToken);
    if (browser && /^[A-Za-z0-9_-]{8,100}$/.test(browser) && visitorDmSessionCurrent_(browser, viewerToken) && !reviewRoom_(browser)?.active) {
      directClaims.link_core_visitor_browser = browser;
      topics.push('lc-chat-direct-vb_' + browser);
    }
  }
  const now = Math.floor(Date.now() / 1000);
  let exp = Math.min(now+120,Math.floor(cachedSessionDeadline_(topics.includes('lc-chat-direct-admin')?'ADMIN':'VISITOR',viewerToken)/1000));
  if(!topics.includes('lc-chat-direct-admin')){
    const browser=CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_'+viewerToken);
    const downtime=visitorDowntimeState_(browser);
    if(downtime.nextStart> Date.now())exp=Math.min(exp,Math.floor(downtime.nextStart/1000));
  }
  if(exp<=now)throw Error('ログインの有効期限が切れました。');
  const encode = value => Utilities.base64EncodeWebSafe(value).replace(/=+$/, '');
  const header = encode(JSON.stringify({alg:'HS256', typ:'JWT'}));
  const claims = encode(JSON.stringify(Object.assign({role:'authenticated', aud:'authenticated', sub:Utilities.getUuid(),
    iat:now, exp, link_core_topics:topics}, directClaims)));
  const body = header + '.' + claims;
  const signature = encode(Utilities.computeHmacSha256Signature(body, signingSecret));
  return {enabled:true, url, key, token:body + '.' + signature, topics, visitorDm:!!directClaims.link_core_visitor_browser || topics.includes('lc-chat-direct-admin'), recipients:directClaims.link_core_staff_recipients || [], direct:true, expiresAt:exp*1000};
}

/**
 * 利用者との個人トーク専用GASプロキシ。
 * iOS Safariなどでブラウザ→Supabaseのクロスオリジンfetchが
 * "Load failed" になる場合でも、既存の安全なGASブリッジ経由で送受信する。
 * 送信元はGASセッショントークンから検証した短命のJWTで識別する。
 * クライアントが要求した管理者権限・ブラウザIDをJWTには使用しない。
 */
function visitorGroup_(id, snapshot) {
  return visitorGroupState_(id,snapshot).ids;
}
function visitorGroupState_(id,snapshot){
  const key='LB_DM_GROUP_'+id;
  const raw=snapshot ? snapshot[key] : PropertiesService.getScriptProperties().getProperty(key);
  if(!raw)return {ids:[id],revision:''};
  const entry=JSON.parse(raw);
  const group=Array.isArray(entry)?entry:entry.ids;
  if(!Array.isArray(group)||!group.includes(id)||group.length>5||
      group.some(v=>typeof v!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(v)))throw Error('結合情報を確認してください。');
  return {ids:group,revision:entry.revision||''};
}

function mergeVisitorRooms_(groups,token){
  requireAdmin_(token,'mergeVisitorRooms',['direct','directory']);
  if(!Array.isArray(groups)||groups.length<2||groups.length>5||
    groups.some(g=>!Array.isArray(g)||!g.length||g.length>5||
      g.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(id))))throw Error('結合対象が不正です。');
  const ids=groups.flat();
  if(ids.length>5||new Set(ids).size!==ids.length)throw Error('異なるブラウザを2〜5件選んでください。');
  const found=supabaseChatRequest_('get','link_core_visitor_chat_identity?browser_id=in.('+ids.join(',')+')&select=browser_id');
  if(!ids.every(id=>found.some(row=>row.browser_id===id)))throw Error('未登録のブラウザが含まれています。');
  const lock=resourceLock_('chat');
  lock.acquire(10000);
  try{
    requireAdmin_(token,null,['direct','directory']);
    const props=PropertiesService.getScriptProperties(), snapshot=props.getProperties();
    for(const group of groups)for(const id of group){
      if(JSON.stringify(visitorGroup_(id,snapshot))!==JSON.stringify(group))
        throw Error('結合状況が変わりました。一覧を更新して選び直してください。');
    }
    const pending=[...new Set(groups.flatMap(g=>visitorRequiredReplies_(g[0])))];
    if(pending.length>50)throw Error('返信必須の合計を50件以下にしてください。');
    const changes={LB_DM_REVISION:Utilities.getUuid()};
    for(const id of ids){
      changes['LB_DM_GROUP_'+id]=JSON.stringify({ids,revision:changes.LB_DM_REVISION});
      changes['LINK_CORE_REQUIRED_REPLY_'+id]=JSON.stringify(id===ids[0]?pending:[]);
    }
    props.setProperties(changes);
    return {ok:true,browserId:ids[0]};
  }finally{lock.releaseLock();}
}

function splitVisitorRooms_(ids,token){
  requireAdmin_(token,'splitVisitorRooms',['direct','directory']);
  if(!Array.isArray(ids)||ids.length<2||ids.length>5||new Set(ids).size!==ids.length||
      ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(id)))throw Error('解除対象が不正です。');
  const lock=resourceLock_('chat');
  lock.acquire(10000);
  try{
    requireAdmin_(token,null,['direct','directory']);
    const props=PropertiesService.getScriptProperties(),snapshot=props.getProperties();
    for(const id of ids){
      if(JSON.stringify(visitorGroup_(id,snapshot))!==JSON.stringify(ids))
        throw Error('結合状況が変わりました。一覧を更新して選び直してください。');
    }
    // Pending requests belong to the original admin message, even for legacy merges.
    const pending=visitorRequiredReplies_(ids[0]);
    const targets=pending.length?supabaseChatRequest_('get',
      'link_core_chat?kind=eq.direct&recipient=in.('+ids.map(id=>'vb_'+id).join(',')+
      ')&id=in.('+pending.join(',')+')&select=id,recipient'):[];
    const changes={LB_DM_REVISION:Utilities.getUuid()};
    for(const id of ids){
      changes['LB_DM_GROUP_'+id]=JSON.stringify({ids:[id],revision:changes.LB_DM_REVISION});
      changes['LINK_CORE_REQUIRED_REPLY_'+id]=JSON.stringify(targets.filter(row=>row.recipient==='vb_'+id).map(row=>row.id));
    }
    props.setProperties(changes);
    return {ok:true};
  }finally{lock.releaseLock();}
}

function visitorDirectChatProxy(parameters, viewerToken) {
  requireLinkViewer_(viewerToken,'direct');
  if (supabaseChatMode_() !== 'supabase') {
    throw new Error('個人トークはSupabaseに接続されていません。GASとSupabaseの設定を確認してください。');
  }
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) {
    throw new Error('個人トークのリクエストが不正です。');
  }
  const operation = parameters.operation;
  if(operation==='split')return splitVisitorRooms_(parameters.members,viewerToken);
  if(operation==='merge')return mergeVisitorRooms_(parameters.groups,viewerToken);
  if (!['list', 'read', 'send', 'requireReply', 'markRead', 'delete', 'presence', 'uploadStart', 'uploadChunk', 'attachment'].includes(operation)) {
    throw new Error('個人トークの操作を確認してください。');
  }
  const isAdmin = isSessionValid_('ADMIN', viewerToken);
  if (operation === 'list' && !isAdmin) throw new Error('管理者専用の操作です。');
  const browser = parameters.browser === undefined ? '' : parameters.browser;
  if (typeof browser !== 'string' ||
      (browser !== '' && !/^[A-Za-z0-9_-]{8,100}$/.test(browser)) ||
      (isAdmin && operation !== 'list' && !browser) ||
      (!isAdmin && browser)) {
    throw new Error('トーク相手のブラウザIDを確認してください。');
  }
  const beforeCursor = parameters.before_cursor == null ? null : parameters.before_cursor;
  if (beforeCursor !== null &&
      (!Number.isSafeInteger(beforeCursor) || beforeCursor < 1)) {
    throw new Error('読み込み位置が不正です。');
  }
  let message = '';
  let messageId = null;
  if (operation === 'send') {
    if (typeof parameters.message !== 'string') throw new Error('送信するメッセージが不正です。');
    message = parameters.message.trim();
    if ((!message && !parameters.upload_id) || message.length > 1000) throw new Error('メッセージは1〜1000文字で入力してください。');
    messageId = parameters.message_id;
    if (typeof messageId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId)) {
      throw new Error('メッセージ送信IDが不正です。');
    }
  }
  // GASの認証済みセッションから利用者のブラウザIDを引く。クライアント指定のIDは信用しない。
  const ownBrowser = isAdmin ? '' : CacheService.getScriptCache().get('LINK_CORE_VISITOR_DM_' + viewerToken);
  if (!isAdmin && (!ownBrowser || !/^[A-Za-z0-9_-]{8,100}$/.test(ownBrowser))) {
    throw new Error('個人トークの登録を確認できません。利用者ページから再ログインしてください。');
  }
  if (!isAdmin && !visitorDmSessionCurrent_(ownBrowser, viewerToken)) {
    throw new Error('個人トークの識別情報が更新されました。再ログインしてください。');
  }
  const origin = isAdmin ? browser : ownBrowser;
  const routeState = isAdmin ? null : reviewRoom_(origin);
  if (routeState?.active) return reviewConversation_(origin,parameters,false,viewerToken);
  const state=origin?visitorGroupState_(origin):{ids:[''],revision:''};
  const members=state.ids,peer=members[0];
  const route=(routeState?.route||'')+(state.revision?'#'+state.revision:'');
  if(operation==='send'&&(parameters.route||'')!==route)
    throw Error('送信先が変わりました。会話を開き直してください。');
  const base = 'link_core_chat?kind=eq.direct&recipient=' + (members.length===1?'eq.vb_'+peer:'in.('+members.map(id=>'vb_'+id).join(',')+')');
  function checkGroup(){
    if(JSON.stringify(visitorGroupState_(origin))!==JSON.stringify(state))throw Error('結合状況が変わりました。会話を開き直してください。');
  }
  const author = isAdmin ? '管理者' : '利用者';
  if (operation === 'presence') {
    const cache = CacheService.getScriptCache();
    const key = 'LC_DM_PRESENCE_' + peer + '_';
    cache.put(key + author, String(Date.now()), 90);
    const other = Number(cache.get(key + (isAdmin ? '利用者' : '管理者')) || 0);
    return {online:other > Date.now() - 90000};
  }
  if (operation === 'uploadStart' || operation === 'uploadChunk') {
    return visitorDmUpload_(parameters, origin, author, viewerToken);
  }
  if (operation === 'attachment') {
    const id = parameters.message_id;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('添付IDが不正です。');
    const [item] = supabaseChatRequest_('get', base + '&id=eq.' + id + '&select=file_id,file_name,file_mime,file_size&limit=1');
    if (!item?.file_id) throw new Error('添付が見つかりません。');
    const file = DriveApp.getFileById(item.file_id);
    if (file.isTrashed() || !staffAttachmentFileIsInFolder_(file)) throw new Error('添付を取得できません。');
    const size = Number(item.file_size);
    const offset = parameters.offset;
    if (!Number.isSafeInteger(size) || size < 1 || size > STAFF_ATTACHMENT_MAX_BYTES ||
        !Number.isSafeInteger(offset) || offset < 0 || offset >= size || offset % STAFF_ATTACHMENT_CHUNK_BYTES !== 0) {
      throw new Error('添付の取得位置が不正です。');
    }
    let bytes;
    if (size <= STAFF_ATTACHMENT_INLINE_MAX_BYTES) bytes = file.getBlob().getBytes();
    else {
      const end = Math.min(size, offset + STAFF_ATTACHMENT_CHUNK_BYTES) - 1;
      const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(item.file_id) + '?alt=media',
        {headers:{Authorization:'Bearer ' + ScriptApp.getOAuthToken(), Range:'bytes=' + offset + '-' + end},muteHttpExceptions:true});
      if (response.getResponseCode() !== 206) throw new Error('添付の分割取得に失敗しました。');
      bytes = response.getContent();
      if (bytes.length !== end - offset + 1) throw new Error('添付のサイズが一致しません。');
    }
    checkGroup();
    return {base64:Utilities.base64Encode(bytes), nextOffset:offset + bytes.length,
      size, name:item.file_name, mime:item.file_mime};
  }
  if (operation === 'delete') {
    if (!isAdmin) throw new Error('送信取消は管理者のみ利用できます。');
    const id = parameters.message_id;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('投稿IDが不正です。');
    const lock = resourceLock_('chat'); lock.acquire(10000);
    try {
      checkGroup();
      const [item] = supabaseChatRequest_('get', base + '&id=eq.' + id + '&select=author,file_id&limit=1');
      if (!item) return {ok:true};
      if (item.author !== '管理者') throw new Error('管理者の投稿のみ取り消せます。');
      supabaseChatRequest_('delete', base + '&id=eq.' + id);
      PropertiesService.getScriptProperties().setProperty('LINK_CORE_REQUIRED_REPLY_' + peer,
        JSON.stringify(visitorRequiredReplies_(peer).filter(value => value !== id)));
      trashStaffChatFile_(item.file_id);
      return {ok:true};
    } finally { lock.releaseLock(); }
  }
  if (operation === 'markRead') {
    const ids = parameters.message_ids;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 ||
        ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
      throw new Error('既読にするメッセージの指定が不正です。');
    }
    const targets = supabaseChatRequest_('get', base + '&id=in.(' + Array.from(new Set(ids)).join(',') + ')&select=id,author,readers');
    const incoming = targets.filter(row => row.author === (isAdmin ? '利用者' : '管理者'));
    const reader = isAdmin ? 'dm_admin' : 'dm_visitor';
    const groups = new Map();
    incoming.forEach(row => {
      const readers = Array.isArray(row.readers) ? row.readers : [];
      if (readers.includes(reader)) return;
      const values = Array.from(new Set([...readers,reader])).sort();
      const key = JSON.stringify(values);
      if (!groups.has(key)) groups.set(key, {readers:values,ids:[]});
      groups.get(key).ids.push(row.id);
    });
    groups.forEach(group => {
      // Merge existing receipts; retries and simultaneous readers keep their markers.
      supabaseChatRequest_('patch', base + '&id=in.(' + group.ids.join(',') + ')', {readers:group.readers});
    });
    return {ok:true,ids:incoming.map(row => row.id)};
  }
  if (operation === 'requireReply') {
    if (!isAdmin) throw new Error('管理者専用の操作です。');
    if (typeof parameters.required !== 'boolean' || typeof parameters.message_id !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(parameters.message_id)) throw new Error('返信必須の指定が不正です。');
    const lock = resourceLock_('chat');
    lock.acquire(10000);
    try {
      checkGroup();
      const target = supabaseChatRequest_('get', base + '&id=eq.' + encodeURIComponent(parameters.message_id) + '&select=id,author&limit=1');
      if (!target.length || target[0].author !== '管理者') throw new Error('管理者のメッセージを選んでください。');
      const pending = visitorRequiredReplies_(peer).filter(id => id !== parameters.message_id);
      if (parameters.required) pending.push(parameters.message_id);
      if (pending.length > 50) throw new Error('返信必須は同時に50件まで設定できます。');
      PropertiesService.getScriptProperties().setProperty('LINK_CORE_REQUIRED_REPLY_' + peer, JSON.stringify(pending));
      return {ok:true};
    } finally { lock.releaseLock(); }
  }
  if (operation === 'list') {
    const snapshot=PropertiesService.getScriptProperties().getProperties();
    const cacheKey = 'LC_DM_ADMIN_ROOMS_V2_'+(snapshot.LB_DM_REVISION||'0');
    const cached = readChunkedJsonCache_(cacheKey);
    const canMerge=deskFeatures_(viewerToken).includes('directory');
    if (cached) return {...cached,canMerge};
    const rows = supabaseChatRequest_('get', 'link_core_chat?kind=eq.direct&recipient=like.vb_*&select=id,author,recipient,body,created_at,seq&order=seq.desc&limit=500');
    for(const row of rows){
      row.members=visitorGroup_(String(row.recipient).slice(3),snapshot);
      row.recipient='vb_'+row.members[0];
    }
    const seen = new Set();
    const names = getClickBrowserNames_();
    const result = {
      rooms:rows.filter(row => {if (seen.has(row.recipient)) return false; seen.add(row.recipient); return true;})
        .map(row => ({members:row.members,browserId:String(row.recipient).slice(3),browserName:names.get(String(row.recipient).slice(3)) || '',lastMessage:String(row.body).slice(0,90),createdAt:row.created_at})),
      incoming:rows.filter(row => row.author !== '管理者').map(row => ({
        id:row.id, browserId:String(row.recipient).slice(3), createdAt:row.created_at
      }))
    };
    // Preserve access to old groups outside the recent-message window.
    for(const key of Object.keys(snapshot)){
      if(!key.startsWith('LB_DM_GROUP_'))continue;
      const id=key.slice('LB_DM_GROUP_'.length),members=visitorGroup_(id,snapshot);
      if(id!==members[0]||seen.has('vb_'+id))continue;
      result.rooms.push({members,browserId:id,browserName:names.get(id)||'',lastMessage:'過去のトーク',createdAt:''});
    }
    writeChunkedJsonCache_(cacheKey, result, 10);
    return {...result,canMerge};
  }
  if (operation === 'read') {
    const pending = visitorRequiredReplies_(peer);
    const summary=parameters.summary===true;
    const fields=summary?'id,author,seq':'id,author,body,created_at,seq,readers,reply_to,file_name,file_mime,file_size';
    const query = base + (beforeCursor ? '&seq=lt.' + beforeCursor : '') + '&select='+fields+'&order=seq.desc&limit=101';
    const rows = supabaseChatRequest_('get', query);
    const more = rows.length > 100;
    const page = rows.slice(0,100);
    // Required messages must remain reachable even when older than the latest page.
    const requiredRows = pending.length ? supabaseChatRequest_('get', base + '&id=in.(' + pending.join(',') + ')&select='+fields+'&order=seq.asc') : [];
    const present = new Set(page.map(row => row.id));
    const messages = page.slice().reverse();
    requiredRows.forEach(row => { if (!present.has(row.id)) messages.unshift(row); });
    messages.sort((a,b) => a.seq - b.seq);
    if(summary)return {replyRequired:pending.length>0,requiredReplyIds:pending,messages:messages.map(row=>({id:row.id,own:row.author===author}))};
    const visibleIds = parameters.receipt_ids || [];
    if (!Array.isArray(visibleIds) || visibleIds.length > 100 ||
        visibleIds.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
      throw new Error('既読確認の対象が不正です。');
    }
    const displayed = new Set(messages.map(row => row.id));
    const extraIds = Array.from(new Set(visibleIds)).filter(id => !displayed.has(id));
    const receipts = extraIds.length ? supabaseChatRequest_('get', base + '&id=in.(' + extraIds.join(',') + ')&select=id,readers') : [];

    if(members.length>1)checkGroup();
    return {route,receipts:receipts.map(row => ({id:row.id,
      readByPeer:Array.isArray(row.readers) && row.readers.includes(isAdmin ? 'dm_visitor' : 'dm_admin'),
      readByMe:Array.isArray(row.readers) && row.readers.includes(isAdmin ? 'dm_admin' : 'dm_visitor')})),
      replyRequired:pending.length > 0,requiredReplyIds:pending,browserName:isAdmin ? getClickBrowserNames_().get(peer) || '' : undefined,
      messages:messages.map(row=>({id:row.id,author:row.author,message:row.body,createdAt:row.created_at,
      replyRequired:pending.includes(row.id), replyTo:row.reply_to,
      attachment:row.file_name ? {name:row.file_name,mime:row.file_mime,size:row.file_size} : null,
      readByPeer:Array.isArray(row.readers) && row.readers.includes(isAdmin ? 'dm_visitor' : 'dm_admin'),
      readByMe:Array.isArray(row.readers) && row.readers.includes(isAdmin ? 'dm_admin' : 'dm_visitor'),
      own:row.author === (isAdmin ? '管理者' : '利用者')})),nextCursor:more ? page[page.length-1].seq : null};
  }
  // 管理者から未登録の利用者には送らない。本人の登録はログイン時に行う。
  const identities = supabaseChatRequest_('get', 'link_core_visitor_chat_identity?browser_id=eq.' + encodeURIComponent(peer) + '&select=browser_id&limit=1');
  if (!identities.length) throw new Error('この利用者はまだ個人トークに接続していません。利用者ページから再ログインしてください。');
  const cache = CacheService.getScriptCache();
  const rateKey = 'LINK_CORE_DM_RATE_' + viewerToken;
  if (cache.get(rateKey)) throw new Error('少し待ってから再送してください。');
  cache.put(rateKey, '1', 2);
  const replyTo = parameters.reply_to;
  if (replyTo != null && (typeof replyTo !== 'string' || !/^[0-9a-f-]{36}$/i.test(replyTo))) throw new Error('返信先が不正です。');
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    checkGroup();
    const pending = visitorRequiredReplies_(peer);
    if (!isAdmin) {
      const now = reviewRoom_(origin);
      if (now?.active || now?.route !== routeState?.route || !visitorDmSessionCurrent_(origin,viewerToken))
        throw Error('送信先が変わりました。会話を開き直してください。');
    }
    if (replyTo) {
      const targets = supabaseChatRequest_('get', base + '&id=eq.' + replyTo + '&select=id&limit=1');
      if (!targets.length) throw new Error('返信先が見つかりません。');
    }
    const [existing] = supabaseChatRequest_('get', 'link_core_chat?id=eq.' + messageId + '&select=recipient,author,reply_to,body&limit=1');
    if (existing && (existing.recipient !== 'vb_' + origin || existing.author !== author || existing.body !== message ||
        (existing.reply_to || null) !== (replyTo || null))) throw new Error('送信IDが重複しています。');
    let attachment = {};
    if (parameters.upload_id) {
      const state = visitorDmUploadState_(parameters.upload_id, origin, author, viewerToken);
      if (!state.fileId || state.offset !== state.size) throw new Error('添付の転送が完了していません。');
      const file = DriveApp.getFileById(state.fileId);
      if (file.isTrashed() || !staffAttachmentFileIsInFolder_(file) || file.getSize() !== state.size) throw new Error('添付の保存を確認できません。');
      if (state.messageId && state.messageId !== messageId) throw new Error('添付は送信済みです。');
      state.messageId = messageId;
      visitorDmSaveUpload_(state);
      attachment = {file_id:state.fileId,file_name:state.filename,file_mime:state.mime,file_size:state.size};
    }
    if (!existing) supabaseChatRequest_('post', 'link_core_chat', Object.assign({kind:'direct',id:messageId,
      created_at:new Date().toISOString(),author,recipient:'vb_' + origin,body:message,reply_to:replyTo || null},attachment));
    if (!isAdmin && replyTo) {
      PropertiesService.getScriptProperties().setProperty('LINK_CORE_REQUIRED_REPLY_' + peer, JSON.stringify(pending.filter(id => id !== replyTo)));
    }
    return {ok:true};
  } finally { lock.releaseLock(); }
}

/** Run from the Apps Script editor. Rerun until all three reports say done. */
function migrateChatHistoryToSupabase_() {
  const {props} = supabaseChatConfig_();
  if (supabaseChatMode_() !== 'migrating') throw new Error('LINK_CORE_CHAT_BACKEND を migrating にしてください。');
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    const report = {};
    for (const [kind, sheet] of [['public', ensureChatSheet_()], ['direct', privateChatSheet_(false)], ['staff', staffChatSheet_(false)]]) {
      const key = 'LINK_CORE_CHAT_MIGRATION_NEXT_' + kind.toUpperCase();
      const first = Math.max(2, Number(props.getProperty(key)) || 2);
      const last = sheet ? sheet.getLastRow() : 0;
      if (first > last) { report[kind] = {done:true, remaining:0}; continue; }
      const count = Math.min(kind === 'public' ? 20 : 100, last-first+1);
      const width = sheet.getLastColumn();
      const rows = sheet.getRange(first, 1, count, width).getValues();
      const headers = kind === 'public' ? sheet.getRange(1, 1, 1, width).getDisplayValues()[0] : [];
      const batch = rows.flatMap((row, offset) => {
        const get = key => row[headers.indexOf(key)];
        const id = kind === 'public' ? get('ID') : row[0];
        if (!id) return [];
        const created = Date.parse(toIso_(kind === 'public' ? get('送信日時') : row[kind === 'staff' ? 2 : 3]));
        if (!Number.isFinite(created)) throw new Error(kind + ' の ' + (first + offset) + ' 行目の日時を確認してください。');
        const entry = {kind, id:String(id), created_at:new Date(created).toISOString()};
        if (kind === 'public') Object.assign(entry, {author:String(get('投稿者') || '利用者'),
          body:String(get('メッセージ') || ''),
          image:CHAT_IMAGE_HEADERS.map((header,i)=>String(get(header)||'').slice(i ? 4 : 0)).join('')});
        else if (kind === 'direct') Object.assign(entry, {recipient:String(row[1] || ''), body:String(row[2] || '')});
        else Object.assign(entry, {
          body:String(row[1] || ''), sender:staffChatMailboxId_(row[3]), recipient:String(row[10] || ''),
          readers:Array.from(new Set(String(row[4] || '').split(',').map(staffChatMailboxId_).filter(Boolean))),
          file_id:String(row[5] || ''), file_name:String(row[6] || ''), file_mime:String(row[7] || ''),
          file_size:Number(row[8]) || 0, request_id:row[9] ? String(row[9]) : null
        });
        return [entry];
      });
      if (batch.length) supabaseChatRequest_('post', 'rpc/link_core_chat_import', {batch});
      props.setProperty(key, String(first + count));
      report[kind] = {done:first+count>last, remaining:last-first-count+1};
    }
    console.log(JSON.stringify(report));
    return report;
  } finally { lock.releaseLock(); }
}

function activateSupabaseChat_() {
  const {props} = supabaseChatConfig_();
  if (supabaseChatMode_() !== 'migrating') throw new Error('まず移行モードで履歴を取り込んでください。');
  if (!props.getProperty('LINK_CORE_SUPABASE_PUBLISHABLE_KEY') || !props.getProperty('LINK_CORE_SUPABASE_JWT_SECRET')) {
    throw new Error('Realtimeの設定が足りません。');
  }
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    for (const [kind, sheet] of [['public', ensureChatSheet_()], ['direct', privateChatSheet_(false)], ['staff', staffChatSheet_(false)]]) {
      const next = Number(props.getProperty('LINK_CORE_CHAT_MIGRATION_NEXT_' + kind.toUpperCase())) || 2;
      if (sheet && next <= sheet.getLastRow()) throw new Error(kind + ' の移行が完了していません。');
    }
    supabaseChatRows_({select:'id', limit:1});
    props.setProperty('LINK_CORE_CHAT_BACKEND', 'supabase');
  } finally { lock.releaseLock(); }
}

/** Pending required replies are durable and bound to the authenticated browser. */
function visitorRequiredReplies_(browser) {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(browser || ''))) return [];
  const raw = PropertiesService.getScriptProperties().getProperty('LINK_CORE_REQUIRED_REPLY_' + browser);
  return raw ? JSON.parse(raw) : [];
}
function visitorReplyGate_(token) {
  const browser = CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + token);
  return !!browser && visitorRequiredReplies_(visitorGroup_(browser)[0]).length > 0;
}

/** Visitor presence: 30-second heartbeat, 90-second expiry, one count per browser. */
function pulseVisitorOnline(active, visitorToken, withChat) {
  if (typeof active !== 'boolean' || !isSessionValid_('VISITOR', visitorToken)) {
    throw new Error('利用者ログインが必要です。');
  }
  const browser = CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + visitorToken);
  if (!active) return visitorOnlineSnapshot_(visitorToken, browser, false, false);
  const snapshot = visitorOnlineSnapshot_(visitorToken, browser, true, true, true);
  const result = {count:snapshot.count};
  if (withChat === true) {
    try {
      result.online = visitorDirectChatProxy({operation:'presence',browser:''}, visitorToken).online;
    } catch (_) { result.online = null; }
  }
  // Only public nicknames leave the server. Never forward directory rows.
  try {
    const cache = CacheService.getScriptCache();
    const key = id => 'LC_PUBLIC_NICK_' + id;
    const names = cache.getAll(snapshot.logs.map(row => key(row.browserId)));
    if (snapshot.logs.some(row => names[key(row.browserId)] == null)) {
      const sheet = visitorAccessSpreadsheet_().getSheetByName('VisitorChatProfiles');
      const rows = sheet && sheet.getLastRow() > 1 ? sheet.getRange(2,1,sheet.getLastRow()-1,7).getDisplayValues() : [];
      const profiles = new Map(rows.map(row => [row[0],row[6]]));
      const missing = {};
      for (const row of snapshot.logs) {
        const k = key(row.browserId);
        if (names[k] == null) missing[k] = profiles.get(row.browserId) || '利用者';
      }
      cache.putAll(missing, 60);
      Object.assign(names, missing);
    }
    result.people = snapshot.logs.map(row => ({name:names[key(row.browserId)], self:row.browserId === browser}));
  } catch (_) { /* Keep the count available during a profile read failure. */ }
  return result;
}
function getOnlineVisitors(adminToken) {
  requireAdmin_(adminToken,null,'directory');
  return visitorOnlineSnapshot_('', '', false, true);
}
function visitorOnlineSnapshot_(token, browser, active, includeNames, omitProfiles) {
  const generation = visitorSessionGeneration_();
  const key = 'LINK_CORE_VISITOR_ONLINE_V1_' + generation;
  const properties = PropertiesService.getScriptProperties().getProperties();
  const lock = LockService.getScriptLock();
  // Presence is advisory: never queue a heartbeat behind a sheet/file write.
  // On contention, validate the cached snapshot without overwriting a newer one.
  const acquired = lock.tryLock(100);
  let visitors;
  try {
    const now = Date.now();
    const sessions = readChunkedJsonCache_(key) || {};
    if (token) {
      if (active) sessions[token] = {browserId:browser, lastSeen:now};
      else delete sessions[token];
    }
    const tokens = Object.keys(sessions);
    const cacheKeys = tokens.map(id => 'LINK_CORE_VISITOR_' + id);
    const validSessions = cacheKeys.length ? CacheService.getScriptCache().getAll(cacheKeys) : {};
    const byBrowser = new Map();
    tokens.forEach(id => {
      const item = sessions[id];
      const session = String(validSessions['LINK_CORE_VISITOR_' + id] || '').split(':');
      if (!item || !/^[A-Za-z0-9_-]{8,100}$/.test(String(item.browserId || '')) ||
          !(item.lastSeen > now - 90000) || !(Number(session[1]) > now) ||
          session[0] !== generation || properties['LINK_CORE_BAN_' + item.browserId] === '1') {
        delete sessions[id]; return;
      }
      byBrowser.set(item.browserId, Math.max(byBrowser.get(item.browserId) || 0, item.lastSeen));
    });
    if (acquired) writeChunkedJsonCache_(key, sessions, 120);
    visitors = Array.from(byBrowser, ([browserId,lastSeen]) => ({browserId:browserId,lastSeen:new Date(lastSeen).toISOString()}))
      .sort((a,b) => b.lastSeen.localeCompare(a.lastSeen));
  } finally { if (acquired) lock.releaseLock(); }
  if (!includeNames) return {count:visitors.length};
  if (omitProfiles) return {count:visitors.length, logs:visitors};
  const spreadsheet = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  const names = getClickBrowserNames_(spreadsheet);
  const profiles = visitorChatProfilesByBrowser_(spreadsheet);
  return {count:visitors.length,logs:visitors.map(item => ({
    browserId:item.browserId,browserName:names.get(item.browserId) || '',lastSeen:item.lastSeen,
    school:profiles.get(item.browserId)?.school || '',filter:profiles.get(item.browserId)?.filter || ''
  }))};
}

/** Admin-only callers join saved chat profiles by browser ID in one sheet read. */
function visitorChatProfilesByBrowser_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName('VisitorChatProfiles');
  const last = sheet ? sheet.getLastRow() : 0;
  const profiles = new Map();
  if (last < 2) return profiles;
  sheet.getRange(2, 1, last - 1, 8).getDisplayValues().forEach(row => {
    const id = String(row[0] || '');
    if (/^[A-Za-z0-9_-]{8,100}$/.test(id)) profiles.set(id, {school:String(row[1] || ''), filter:String(row[2] || ''), updatedAt:String(row[3] || ''), schoolCorrectionRequired:!!row[4], filterCorrectionRequired:!!row[5], nickname:String(row[6]||''), deviceInfo:parseVisitorDeviceInfo_(row[7])});
  });
  return profiles;
}

/** Check the profile once per authenticated session, keeping link payloads gated. */
function visitorProfileRequired_(token) {
  const cache = CacheService.getScriptCache();
  const key = 'LINK_CORE_PROFILE_READY_' + token;
  const ready = cache.get(key);
  if (ready === '1') return false;
  if (ready === '0') return true;
  const browser = cache.get('LINK_CORE_VISITOR_BROWSER_' + token);
  if (!browser) return true;
  const profile = getVisitorChatProfile(browser, token);
  const complete = !!(String(profile.school || '').trim() && String(profile.filter || '').trim());
  cache.put(key, complete ? '1' : '0', SESSION_TTL_SECONDS);
  return !complete;
}

/** Canonical browser labels for administrator conversation titles. */
function getClickBrowserNames(adminToken) {
  requireAdmin_(adminToken,null,'clicks|direct|directory|publicChat|logins|ban|warning|downtime|reports|security');
  return {names:Array.from(getClickBrowserNames_(), ([browserId,name]) => ({
    browserId:String(browserId).trim(),name:String(name).trim()
  }))};
}

/** Use the authenticated session's canonical browser binding for profile access. */
function visitorProfileBrowser_(browserId, token) {
  if (!isSessionValid_('VISITOR', token)) throw new Error('利用者ログインが必要です。');
  const bound = CacheService.getScriptCache().get('LINK_CORE_VISITOR_BROWSER_' + token);
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(String(bound || ''))) throw new Error('ログイン情報を確認できません。再ログインしてください。');
  if (browserId && browserId !== bound) {
    securityEvent_('identity_mismatch', 'VISITOR', undefined, bound);
    throw new Error('ブラウザIDがログイン情報と一致しません。再ログインしてください。');
  }
  return bound;
}

function visitorDmApplyUploadResponse_(state, response) {
  const status = response.getResponseCode();
  if (status === 308) {
    const received = staffDriveUploadHeader_(response, 'Range');
    const matched = received.match(/^bytes=0-(\d+)$/i);
    state.offset = matched ? Number(matched[1]) + 1 : 0;
    if (!Number.isSafeInteger(state.offset) || state.offset > state.size) {
      throw new Error('アップロード進捗が不正です。');
    }
  } else if (status === 200 || status === 201) {
    let item;
    try { item = JSON.parse(response.getContentText()); } catch (_) {}
    if (!item || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.id)) {
      throw new Error('Driveへのアップロード完了を確認できませんでした。');
    }
    state.fileId = item.id;
    state.offset = state.size;
  } else {
    throw new Error('Driveへのアップロードに失敗しました（HTTP ' + status + '）。');
  }
  visitorDmSaveUpload_(state);
  return {ok:true, offset:state.offset, complete:!!state.fileId};
}
function visitorDmUploadStatus_(state) {
  const response = UrlFetchApp.fetch(state.sessionUrl, {
    method:'put', followRedirects:false, headers:{
      Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
      'Content-Range':'bytes */' + state.size
    },
    contentType:state.mime, payload:'', muteHttpExceptions:true
  });
  return visitorDmApplyUploadResponse_(state, response);
}
function visitorDmUploadKey_(id) {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('添付の送信IDが不正です。');
  return 'LC_DM_UPLOAD_' + id;
}
function visitorDmSaveUpload_(state) {
  CacheService.getScriptCache().put(visitorDmUploadKey_(state.requestId), JSON.stringify(state), STAFF_ATTACHMENT_UPLOAD_TTL);
}
function visitorDmUploadState_(id, peer, author, token) {
  const raw = CacheService.getScriptCache().get(visitorDmUploadKey_(id));
  if (!raw) throw new Error('添付の有効期限が切れました。ファイルを選び直してください。');
  const state = JSON.parse(raw);
  if (state.peer !== peer || state.author !== author || state.token !== token) throw new Error('添付のアクセス権限がありません。');
  return state;
}
function visitorDmUpload_(parameters, peer, author, token) {
  const id = parameters.upload_id;
  const key = visitorDmUploadKey_(id);
  const lock = resourceLock_('chat'); lock.acquire(20000);
  try {
    if (author==='利用者' && reviewRoom_(peer)?.active) throw Error('この会話では添付できません。');
    if (parameters.operation === 'uploadStart') {
      const meta = validateStaffAttachmentMeta_(parameters.file);
      const raw = CacheService.getScriptCache().get(key);
      if (raw) {
        const state = visitorDmUploadState_(id, peer, author, token);
        if (state.filename !== meta.filename || state.size !== meta.size || state.mime !== meta.mime) throw new Error('添付IDが重複しています。');
        return {offset:state.offset,chunkSize:STAFF_ATTACHMENT_CHUNK_BYTES};
      }
      const response = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size', {
        method:'post',contentType:'application/json',followRedirects:false,
        headers:{Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
          'X-Upload-Content-Type':meta.mime,'X-Upload-Content-Length':String(meta.size)},
        payload:JSON.stringify({name:meta.filename,mimeType:meta.mime,parents:[staffAttachmentFolder_().getId()]}),
        muteHttpExceptions:true
      });
      if (response.getResponseCode() !== 200) throw new Error('添付の転送準備に失敗しました。');
      const sessionUrl = staffDriveUploadHeader_(response, 'Location');
      if (!/^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files(?:\?|\/)/.test(sessionUrl)) throw new Error('添付の転送先を確認できません。');
      visitorDmSaveUpload_({requestId:id,peer,author,token,filename:meta.filename,mime:meta.mime,size:meta.size,
        offset:0,fileId:'',sessionUrl});
      return {offset:0,chunkSize:STAFF_ATTACHMENT_CHUNK_BYTES};
    }
    const state = visitorDmUploadState_(id, peer, author, token);
    if (state.fileId) return {offset:state.size,complete:true};
    const offset = parameters.offset;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > state.size) throw new Error('転送位置が不正です。');
    if (offset !== state.offset) return {offset:state.offset};
    const encoded = parameters.base64;
    if (typeof encoded !== 'string' || encoded.length > Math.ceil(STAFF_ATTACHMENT_CHUNK_BYTES / 3) * 4 + 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('添付データが不正です。');
    const bytes = Utilities.base64Decode(encoded);
    if (!bytes.length || bytes.length > STAFF_ATTACHMENT_CHUNK_BYTES || offset + bytes.length > state.size ||
        (offset + bytes.length < state.size && bytes.length % (256 * 1024) !== 0)) throw new Error('添付のサイズが不正です。');
    if (offset === 0) validateAttachmentSignature_(bytes, state.filename.split('.').pop().toLowerCase());
    try {
      const response = UrlFetchApp.fetch(state.sessionUrl,{method:'put',contentType:state.mime,payload:bytes,followRedirects:false,
        headers:{Authorization:'Bearer ' + ScriptApp.getOAuthToken(),
          'Content-Range':'bytes ' + offset + '-' + (offset + bytes.length - 1) + '/' + state.size},muteHttpExceptions:true});
      if (![200,201,308].includes(response.getResponseCode())) return visitorDmUploadStatus_(state);
      return visitorDmApplyUploadResponse_(state,response);
    } catch (_) { return visitorDmUploadStatus_(state); }
  } finally { lock.releaseLock(); }
}

/* Filter access reports, owned by the authenticated visitor browser. */
function filterAccessSpreadsheet_() {
  return visitorAccessSpreadsheet_();
}
function filterAccessSheet_(spreadsheet, name, headers, create) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet && create) sheet = spreadsheet.insertSheet(name);
  if (sheet && create && !sheet.getLastRow()) sheet.appendRow(headers);
  return sheet;
}
function filterAccessRows_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName('FilterAccessReports');
  return sheet && sheet.getLastRow() > 1 ? sheet.getRange(2,1,sheet.getLastRow()-1,9).getValues() : [];
}
function filterAccessAliases_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName('FilterAccessAliases');
  return new Map(sheet && sheet.getLastRow() > 1 ? sheet.getRange(2,1,sheet.getLastRow()-1,2).getDisplayValues() : []);
}
function filterAccessVisitor_(linkId, token) {
  if (!isSessionValid_('VISITOR', token)) throw new Error('利用者ログインが必要です。');
  const browser = visitorProfileBrowser_('', token);
  const profile = getVisitorChatProfile(browser, token);
  if (!profile.school || !profile.filter) throw new Error('学校名とフィルターを設定してください。');
  const link = getLinksForToken_(token).links.find(item => item.id === linkId && item.visibleToVisitors === true);
  if (!link) throw new Error('公開リンクが見つかりません。');
  return {browser,profile,link};
}
function visitorBlockedLinkIds_(browser, filter, visibleLinks) {
  const visible=new Set(visibleLinks.map(link=>String(link.id))),latest=new Map();
  if(!visible.size)return [];
  const sheet=filterAccessSpreadsheet_().getSheetByName('FilterAccessReports'),last=sheet?sheet.getLastRow():0;
  if(last<2)return [];
  const matches=sheet.getRange(2,1,last-1,1).createTextFinder(browser).matchEntireCell(true).matchCase(true).findAll();
  if(!matches.length)return [];
  const indices=matches.map(cell=>cell.getRow()),start=indices.reduce((a,b)=>Math.min(a,b)),end=indices.reduce((a,b)=>Math.max(a,b));
  const rows=sheet.getRange(start,1,end-start+1,6).getValues();
  indices.map(index=>rows[index-start]).forEach(row=>{
    if(String(row[0])!==String(browser)||String(row[2])!==String(filter)||!visible.has(String(row[1])))return;
    const id=String(row[1]),stamp=String(toIso_(row[5])),old=latest.get(id);
    if(!old||stamp>=old.stamp)latest.set(id,{stamp:stamp,result:row[4]});
  });
  return Array.from(latest).filter(entry=>entry[1].result==='blocked').map(entry=>entry[0]);
}
function getMyFilterAccessReport(linkId, token) {
  const {browser,profile} = filterAccessVisitor_(linkId, token);
  const rows = filterAccessRows_(filterAccessSpreadsheet_());
  const matches = rows.filter(row => row[0] === browser && row[1] === linkId && row[2] === profile.filter);
  const latest = matches.sort((a,b) => String(toIso_(b[5])).localeCompare(String(toIso_(a[5]))))[0];
  return {filter:profile.filter,school:profile.school,result:latest ? latest[4] : ''};
}
function saveFilterAccessReport(linkId, result, token) {
  if (!['allowed','blocked',''].includes(result)) throw new Error('報告の種類が不正です。');
  const {browser,profile,link} = filterAccessVisitor_(linkId, token);
  const lock = resourceLock_('filters'); lock.acquire(10000);
  try {
    const spreadsheet = filterAccessSpreadsheet_();
    const sheet = filterAccessSheet_(spreadsheet,'FilterAccessReports',
      ['ブラウザID','リンクID','フィルター','学校名','結果','更新日時','リンク名','URL','報告ID'],!!result);
    const rows = filterAccessRows_(spreadsheet);
    const matches = rows.flatMap((row,index) => row[0] === browser && row[1] === linkId && row[2] === profile.filter ? [index+2] : []);
    if (result) {
      const row = matches.length ? matches[0] : sheet.getLastRow()+1;
      sheet.getRange(row,1,1,9).setValues([[browser,linkId,safeCell_(profile.filter),safeCell_(profile.school),result,new Date(),
        safeCell_(link.title),safeCell_(link.url),Utilities.getUuid()]]);
      matches.slice(1).reverse().forEach(index => sheet.deleteRow(index));
    } else if (sheet) matches.reverse().forEach(index => sheet.deleteRow(index));
    SpreadsheetApp.flush();
    removeChunkedJsonCache_('LC_FILTER_ACCESS_ADMIN_V1');
    return {ok:true,filter:profile.filter,result};
  } finally { lock.releaseLock(); }
}
function getFilterAccessSummary(adminToken) {
  requireAdmin_(adminToken,null,'filters');
  const cached = readChunkedJsonCache_('LC_FILTER_ACCESS_ADMIN_V1');
  if (cached) return cached;
  const spreadsheet = filterAccessSpreadsheet_();
  const aliases = filterAccessAliases_(spreadsheet);
  const reports = filterAccessRows_(spreadsheet).filter(row => ['allowed','blocked'].includes(row[4]))
    .map(row => ({browser:String(row[0]),linkId:String(row[1]),filter:aliases.get(String(row[2])) || String(row[2]),
      rawFilter:String(row[2]),school:String(row[3]),result:row[4],updatedAt:toIso_(row[5]),title:String(row[6]),url:String(row[7])}));
  const registered = Array.from(visitorChatProfilesByBrowser_(spreadsheet).values(), profile => aliases.get(profile.filter) || profile.filter).filter(Boolean);
  const filters = Array.from(new Set([...registered,...reports.map(row => row.filter)])).sort((a,b)=>a.localeCompare(b,'ja'));
  const links = readLinksForDisplay_().links.map(link => ({id:link.id,title:link.title,url:link.url}));
  const result = {reports,filters,links};
  writeChunkedJsonCache_('LC_FILTER_ACCESS_ADMIN_V1',result,20);
  return result;
}

/**
 * FILTER ACCESS ANALYTICS — clicks and login events (not self-reported success).
 * Links each logged browser to its CURRENT registered filter and school.
 * Private browser IDs never leave GAS; only aggregated numbers reach admin.
 * Source histories can be deleted/truncated independently from these reports.
 */
function getFilterAccessActivitySummary(adminToken) {
  requireAdmin_(adminToken,null,'filters');
  const key = 'LC_FILTER_ACTIVITY_DASHBOARD_V3';
  const cached = readChunkedJsonCache_(key);
  if (cached) return cached;
  const ss = filterAccessSpreadsheet_();
  const aliases = filterAccessAliases_(ss);
  const profiles = visitorChatProfilesByBrowser_(ss);
  const unknown = '未設定・不明';
  const now = new Date();
  const today = Utilities.formatDate(now,'Asia/Tokyo','yyyy-MM-dd');
  const midnight = Date.parse(today + 'T00:00:00+09:00');
  const jstDate = stamp => new Date(stamp + 9 * 3600000).toISOString().slice(0,10);
  const day7 = jstDate(midnight - 6 * 86400000);
  const day30 = jstDate(midnight - 29 * 86400000);
  const period = () => ({clicks:0,logins:0,ids:new Set(),unknownIds:new Set(),groups:new Map()});
  const periods = {'7':period(),'30':period(),'all':period()};
  const trends = new Map(), missing=[], truncated=[];
  const sources = [{sheet:'ClickLogs',firstColumn:5,type:'clicks'},
                   {sheet:'VisitorLoginLogs',firstColumn:1,type:'logins'}];
  function countVisit(sourceName, type, dateCell, browserCell) {
    const browser = String(browserCell || '').trim();
    let stamp;
    if (dateCell instanceof Date) stamp = dateCell.getTime();
    else stamp = new Date(dateCell).getTime();
    if (!Number.isFinite(stamp) || stamp > now.getTime()+86400000) return;
    const day = jstDate(stamp);
    const profile = browser ? profiles.get(browser) : null;
    const rawFilter = String(profile?.filter || '').trim();
    const filter = (aliases.get(rawFilter) || rawFilter).trim() || unknown;
    const school = String(profile?.school || '').trim() || unknown;
    const groupKey = JSON.stringify([filter,school]);
    for (const key of ['7','30','all']) {
      if (key==='7' && day<day7 || key==='30' && day<day30) continue;
      const total = periods[key];
      total[type]++;
      if (browser) {
        total.ids.add(browser);
        if (filter===unknown) total.unknownIds.add(browser);
      }
      if (!total.groups.has(groupKey)) {
        total.groups.set(groupKey,{filter,school,clicks:0,logins:0,ids:new Set()});
      }
      const group = total.groups.get(groupKey);
      group[type]++;
      if (browser) group.ids.add(browser);
    }
    if (day>=day30 && day<=today) {
      const trendKey = JSON.stringify([day,filter,school]);
      if (!trends.has(trendKey)) trends.set(trendKey,{date:day,filter,school,clicks:0,logins:0,ids:new Set()});
      trends.get(trendKey)[type]++;
      if (browser) trends.get(trendKey).ids.add(browser);
    }
  }
  sources.forEach(source=>{
    const sheet = ss.getSheetByName(source.sheet);
    if (!sheet) {missing.push(source.sheet);return;}
    const last = sheet.getLastRow();
    if (last<2) return;
    const first = Math.max(2,last-49999);
    if (first>2) truncated.push(source.sheet);
    if (sheet.getMaxColumns()<source.firstColumn+1) {missing.push(source.sheet+'（列不足）');return;}
    // Only read the timestamp and browser ID columns, not URLs or message text.
    sheet.getRange(first,source.firstColumn,last-first+1,2).getValues()
      .forEach(row=>countVisit(source.sheet,source.type,row[0],row[1]));
  });
  function exportPeriod(p) {
    return {clicks:p.clicks,logins:p.logins,browsers:p.ids.size,
      unknownBrowsers:p.unknownIds.size,
      groups:Array.from(p.groups.values(),g=>({
        filter:g.filter,school:g.school,clicks:g.clicks,logins:g.logins,browsers:g.ids.size
      })).sort((a,b)=>b.clicks-a.clicks || b.browsers-a.browsers || a.filter.localeCompare(b.filter,'ja'))};
  }
  const result = {periods:{
      '7':exportPeriod(periods['7']),
      '30':exportPeriod(periods['30']),
      'all':exportPeriod(periods.all)
    },
    daily:Array.from(trends.values(),g=>({date:g.date,filter:g.filter,school:g.school,clicks:g.clicks,logins:g.logins,browsers:g.ids.size})).sort((a,b)=>a.date.localeCompare(b.date)),
    missing,truncated,generatedAt:now.toISOString(),
    classification:'記録にあるブラウザIDを現在の登録フィルター・学校と照合しています。過去の設定変更は遡って復元できません。',
    definitions:'リンククリックとログインは保存済みの操作履歴です。利用者からの「開けた・制限された」報告数とは異なります。'};
  writeChunkedJsonCache_(key,result,60);
  return result;
}

function mergeFilterAccessNames(source, target, adminToken) {
  requireAdmin_(adminToken, 'mergeFilterAccessNames','filters');
  source = cleanText_(source,80); target = cleanText_(target,80);
  if (!source || !target || /[\u0000-\u001f]/.test(source+target)) throw new Error('フィルター名を入力してください。');
  const lock = resourceLock_('filters'); lock.acquire(10000);
  try {
    const spreadsheet = filterAccessSpreadsheet_();
    const aliases = filterAccessAliases_(spreadsheet);
    const from = aliases.get(source) || source, to = aliases.get(target) || target;
    if (from === to) return {ok:true};
    aliases.forEach((value,key) => { if (value === from) aliases.set(key,to); });
    aliases.set(from,to); aliases.set(source,to);
    const sheet = filterAccessSheet_(spreadsheet,'FilterAccessAliases',['入力名','集計名'],true);
    const values = Array.from(aliases, ([key,value]) => [safeCell_(key),safeCell_(value)]);
    sheet.getRange(2,1,values.length,2).setValues(values);
    SpreadsheetApp.flush();
    removeChunkedJsonCache_('LC_FILTER_ACCESS_ADMIN_V1');
    return {ok:true};
  } finally { lock.releaseLock(); }
}

function validateAttachmentSignature_(bytes, ext) {
  const b = index => bytes[index] & 255;
  const ascii = (start, length) => bytes.slice(start, start + length).map(x => String.fromCharCode(x & 255)).join('');
  if (ext === 'pdf' && ascii(0, 5) !== '%PDF-') throw new Error('PDFの内容を確認してください。');
  if (ext === 'png' && (bytes.length < 8 || [137,80,78,71,13,10,26,10].some((n,i) => b(i) !== n))) throw new Error('PNGの内容を確認してください。');
  if ((ext === 'jpg' || ext === 'jpeg') && (bytes.length < 3 || b(0) !== 255 || b(1) !== 216 || b(2) !== 255)) throw new Error('JPEGの内容を確認してください。');
  if (ext === 'gif' && ascii(0, 4) !== 'GIF8') throw new Error('GIFの内容を確認してください。');
  if (ext === 'webp' && (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP')) throw new Error('WebPの内容を確認してください。');
  // ZIPs are opaque downloads. Accept a normal local file header or an empty
  // archive header, but do not extract or execute archive contents on the server.
  if (ext === 'zip' && !((bytes.length >= 30 && ascii(0, 4) === 'PK\x03\x04') ||
      (bytes.length >= 22 && ascii(0, 4) === 'PK\x05\x06'))) {
    throw new Error('ZIPファイルの内容を確認してください。');
  }
  if (['docx','xlsx','pptx'].includes(ext) && !(b(0) === 80 && b(1) === 75)) throw new Error('Officeファイルの内容を確認してください。');
  if (['mp4', 'mov', 'm4v'].includes(ext) &&
      !(ascii(4, 4) === 'ftyp' || (ext === 'mov' && ascii(4, 4) === 'moov'))) {
    throw new Error('動画ファイルの内容を確認してください。');
  }
  if (ext === 'webm' && (bytes.length < 4 || [26,69,223,163].some((n,i) => b(i) !== n))) {
    throw new Error('WebMの内容を確認してください。');
  }
}

// Staff chat never falls back to the legacy spreadsheet backend.
function requireStaffSupabase_() {
  if (supabaseChatMode_() !== 'supabase') throw new Error('管理者チャットはSupabase専用です。チャット履歴の移行とLINK_CORE_CHAT_BACKENDのsupabase設定を完了してください。');
  supabaseChatConfig_();
}

/* Security observations are indicators, not proof of an intrusion.
 * No caller-provided message, password, JWT or session token is persisted.
 */
function securityEvent_(code, scope, count, verifiedRelatedBrowser) {
  const definitions = {
    auth_failed:['注意','認証に失敗'],
    auth_repeated:['警告','認証失敗が連続（15分の試行制限）'],
    auth_locked:['警告','認証の試行制限中に再試行'],
    admin_denied:['確認','管理者認証がない・期限切れの操作'],
    viewer_denied:['確認','閲覧認証がない・期限切れの操作'],
    identity_mismatch:['警告','ログイン済み情報とブラウザの識別情報が不一致'],
    identity_recovered:['確認','管理者がブラウザ識別情報の復旧を承認']
  };
  if (!Object.prototype.hasOwnProperty.call(definitions, code)) return;
  if (!['ADMIN','AUDIT','VISITOR','MEMO','AUTH'].includes(scope)) scope = 'AUTH';
  let lock, acquired = false;
  try {
    const state = getAuthRateState_('SECURITY');
    const actor = state.key.slice(-32);
    // Never link an unauthenticated claimed ID or reverse an anonymous actor.
    // These two callers supply the validated session binding or approved recovery target.
    const related = scope==='VISITOR'&&['identity_mismatch','identity_recovered'].includes(code)&&typeof verifiedRelatedBrowser==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(verifiedRelatedBrowser)?verifiedRelatedBrowser:'';
    const key = 'LINK_CORE_SEC_EVENT_' + code + '_' + scope + '_' + actor + (related?'_'+related:'');
    if (state.cache.get(key)) return;
    console.warn('LINK_BASE_SECURITY', JSON.stringify({code:code,scope:scope,actor:actor}));
    lock = resourceLock_('security');
    acquired = lock.tryLock(100);
    if (!acquired) return;
    if (state.cache.get(key)) return;
    const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
    if (!spreadsheetId) return;
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const sheet = ss.getSheetByName('SecurityEvents') || ss.insertSheet('SecurityEvents');
    if (!sheet.getLastRow()) sheet.appendRow(['日時','重要度','種別','対象','説明','送信元の匿名識別子','検知時の失敗回数','確認済み関連利用者ID']);
    else if(related&&sheet.getLastColumn()<8){if(sheet.getMaxColumns()<8)sheet.insertColumnsAfter(sheet.getMaxColumns(),8-sheet.getMaxColumns());sheet.getRange(1,8).setValue('確認済み関連利用者ID');}
    const times = Number.isSafeInteger(count) && count > 0 ? Math.min(count,100000) : '';
    const row=[new Date(),definitions[code][0],code,scope,definitions[code][1],actor,times];
    if(related)row.push(related);
    sheet.appendRow(row);
    state.cache.put(key,'1',600);
  } catch (_) {
    // Security logging must never grant access or replace the original rejection.
    console.warn('LINK_BASE_SECURITY_LOG_UNAVAILABLE');
  } finally {
    if (acquired) lock.releaseLock();
  }
}

function getSecurityEvents(adminToken) {
  requireAdmin_(adminToken,null,'security');
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  const sheet = ss.getSheetByName('SecurityEvents');
  const last = sheet ? sheet.getLastRow() : 0;
  if (last < 2) return {logs:[]};
  const first = Math.max(2,last-199);
  return {logs:sheet.getRange(first,1,last-first+1,Math.min(8,sheet.getLastColumn())).getValues().reverse().map(row=>({
    date:toIso_(row[0]),severity:String(row[1]),code:String(row[2]),scope:String(row[3]),
    authTarget:({ADMIN:'管理者用パスワード・認証',AUDIT:'最高管理者用パスワード（K:）',VISITOR:'利用者用パスワード・認証',MEMO:'メモ帳用パスワード',AUTH:'認証種別不明'})[String(row[3])]||'認証種別不明',
    description:String(row[4]),actor:String(row[5]),failures:Number(row[6]) || 0,
    relatedVisitorBrowserId:String(row[3])==='VISITOR'&&['identity_mismatch','identity_recovered'].includes(String(row[2]))&&/^[A-Za-z0-9_-]{8,100}$/.test(String(row[7]||''))?String(row[7]):''
  }))};
}

const RIGHT_SIDEBAR_USAGE_SHEET_='RightSidebarUsage';
function rightSidebarUsageRole_(token){
  if(isSessionValid_('ADMIN',token))return 'ADMIN';
  if(isSessionValid_('VISITOR',token))return 'VISITOR';
  throw new Error('閲覧にはサイトのパスワード認証が必要です。');
}
function rightSidebarUsageDigest_(value){
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8)
    .map(v=>(v&255).toString(16).padStart(2,'0')).join('');
}
function rightSidebarUsageDay_(ms){
  return new Date(ms+32400000).toISOString().slice(0,10);
}
function recordRightSidebarUsage(records,token){
  const role=rightSidebarUsageRole_(token);
  if(!Array.isArray(records)||!records.length||records.length>3)throw new Error('表示時間の件数が不正です。');
  const now=Date.now(),today=rightSidebarUsageDay_(now),oldest=rightSidebarUsageDay_(now-2*86400000);
  const seen=new Set();
  const items=records.map(item=>{
    if(!item||typeof item.id!=='string'||!(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i).test(item.id)||
       typeof item.date!=='string'||!(/^\d{4}-\d{2}-\d{2}$/).test(item.date)||item.date<oldest||item.date>today||
       !Number.isSafeInteger(item.ms)||item.ms<0||item.ms>86400000||seen.has(item.date))throw new Error('表示時間の形式が不正です。');
    const start=Date.parse(item.date+'T00:00:00+09:00');
    if(!Number.isFinite(start)||rightSidebarUsageDay_(start)!==item.date||item.ms>Math.min(86400000,now-start+120000))throw new Error('表示時間が日付と一致しません。');
    seen.add(item.date);
    return {key:rightSidebarUsageDigest_('right-sidebar:'+token+':'+item.date+':'+item.id),date:item.date,ms:item.ms,perVisitor:item.perVisitor===true};
  });
  const lock=resourceLock_('sidebar');
  // The client retains unacknowledged cumulative totals and retries them.
  if(!lock.tryLock(500))return {ok:false,busy:true};
  try{
    if(rightSidebarUsageRole_(token)!==role)throw new Error('ログイン情報が変わりました。');
    // Use only the authenticated server-side identity, never a client-supplied ID.
    const browser=role==='VISITOR'&&items.some(item=>item.perVisitor)?visitorProfileBrowser_('',token):'';
    const cache=CacheService.getScriptCache(),rateKey='LB_RIGHT_SIDEBAR_RATE_'+rightSidebarUsageDigest_(token+':'+Math.floor(now/60000));
    const count=Number(cache.get(rateKey)||0);
    if(count>=12)throw new Error('表示時間の送信間隔が短すぎます。');
    cache.put(rateKey,String(count+1),60);
    const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
    let sheet=ss.getSheetByName(RIGHT_SIDEBAR_USAGE_SHEET_);
    if(!sheet)sheet=ss.insertSheet(RIGHT_SIDEBAR_USAGE_SHEET_);
    if(sheet.getMaxColumns()<5)sheet.insertColumnsAfter(sheet.getMaxColumns(),5-sheet.getMaxColumns());
    if(!sheet.getLastRow())sheet.getRange(1,1,1,5).setValues([['集計ID','日付（日本時間）','区分','表示時間ミリ秒','利用者ブラウザID']]);
    else if(!sheet.getRange(1,5).getValue())sheet.getRange(1,5).setValue('利用者ブラウザID');
    // A checkpoint usually updates the same row. Validate the cached
    // position against its ID so moved rows never receive another user's time.
    let last=sheet.getLastRow();
    for(const item of items){
      if(!item.ms)continue;
      const hint='LB_SIDEBAR_ROW_'+item.key;
      let row=Number(cache.get(hint));
      if(!Number.isInteger(row)||row<2||row>last||sheet.getRange(row,1).getValue()!==item.key){
        const found=last>1?sheet.getRange(2,1,last-1,1).createTextFinder(item.key).matchEntireCell(true).matchCase(true).findNext():null;
        row=found?found.getRow():0;
      }
      if(row){
        const cell=sheet.getRange(row,4);
        if(item.ms>(Number(cell.getValue())||0))cell.setValue(item.ms);
      }else{
        row=++last;
        sheet.getRange(row,1,1,5).setValues([[item.key,item.date,role,item.ms,item.perVisitor?safeCell_(browser):'']]);
      }
      cache.put(hint,String(row),21600);
    }
    return {ok:true};
  }finally{lock.releaseLock();}
}

/** Admin-only totals and authenticated browser-level usage. Old anonymous rows stay anonymous. Reads at most the last 50,000 rows per source. */
function getLogDashboard(adminToken) {
  requireAdmin_(adminToken,null,'dashboard');
  const cacheKey = 'LINK_BASE_LOG_DASHBOARD_V6_' + (PropertiesService.getScriptProperties().getProperty('LINK_BASE_PAGE_GROUP_VERSION')||'0');
  const cached = readChunkedJsonCache_(cacheKey);
  if (cached) return cached;
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  const today = Utilities.formatDate(new Date(),'Asia/Tokyo','yyyy-MM-dd');
  const anchor = new Date(today+'T00:00:00+09:00').getTime();
  const days = [], byDay = Object.create(null);
  for (let i=29;i>=0;i--) {
    const date = new Date(anchor-i*86400000+9*3600000).toISOString().slice(0,10);
    const item = {date:date,logins:0,clicks:0,visitors:0,security:0,operations:0,reports:0,appeals:0,rightSidebarVisitorMs:0,rightSidebarAdminMs:0};
    days.push(item);byDay[date]=item;
  }
  const truncated = [], missing = [], links = new Map(), events = new Map(), visitKeys = new Set();
  const profiles = visitorChatProfilesByBrowser_(ss);
  const pageGroups=linkPageGroups_(ss);
  const schools = new Map(), filters = new Map(), operations = new Map(), severities = new Map();
  const hours = Array.from({length:24},(_,hour)=>({label:String(hour).padStart(2,'0')+'時',count:0}));
  function add(map,label) {const key=String(label || '未登録');map.set(key,(map.get(key)||0)+1);}
  function classify(browser,date) {
    const profile=profiles.get(String(browser || ''));
    add(schools,profile?.school);add(filters,profile?.filter);
    const parsed=date instanceof Date?date:new Date(date);
    if(!isNaN(parsed.getTime()))hours[new Date(parsed.getTime()+9*3600000).getUTCHours()].count++;
  }
  function rows(name,width,consume) {
    const sheet=ss.getSheetByName(name);
    if (!sheet) {missing.push(name);return;}
    const last=sheet.getLastRow();if(last<2)return;
    const first=Math.max(2,last-49999);if(first>2)truncated.push(name);
    sheet.getRange(first,1,last-first+1,Math.min(width,sheet.getMaxColumns())).getValues().forEach(consume);
  }
  function dateKey(value) {
    if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getTime()+9*3600000).toISOString().slice(0,10);
    if (typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(value);
    return isNaN(date.getTime()) ? '' : new Date(date.getTime()+9*3600000).toISOString().slice(0,10);
  }
  rows('VisitorLoginLogs',2,row=>{const day=byDay[dateKey(row[0])];if(day){day.logins++;classify(row[1],row[0]);}});
  rows(CLICK_LOG_SHEET_NAME,6,row=>{
    const day=byDay[dateKey(row[4])];if(!day)return;
    day.clicks++;classify(row[5],row[4]);
    const page=linkPageIdentity_(row[1],row[2],pageGroups);
    const key=page.key;
    const item=links.get(key) || {label:page.label,count:0};
    item.count++;links.set(key,item);
  });
  rows(VISITOR_COUNTER_SHEET,2,row=>{
    const key=dateKey(row[0]),day=byDay[key];if(!day)return;
    const unique=key+':'+String(row[1] || '');
    if (!row[1] || visitKeys.has(unique))return;
    visitKeys.add(unique);day.visitors++;
  });
  const sidebarVisitors=new Map();
  let rightSidebarAnonymousVisitorMs=0;
  rows(RIGHT_SIDEBAR_USAGE_SHEET_,5,row=>{
    const day=byDay[dateKey(row[1])],ms=Number(row[3]);
    if(!day||!Number.isFinite(ms)||ms<0||ms>86400000)return;
    if(row[2]==='VISITOR'){
      day.rightSidebarVisitorMs+=ms;
      const browser=String(row[4]||'');
      if(!/^[A-Za-z0-9_-]{8,100}$/.test(browser)){rightSidebarAnonymousVisitorMs+=ms;return;}
      if(!ms)return;
      const entry=sidebarVisitors.get(browser)||{browserId:browser,totalMs:0,todayMs:0,activeDates:new Set()};
      entry.totalMs+=ms;
      if(day.date===today)entry.todayMs+=ms;
      entry.activeDates.add(day.date);
      sidebarVisitors.set(browser,entry);
    }else if(row[2]==='ADMIN')day.rightSidebarAdminMs+=ms;
  });
  const sidebarNames=getClickBrowserNames_(ss);
  const rightSidebarByVisitor=Array.from(sidebarVisitors.values(),item=>({
    browserId:item.browserId,name:sidebarNames.get(item.browserId)||profiles.get(item.browserId)?.nickname||'',
    totalMs:item.totalMs,todayMs:item.todayMs,activeDays:item.activeDates.size
  })).sort((a,b)=>b.totalMs-a.totalMs||a.browserId.localeCompare(b.browserId));
  rows('SecurityEvents',7,row=>{
    const day=byDay[dateKey(row[0])];if(!day)return;
    day.security++;add(severities,row[1]);
    const label=String(row[4] || row[2] || '種別未記録');
    events.set(label,(events.get(label)||0)+1);
  });
  rows('LinkOperationLogs',4,row=>{const day=byDay[dateKey(row[0])];if(day){day.operations++;add(operations,row[1]);}});
  rows('LinkReports',5,row=>{const day=byDay[dateKey(row[1])];if(day)day.reports++;});
  rows('BAN異議申し立て',3,row=>{const day=byDay[dateKey(row[0])];if(day)day.appeals++;});
  const ranks=map=>Array.from(map,([label,count])=>({label:label,count:count})).sort((a,b)=>b.count-a.count);
  const totals=days.reduce((sum,day)=>{['logins','clicks','visitors','security','operations','reports','appeals','rightSidebarVisitorMs','rightSidebarAdminMs'].forEach(key=>sum[key]+=day[key]);return sum;},{logins:0,clicks:0,visitors:0,security:0,operations:0,reports:0,appeals:0,rightSidebarVisitorMs:0,rightSidebarAdminMs:0});
  const result={days:days,totals:totals,rightSidebarByVisitor,rightSidebarAnonymousVisitorMs,pageCount:links.size,pageGrouping:true,
    topLinks:Array.from(links.values()).sort((a,b)=>b.count-a.count),
    securityTypes:Array.from(events,([label,count])=>({label:label,count:count})).sort((a,b)=>b.count-a.count),
    schoolActivity:ranks(schools),filterActivity:ranks(filters),hourlyActivity:hours,operationTypes:ranks(operations),securityLevels:ranks(severities),
    missing:missing,truncated:truncated,generatedAt:new Date().toISOString()};
  writeChunkedJsonCache_(cacheKey,result,60);
  return result;
}

function activeBanCount_() {
  const settings = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(settings).filter(key=>key.startsWith('LINK_CORE_BAN_') && settings[key]==='1').length;
}


/** Nicknames are bound to the authenticated browser, independent of admin-assigned names. */
function setVisitorNickname(browserId, nickname, visitorToken) {
  browserId = visitorProfileBrowser_(browserId, visitorToken);
  const name = typeof nickname === 'string' ? nickname.trim() : '';
  if (!name || name.length > 24 || /[\x00-\x1F\x7F]/.test(name)) throw new Error('ニックネームは1〜24文字で入力してください。');
  const lock = resourceLock_('profiles'); lock.acquire(10000);
  try {
    browserId = visitorProfileBrowser_(browserId, visitorToken);
    const sheet = visitorChatProfileSheet_(), last = sheet.getLastRow();
    const found = last < 2 ? null : sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
    if (!found) throw new Error('先に学校情報とフィルターを設定してください。');
    sheet.getRange(1,7).setValue('ニックネーム');
    sheet.getRange(found.getRow(),7).setValue(safeCell_(name));
    CacheService.getScriptCache().remove('LC_PUBLIC_NICK_' + browserId);
    invalidateVisitorDirectory_();
    return {nickname:name};
  } finally { lock.releaseLock(); }
}

/** Called under the views reservation. Seed once from retained click logs, then keep totals independently. */
function linkViewsSheet_() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  let sheet = ss.getSheetByName('LinkViewCounts');
  if (sheet) return sheet;
  sheet = ss.insertSheet('LinkViewCounts');
  sheet.appendRow(['リンクID','閲覧数','公開']);
  const logs = ss.getSheetByName(CLICK_LOG_SHEET_NAME), counts = new Map();
  if (logs && logs.getLastRow()>1) logs.getRange(2,2,logs.getLastRow()-1,1).getDisplayValues().forEach(row=>{
    const id=String(row[0]); if(id) counts.set(id,(counts.get(id)||0)+1);
  });
  const rows=Array.from(counts,([id,count])=>[safeCell_(id),count,true]);
  if(rows.length)sheet.getRange(2,1,rows.length,3).setValues(rows);
  return sheet;
}
function linkViewsSnapshot_() {
  const saved=readChunkedJsonCache_('LINK_CORE_VIEWS_V1');
  if(saved)return saved;
  const lock=resourceLock_('views');
  if(!lock.tryLock(100)) {
    // Reading an existing totals sheet does not need the views reservation.
    // Do not publish this unlocked read to cache: a writer may invalidate it.
    const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
    const sheet=ss.getSheetByName('LinkViewCounts');
    if(sheet)return readLinkViewsSheetSnapshot_(sheet);
    // Only the first migration from click logs must wait for exclusive access.
    lock.acquire(10000);
  }
  try {
    // Another request may have populated the cache while this one was waiting.
    const refreshed=readChunkedJsonCache_('LINK_CORE_VIEWS_V1');
    if(refreshed)return refreshed;
    const result=readLinkViewsSheetSnapshot_(linkViewsSheet_());
    writeChunkedJsonCache_('LINK_CORE_VIEWS_V1',result,30);
    return result;
  } finally {lock.releaseLock();}
}
function readLinkViewsSheetSnapshot_(sheet) {
  const last=sheet.getLastRow(), result={entries:[]};
  if(last>1)result.entries=sheet.getRange(2,1,last-1,3).getValues().map(row=>({id:String(row[0]),count:Math.max(0,Number(row[1])||0),public:row[2]!==false&&String(row[2]).toLowerCase()!=='false'}));
  return result;
}
function invalidateLinkViews_(){CacheService.getScriptCache().remove('LINK_CORE_VIEWS_V1_META');}
function incrementLinkView_(sheet,id){
  const last=sheet.getLastRow(),found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(id).matchEntireCell(true).matchCase(true).findNext();
  if(found){const cell=sheet.getRange(found.getRow(),2);cell.setValue(Math.max(0,Number(cell.getValue())||0)+1);}
  else sheet.appendRow([safeCell_(id),1,true]);
  invalidateLinkViews_();
}
const LINK_SORT_MODES_ = ['popular','least','newest','oldest','title'];
const LINK_SORT_PROPERTY_ = 'LINK_CORE_LINK_SORT_MODE';
function readLinkSortMode_() {
  const mode=PropertiesService.getScriptProperties().getProperty(LINK_SORT_PROPERTY_);
  return LINK_SORT_MODES_.includes(mode)?mode:'popular';
}
function getLinkSortSettings(token) {
  requireAdminAudit_(token);
  return {sortMode:readLinkSortMode_()};
}
function saveLinkSortSettings(mode,token) {
  requireAdminAudit_(token);
  if(typeof mode!=='string'||!LINK_SORT_MODES_.includes(mode))throw new Error('並び替え方法が不正です。');
  const lock=resourceLock_('links');
  lock.acquire(5000);
  try {
    requireAdminAudit_(token);
    PropertiesService.getScriptProperties().setProperty(LINK_SORT_PROPERTY_,mode);
    return {ok:true,sortMode:mode};
  } finally {lock.releaseLock();}
}

function getLinkViewCounts(viewerToken) {
  requireLinkViewer_(viewerToken);
  const admin=isSessionValid_('ADMIN',viewerToken);
  const available=getLinksForToken_(viewerToken,admin).links;
  const stats=new Map(linkViewsSnapshot_().entries.map(item=>[item.id,item]));
  return {sortMode:readLinkSortMode_(),links:available.map(link=>{
    const item=stats.get(String(link.id))||{count:0,public:true};
    return admin?{id:link.id,title:link.title,count:item.count,public:item.public}:{id:link.id,...(item.public?{count:item.count}:{})};
  })};
}
function setLinkViewVisibility(linkId,visible,adminToken){
  requireAdmin_(adminToken, 'setLinkViewVisibility','visibility');
  if(typeof visible!=='boolean')throw new Error('公開設定が不正です。');
  const id=String(linkId||'');
  if(!getLinksForToken_(adminToken,true).links.some(link=>String(link.id)===id))throw new Error('リンクが見つかりません。');
  const lock=resourceLock_('views');lock.acquire(10000);
  try {
    requireAdmin_(adminToken,null,'visibility');
    const sheet=linkViewsSheet_(),last=sheet.getLastRow(),found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(id).matchEntireCell(true).matchCase(true).findNext();
    if(found)sheet.getRange(found.getRow(),3).setValue(visible);
    else sheet.appendRow([safeCell_(id),0,visible]);
    invalidateLinkViews_(); return {ok:true,public:visible};
  } finally {lock.releaseLock();}
}

/** An estimate of time away from LINK BASE, never a claim of activity inside the linked website. */
function completeLinkVisit(visitId, seconds, browserId, visitorToken) {
  const browser=visitorProfileBrowser_(browserId,visitorToken);
  if(typeof visitId!=='string'||!/^[0-9a-f-]{36}$/i.test(visitId)||
    typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0||seconds>86400)throw new Error('閲覧時間が不正です。');
  const lock=resourceLock_('views');lock.acquire(10000);
  try{
    visitorProfileBrowser_(browser,visitorToken);
    const sheet=ensureClickLogSheet_(),last=sheet.getLastRow();
    const found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(visitId).matchEntireCell(true).matchCase(true).findNext();
    if(!found)return {ok:true,missing:true};
    const row=sheet.getRange(found.getRow(),1,1,8).getValues()[0];
    if(String(row[5])!==browser)throw new Error('閲覧記録のブラウザIDが一致しません。');
    if(row[6]!==''&&row[6]!==undefined)return {ok:true};
    const elapsed=(Date.now()-new Date(row[4]).getTime())/1000;
    if(!Number.isFinite(elapsed)||seconds>elapsed+30)throw new Error('閲覧時間が記録日時と一致しません。');
    sheet.getRange(found.getRow(),7,1,2).setValues([[Math.round(seconds),new Date()]]);
    return {ok:true};
  }finally{lock.releaseLock();}
}


/** Daily downtime is evaluated by the server in Japan time, independently of device clocks. */

/** Normalize Sheets' localized/displayed clock values to the minute-based API format. */
function normalizeDowntimeTime_(value){
  let text=String(value==null?'':value).trim().replace(/：/g,':');
  const prefix=/^(午前|午後)\s*/.exec(text);
  if(prefix)text=text.slice(prefix[0].length)+' '+prefix[1];
  const match=/^(?:\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+)?(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM|午前|午後)?$/i.exec(text);
  if(!match)return '';
  let hour=Number(match[1]);const minute=Number(match[2]),second=Number(match[3]||0),period=(match[4]||'').toUpperCase();
  if(minute>59||second>59)return '';
  if(period){if(hour<1||hour>12)return '';hour=hour%12+(/^(PM|午後)$/.test(period)?12:0);}
  if(hour>23)return '';
  return String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
}

function downtimeWindow_(config, now) {
  const stamp=Number(now);
  if(!config || !config.enabled)return {active:false};
  const parse=value=>{const m=/^(\d{2}):(\d{2})$/.exec(normalizeDowntimeTime_(value));return m&&Number(m[1])<24&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):null;};
  const start=parse(config.start),end=parse(config.end);
  if(start===null||end===null||start===end)return {active:false,invalid:true};
  const japan=new Date(stamp+9*3600000),minute=japan.getUTCHours()*60+japan.getUTCMinutes();
  const active=start<end?minute>=start&&minute<end:minute>=start||minute<end;
  const remaining=(end-minute+1440)%1440;
  const nextStart=stamp+((start-minute+1440)%1440)*60000-japan.getUTCSeconds()*1000-japan.getUTCMilliseconds();
  return {active,nextStart,until:active?stamp+remaining*60000-japan.getUTCSeconds()*1000-japan.getUTCMilliseconds():null,start:normalizeDowntimeTime_(config.start),end:normalizeDowntimeTime_(config.end),timeZone:'Asia/Tokyo'};
}

let visitorAccessSpreadsheetHandle_;
function visitorAccessSpreadsheet_(){
  const id=PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);
  if(!id)throw new Error('スプレッドシートIDが未設定です。');
  if(!visitorAccessSpreadsheetHandle_||visitorAccessSpreadsheetHandle_.id!==id)visitorAccessSpreadsheetHandle_={id,sheet:SpreadsheetApp.openById(id)};
  return visitorAccessSpreadsheetHandle_.sheet;
}

function visitorDowntimeSheet_() {
  const ss=visitorAccessSpreadsheet_();
  const sheet=ss.getSheetByName('VisitorDowntime')||ss.insertSheet('VisitorDowntime');
  if(!sheet.getLastRow())sheet.appendRow(['ブラウザID','有効','休止開始','休止終了']);
  return sheet;
}
function visitorDowntimeConfig_(browserId) {
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||'')))return {enabled:false,start:'22:00',end:'07:00'};
  const cache=CacheService.getScriptCache(),key='LINK_CORE_DOWNTIME_V2_'+browserId;
  const cached=cache.get(key);if(cached){try{return JSON.parse(cached);}catch(_){}}
  // Checking unconfigured visitors does not create a sheet or add profile properties.
  const ss=visitorAccessSpreadsheet_();
  const sheet=ss.getSheetByName('VisitorDowntime'),last=sheet?sheet.getLastRow():0;
  const found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
  const row=found?sheet.getRange(found.getRow(),2,1,3).getDisplayValues()[0]:[];
  const config=found?{enabled:String(row[0]).trim().toLowerCase()==='true',start:normalizeDowntimeTime_(row[1]),end:normalizeDowntimeTime_(row[2])}:{enabled:false,start:'22:00',end:'07:00'};
  cache.put(key,JSON.stringify(config),30);return config;
}
function visitorDowntimeState_(browserId){return downtimeWindow_(visitorDowntimeConfig_(browserId),Date.now());}
function requireVisitorTimeAllowed_(browserId){
  const state=visitorDowntimeState_(browserId);
  if(state.invalid)throw new Error('LINK_BASE_DOWNTIME_CONFIG_ERROR 休止時間の設定を読み取れません。管理者に時刻の再設定を依頼してください。');
  if(state.active)throw new Error('LINK_BASE_DOWNTIME:'+state.until+' 現在は休止時間です。');
}
function getVisitorDowntime(browserId,adminToken){
  requireAdmin_(adminToken,null,'downtime');
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||'')))throw new Error('ブラウザIDが不正です。');
  return {config:visitorDowntimeConfig_(browserId),state:visitorDowntimeState_(browserId)};
}
function saveVisitorDowntime(browserId,enabled,start,end,adminToken){
  requireAdmin_(adminToken, 'saveVisitorDowntime','downtime');
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||''))||typeof enabled!=='boolean')throw new Error('利用者または設定が不正です。');
  start=normalizeDowntimeTime_(start);end=normalizeDowntimeTime_(end);
  const valid=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if(!valid(start)||!valid(end)||start===end)throw new Error('開始・終了は異なる時刻を設定してください。');
  const lock=resourceLock_('profiles');lock.acquire(10000);
  try{
    requireAdmin_(adminToken,null,'downtime');
    const sheet=visitorDowntimeSheet_(),last=sheet.getLastRow();
    const found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
    const targetRow=found?found.getRow():last+1;
    sheet.getRange(targetRow,3,1,2).setNumberFormat('@');
    sheet.getRange(targetRow,1,1,4).setValues([[browserId,enabled,start,end]]);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove('LINK_CORE_DOWNTIME_V2_'+browserId);
    return {ok:true,config:{enabled,start,end},state:downtimeWindow_({enabled,start,end},Date.now())};
  }finally{lock.releaseLock();}
}

/** Administrator-issued notices; warnings do not automatically ban a visitor. */
function visitorWarningSheet_(create){
  const ss=visitorAccessSpreadsheet_();
  let sheet=ss.getSheetByName('VisitorWarnings');
  if(!sheet&&create){sheet=ss.insertSheet('VisitorWarnings');sheet.appendRow(['ブラウザID','警告ID','警告文','発行日時','有効']);}
  return sheet;
}
function visitorWarning_(browserId){
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||'')))return null;
  const cache=CacheService.getScriptCache(),key='LINK_CORE_WARNING_'+browserId;
  const saved=cache.get(key);if(saved){try{return JSON.parse(saved).warning||null;}catch(_){}}
  const sheet=visitorWarningSheet_(false),last=sheet?sheet.getLastRow():0;
  const found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
  const row=found?sheet.getRange(found.getRow(),2,1,4).getDisplayValues()[0]:[];
  const warning=String(row[3]).toLowerCase()==='true'?{id:String(row[0]),message:String(row[1]),issuedAt:String(row[2])}:null;
  cache.put(key,JSON.stringify({warning}),30);return warning;
}
function getVisitorWarning(browserId,adminToken){
  requireAdmin_(adminToken,null,'warning');
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||'')))throw new Error('ブラウザIDが不正です。');
  return {warning:visitorWarning_(browserId)};
}
function setVisitorWarning(browserId,message,enabled,adminToken){
  requireAdmin_(adminToken, 'setVisitorWarning','warning');
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(String(browserId||''))||typeof enabled!=='boolean')throw new Error('ブラウザIDまたは設定が不正です。');
  const text=typeof message==='string'?message.trim():'';
  if(enabled&&(!text||text.length>500||/[\x00-\x1f\x7f]/.test(text)))throw new Error('警告文は改行なしの1〜500文字で入力してください。');
  const lock=resourceLock_('profiles');lock.acquire(10000);
  try{
    requireAdmin_(adminToken,null,'warning');
    const sheet=visitorWarningSheet_(true),last=sheet.getLastRow();
    const found=last<2?null:sheet.getRange(2,1,last-1,1).createTextFinder(browserId).matchEntireCell(true).matchCase(true).findNext();
    const id=Utilities.getUuid(),stamp=new Date();
    sheet.getRange(found?found.getRow():last+1,1,1,5).setValues([[browserId,id,safeCell_(text),stamp,enabled]]);
    SpreadsheetApp.flush();CacheService.getScriptCache().remove('LINK_CORE_WARNING_'+browserId);
    return {ok:true,warning:enabled?{id,message:text,issuedAt:stamp.toISOString()}:null};
  }finally{lock.releaseLock();}
}


/** Explicitly assigned page identities, independent of link titles, URLs and click history. */
function linkPageGroups_(spreadsheet){
  const ss=spreadsheet||SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  const sheet=ss.getSheetByName('LinkPageGroups'),last=sheet?sheet.getLastRow():0;
  const groups=new Map();
  if(last>1)sheet.getRange(2,1,last-1,2).getDisplayValues().forEach(row=>{
    const id=String(row[0]||'').trim(),name=String(row[1]||'').trim();
    if(id&&name)groups.set(id,name);
  });
  return groups;
}
function linkPageIdentity_(id,title,groups){
  const linkId=String(id||''),name=groups.get(linkId);
  return name?{key:'group:'+name,label:name}:{key:'link:'+(linkId||String(title||'名称未記録')),label:String(title||'名称未記録')};
}
function getLinkPageGroups(adminToken){
  requireAdmin_(adminToken,null,'groups');
  const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  const groups=linkPageGroups_(ss),current=getLinksForToken_(adminToken,true).links;
  const stats=new Map(linkViewsSnapshot_().entries.map(item=>[item.id,item.count]));
  const ids=new Set(current.map(link=>String(link.id)));
  const links=current.map(link=>({id:String(link.id),title:String(link.title||''),url:String(link.url||''),group:groups.get(String(link.id))||'',count:stats.get(String(link.id))||0}));
  groups.forEach((group,id)=>{if(!ids.has(id))links.push({id,title:'削除済みリンク（'+id+'）',url:'',group,count:stats.get(id)||0,deleted:true});});
  return {links,groups:Array.from(new Set(groups.values())).sort((a,b)=>a.localeCompare(b,'ja'))};
}
function setLinkPageGroup(linkIds,groupName,adminToken){
  requireAdmin_(adminToken, 'setLinkPageGroup','groups');
  if(!Array.isArray(linkIds)||!linkIds.length||linkIds.length>200||linkIds.some(id=>typeof id!=='string'||!id||id.length>200||/[\x00-\x1f\x7f]/.test(id)))throw new Error('リンクを1〜200件選択してください。');
  if(typeof groupName!=='string')throw new Error('集計ページ名を入力してください。');
  const group=groupName.trim();
  if(group.length>80||/[\x00-\x1f\x7f]/.test(group))throw new Error('集計ページ名は改行なしの80文字以内で入力してください。');
  const available=new Set(getLinksForToken_(adminToken,true).links.map(link=>String(link.id)));
  const lock=resourceLock_('views');lock.acquire(10000);
  try{
    requireAdmin_(adminToken,null,'groups');
    const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
    const groups=linkPageGroups_(ss);
    for(const id of linkIds)if(!available.has(id)&&!groups.has(id))throw new Error('対象リンクが見つかりません。リンク一覧を更新してください。');
    for(const id of new Set(linkIds)){if(group)groups.set(id,group);else groups.delete(id);}
    let sheet=ss.getSheetByName('LinkPageGroups');
    if(!sheet)sheet=ss.insertSheet('LinkPageGroups');
    const rows=Array.from(groups,([id,name])=>[safeCell_(id),safeCell_(name)]);
    const previous=Math.max(0,sheet.getLastRow()-1);
    sheet.getRange(1,1,1,2).setValues([['リンクID','集計ページ名']]);
    if(rows.length+1>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),rows.length+1-sheet.getMaxRows());
    if(rows.length)sheet.getRange(2,1,rows.length,2).setValues(rows);
    if(previous>rows.length)sheet.getRange(rows.length+2,1,previous-rows.length,2).clearContent();
    SpreadsheetApp.flush();
    PropertiesService.getScriptProperties().setProperty('LINK_BASE_PAGE_GROUP_VERSION',Utilities.getUuid());
    return {ok:true,group,updated:new Set(linkIds).size};
  }finally{lock.releaseLock();}
}



/* Admin activity audit. Separate role, tokens, storage and read APIs. */
const ADMIN_AUDIT_PASSWORD_PROPERTY = 'LINK_CORE_SUPER_ADMIN_PASSWORD';
const ADMIN_AUDIT_PASSWORD_HASH_PROPERTY = 'LINK_CORE_SUPER_ADMIN_PASSWORD_HASH';
const ADMIN_AUDIT_PREVIOUS_PASSWORD_HASH_PROPERTY = 'LINK_CORE_SUPER_ADMIN_PREVIOUS_PASSWORD_HASH';
const ADMIN_ACTIVITY_SHEET = 'AdminActivityLogs';
const ADMIN_ACTIVITY_HEADERS = ['ID','記録日時','管理者ブラウザID','管理者名','種別','操作','対象','URL','セッション識別'];
function readAdminAuditCredential_(properties) {
  const props = properties || PropertiesService.getScriptProperties();
  const hash = props.getProperty(ADMIN_AUDIT_PASSWORD_HASH_PROPERTY);
  // An empty or malformed hash is a broken configuration, never a legacy fallback.
  return hash !== null
    ? {hash:hash,legacy:null}
    : {hash:null,legacy:props.getProperty(ADMIN_AUDIT_PASSWORD_PROPERTY) || ''};
}
function isAdminAuditPasswordHash_(hash) {
  return typeof hash === 'string' && hash.length === 60 && /^\$2b\$(?:12|13|14)\$[./A-Za-z0-9]{53}$/.test(hash);
}
function validateAdminAuditPasswordHash_(hash) {
  if (!isAdminAuditPasswordHash_(hash)) {
    throw new Error('最高管理者の認証設定が不正です。保存した照合用の値を確認してください。');
  }
}
function adminAuditPasswordCrypto_() {
  if (typeof LINK_BASE_PASSWORD_CRYPTO_ === 'undefined' ||
      !LINK_BASE_PASSWORD_CRYPTO_ ||
      typeof LINK_BASE_PASSWORD_CRYPTO_.compareSync !== 'function' ||
      typeof LINK_BASE_PASSWORD_CRYPTO_.truncates !== 'function') {
    throw new Error('認証用ライブラリが見つかりません。Code.gsを最後まで反映してください。');
  }
  return LINK_BASE_PASSWORD_CRYPTO_;
}
function verifyAdminAuditPassword_(password, credential) {
  if (credential.hash !== null) {
    validateAdminAuditPasswordHash_(credential.hash);
    const crypto = adminAuditPasswordCrypto_();
    // bcrypt has a 72-byte limit. Reject instead of silently accepting a prefix.
    return typeof password === 'string' && password.length > 0 && password.length <= 72 &&
      !crypto.truncates(password) && crypto.compareSync(password, credential.hash);
  }
  return typeof password === 'string' && password.length > 0 && password === credential.legacy;
}
function adminAuditCredentialGeneration_(credential) {
  const value = credential.hash !== null
    ? 'LINK_BASE_AUDIT_BCRYPT_V1:' + credential.hash
    : credential.legacy;
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8)
    .map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}
function auditGeneration_() {
  return adminAuditCredentialGeneration_(readAdminAuditCredential_());
}
/** Editor-only installation helper. The trailing underscore blocks google.script.run. */
function installAdminAuditPasswordHash_(hash, requireUnset, legacySalt) {
  validateAdminAuditPasswordHash_(hash);
  const crypto = adminAuditPasswordCrypto_();
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const currentHash = props.getProperty(ADMIN_AUDIT_PASSWORD_HASH_PROPERTY);
    if (requireUnset === true && currentHash !== null) {
      throw new Error('照合用の設定はすでに登録されています。初回設定を再実行することはできません。');
    }
    if (currentHash !== null) validateAdminAuditPasswordHash_(currentHash);
    const normalPassword = props.getProperty('LINK_CORE_ADMIN_PASSWORD');
    if (typeof normalPassword === 'string' && normalPassword.length <= 72 &&
        !crypto.truncates(normalPassword) && crypto.compareSync(normalPassword, hash)) {
      throw new Error('通常管理者と監査用のパスワードは別の値に設定してください。');
    }

    let previousHash;
    if (currentHash === hash) {
      // A deliberate retry after cleanup failed must keep the retired credential.
      previousHash = props.getProperty(ADMIN_AUDIT_PREVIOUS_PASSWORD_HASH_PROPERTY);
      if (!isAdminAuditPasswordHash_(previousHash)) {
        throw new Error('前のパスワードの照合用設定を確認できません。設定を確認してください。');
      }
    } else if (currentHash !== null) {
      previousHash = currentHash;
    } else {
      const legacyPassword = props.getProperty(ADMIN_AUDIT_PASSWORD_PROPERTY);
      if (typeof legacyPassword !== 'string' || !legacyPassword) {
        throw new Error('移行元のパスワードが見つかりません。変更前の設定を確認してください。');
      }
      if (legacyPassword.length > 72 || crypto.truncates(legacyPassword)) {
        throw new Error('移行元のパスワードが72 UTF-8バイトを超えています。設定を変更せず終了しました。');
      }
      if (typeof legacySalt !== 'string' || legacySalt.length !== 29 || !/^\$2b\$14\$[./A-Za-z0-9]{22}$/.test(legacySalt)) {
        throw new Error('移行用の設定が不正です。本人用の設定ファイルを確認してください。');
      }
      if (crypto.compareSync(legacyPassword, hash)) {
        throw new Error('新しいパスワードは変更前と別の値に設定してください。');
      }
      if (typeof crypto.hashSync !== 'function') {
        throw new Error('認証用ライブラリが見つかりません。Code.gsを最後まで反映してください。');
      }
      previousHash = crypto.hashSync(legacyPassword, legacySalt);
      validateAdminAuditPasswordHash_(previousHash);
    }

    if (currentHash !== hash) {
      // Keep the old verifier before activating the new one; never delete plaintext first.
      try {
        props.setProperty(ADMIN_AUDIT_PREVIOUS_PASSWORD_HASH_PROPERTY, previousHash);
        if (props.getProperty(ADMIN_AUDIT_PREVIOUS_PASSWORD_HASH_PROPERTY) !== previousHash) throw new Error('Previous verifier was not saved.');
      } catch (_) {
        throw new Error('前のパスワードの照合用設定を保存できませんでした。現在の認証設定と旧パスワードは変更していません。');
      }
    }
    try {
      if (currentHash !== hash) props.setProperty(ADMIN_AUDIT_PASSWORD_HASH_PROPERTY, hash);
      if (props.getProperty(ADMIN_AUDIT_PASSWORD_HASH_PROPERTY) !== hash ||
          props.getProperty(ADMIN_AUDIT_PREVIOUS_PASSWORD_HASH_PROPERTY) !== previousHash) {
        throw new Error('Verifier storage could not be confirmed.');
      }
    } catch (_) {
      throw new Error('照合用の設定を保存できませんでした。旧パスワードは削除していません。');
    }
    try {
      props.deleteProperty(ADMIN_AUDIT_PASSWORD_PROPERTY);
      if (props.getProperty(ADMIN_AUDIT_PASSWORD_PROPERTY) !== null) {
        throw new Error('Legacy value remains.');
      }
    } catch (_) {
      throw new Error('照合用の設定は保存されましたが、旧パスワードの削除を確認できませんでした。');
    }
    return {ok:true};
  } finally {
    lock.releaseLock();
  }
}
// A linked staff code and an administrator's display name are not login credentials.
// The per-browser secret is sent only at login. Bind its digest to that login on the server.
const DESK_MEMBER_ = 'LB_STAFF_MEMBER_V1_';
const DESK_BINDING_ = 'LB_STAFF_DEVICE_V1_';
const DESK_FEATURES_ = {
  add:'リンクの追加', edit:'リンク編集・フォルダ名変更', remove:'リンク削除', trash:'ゴミ箱・復元・完全削除',
  official:'公式リンクの編集', diagnosis:'リンク診断', visibility:'閲覧数の公開設定', groups:'ページ集計の設定',
  staff:'管理者の全体・個別チャット', publicChat:'利用者全体チャット', direct:'利用者との個人トーク',
  support:'ログイン前チャット', broadcast:'お知らせ・アンケートの申請と集計',
  directory:'利用者一覧・プロフィール', correction:'登録情報の再入力依頼・名前変更', recovery:'識別情報の復旧',
  ban:'BAN・解除と異議申し立て', warning:'警告', downtime:'休止時間', reports:'リンク報告の確認', requests:'改善リクエスト',
  dashboard:'アクセス集計・来客数', filters:'学校・フィルター別集計', clicks:'クリック履歴', logins:'ログイン履歴',
  security:'セキュリティ検知', operations:'リンク操作履歴', purge:'閲覧を許可した履歴の削除',
  music:'曲の管理', memos:'メモ帳', games:'ゲームの入口', visitor:'利用者画面へのログイン', logout:'一括ログアウト'
};
function deskBinding_(context) {
  const secret=context && context.staffDevice;
  if (typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret)) return {};
  return {[DESK_BINDING_]:Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,'staff-device-v1:'+secret)
    .map(b=>(b&255).toString(16).padStart(2,'0')).join('')};
}
function deskMemberId_(token) {
  const id=CacheService.getScriptCache().get(DESK_BINDING_+token);
  return typeof id==='string' && /^[0-9a-f]{64}$/.test(id) ? id : '';
}
function deskMember_(id) {
  if(typeof id!=='string'||!/^[0-9a-f]{64}$/.test(id))return null;
  const raw=PropertiesService.getScriptProperties().getProperty(DESK_MEMBER_+id);
  return raw?JSON.parse(raw):null;
}
function deskSave_(id,member) {
  PropertiesService.getScriptProperties().setProperty(DESK_MEMBER_+id,JSON.stringify(member));
}
// A password grant belongs to one live admin session, never to the shared staff record.
function deskOwnerSession_(token) {
  if(!token)return false;
  const raw=CacheService.getScriptCache().get('LB_DESK_OWNER_V1_'+token);
  if(!raw||!isSessionValid_('ADMIN',token))return false;
  const {id,serial}=JSON.parse(raw);
  return !!serial && auditGrant_(id,auditGeneration_())?.serial===serial;
}
function deskFeatures_(token) {
  return deskOwnerSession_(token)?Object.keys(DESK_FEATURES_):deskMember_(deskMemberId_(token))?.features||[];
}
function deskSnapshot_(id,member,token) {
  const fullAccess=deskOwnerSession_(token);
  return {version:1,number:id.slice(0,10),features:fullAccess?Object.keys(DESK_FEATURES_):member?.features||[],revision:member?.revision||0,
    unread:!!member?.staffUnread,needsLogin:!id};
}
function deskLogin_(token) {
  const id=deskMemberId_(token);
  if(!id)return deskSnapshot_('',null);
  const existing=deskMember_(id);
  if(existing)return deskSnapshot_(id,existing);
  return reviewLock_(()=>{
    let member=deskMember_(id);
    if(!member){
      member={features:[],revision:0,updated:Date.now(),name:'',last:''};
      deskSave_(id,member);
    }
    return deskSnapshot_(id,member);
  });
}
function deskRequire_(token,features) {
  const assigned=deskFeatures_(token);
  const required=Array.isArray(features)?features:[features];
  if(!required.every(key=>key.split('|').some(feature=>assigned.includes(feature))))throw Error('この機能は許可されていません。最高管理者にご相談ください。');
}
function deskBroadcast_(p,token) {
  deskRequire_(token,'broadcast');
  const allowed=p.endpoint==='link_base_notice_publishing'?['status','publish']:
    p.endpoint==='link_base_broadcast_api'?['list','publish','results']:[];
  if(!allowed.includes(p.action))throw Error('配信操作が不正です。');
  const credentials=chatCredentials_(token,'');
  if(!credentials.enabled)throw Error('配信サービスが未設定です。');
  const res=UrlFetchApp.fetch(credentials.url+'/rest/v1/rpc/'+p.endpoint,{method:'post',contentType:'application/json',
    headers:{apikey:credentials.key,Authorization:'Bearer '+credentials.token},
    payload:JSON.stringify({operation:p.action,payload:p.payload||{}}),muteHttpExceptions:true});
  const data=JSON.parse(res.getContentText());
  if(res.getResponseCode()>=400)throw Error(data?.message||'配信処理に失敗しました。');
  return data;
}
function deskProfile_(data,token) {
  const allowed=deskFeatures_(token);
  if(!data.histories){
    for(const row of data.logs||[]){
      if(!allowed.includes('clicks')){delete row.lastClick;delete row.lastClickTitle;}
      if(!allowed.includes('reports'))delete row.reports;
      if(!allowed.includes('direct'))delete row.requiredReplies;
      if(!allowed.includes('ban'))delete row.appeals;
    }
    return data;
  }
  const gates={clicks:'clicks',logins:'logins',reports:'reports',appeals:'ban',filterReports:'filters',noticeReads:'broadcast',sidebarDays:'dashboard'};
  for(const [key,feature] of Object.entries(gates))if(!allowed.includes(feature))delete data.histories[key];
  for(const [key,feature] of Object.entries({clickActivity:'clicks',loginActivity:'logins',uncheckedReports:'reports',filterActivity:'filters',sidebar:'dashboard',warning:'warning',downtime:'downtime'})){
    if(!allowed.includes(feature))delete data[key];
  }
  return data;
}
// Only a direct highest-admin login can select another person's conversation or change grants.
function staffOwnerDesk(p,token) {
  const owner=isSessionValid_('AUDIT',token);
  function check(){
    if(owner){
      if(requireAdminAudit_(token))throw Error('最高管理者本人のログインが必要です。');
    }else requireAdmin_(token);
  }
  check();
  const op=p?.operation;
  if(owner && op==='list'){
    const props=PropertiesService.getScriptProperties().getProperties(),people=[];
    for(const [key,value] of Object.entries(props)){
      if(!key.startsWith(DESK_MEMBER_))continue;
      const id=key.slice(DESK_MEMBER_.length);
      if(!/^[0-9a-f]{64}$/.test(id))continue;
      const m=JSON.parse(value);
      people.push({id,name:m.name,updated:m.updated,unread:!!m.ownerUnread,custom:!!m.features.length});
    }
    return {people:people.sort((a,b)=>Number(b.unread)-Number(a.unread)||b.updated-a.updated),catalog:DESK_FEATURES_};
  }
  if(!owner && p?.id!==undefined)throw Error('他の管理者の会話は開けません。');
  const id=owner?p.id:deskMemberId_(token);
  if(!owner&&op==='broadcast')return deskBroadcast_(p,token);
  if(!owner&&op==='status')return deskSnapshot_(id,deskMember_(id),token);
  if(!id||!deskMember_(id))throw Error('管理者画面にもう一度ログインしてください。');
  const execute=()=>{
    check();
    const m=deskMember_(id);
    if(!m)throw Error('対象の管理者が見つかりません。');
    if(owner&&op==='save'){
      if(m.revision!==p.revision)throw Error('権限が更新されています。選び直してください。');
      if(!Array.isArray(p.features)||p.features.some(k=>typeof k!=='string'||!Object.prototype.hasOwnProperty.call(DESK_FEATURES_,k)))throw Error('不明な機能です。');
      m.features=Object.keys(DESK_FEATURES_).filter(k=>p.features.includes(k));
      m.revision++;m.updated=Date.now();
      deskSave_(id,m);
      return deskSnapshot_(id,m);
    }
    if(!['send','read'].includes(op))throw Error('この操作は許可されていません。');
    const role=owner?'owner':'staff',unread=owner?'ownerUnread':'staffUnread';
    const thread={sheet:'Staff_'+id};
    if(op==='send'){
      const body=typeof p.message==='string'?p.message.trim():'';
      if(!body||body.length>1000||typeof p.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(p.requestId))throw Error('本文は1〜1000文字で入力してください。');
      if(!owner&&!m.name){
        const name=auditShortText_(p.name,24).trim();
        if(!name)throw Error('最初にお名前を入力してください。');
        m.name=name;
      }
      const sheet=reviewSheet_(thread,true),last=sheet.getLastRow();
      const key=role+'-'+p.requestId;
      if(last<2||!sheet.getRange(Math.max(2,last-99),1,Math.min(100,last-1),1).getValues().some(row=>row[0]===key)){
        sheet.appendRow([key,new Date(),role,JSON.stringify(body),'','']);
        SpreadsheetApp.flush();
      }
      m.last=key;m.updated=Date.now();m[owner?'staffUnread':'ownerUnread']=true;
      deskSave_(id,m);
    }
    const result={...deskSnapshot_(id,m,owner?null:token),name:m.name,last:m.last};
    if(op==='read'&&p.after&&p.after===m.last)return result;
    result.messages=[];
    if(m.last){
      const sheet=reviewSheet_(thread,false),last=sheet.getLastRow();
      if(last>1)result.messages=sheet.getRange(Math.max(2,last-99),1,Math.min(100,last-1),4).getValues()
        .map(r=>({id:r[0],date:toIso_(r[1]),own:r[2]===role,body:JSON.parse(r[3])}));
    }
    if(m[unread]){m[unread]=false;deskSave_(id,m);}
    result.unread=false;
    return result;
  };
  if(op==='read'){
    const m=deskMember_(id);
    if(!m[owner?'ownerUnread':'staffUnread'] && (!m.last||p.after===m.last)){
      return {...deskSnapshot_(id,m,owner?null:token),name:m.name,last:m.last,...(!m.last?{messages:[]}:{} )};
    }
  }
  return reviewLock_(execute);
}

// Isolated, fixed-operation channel for LINK BASE 2 administrators.
function auditBrowserBridge_() {
  return HtmlService.createHtmlOutput(`<!doctype html><meta charset="utf-8"><script>
    const origin = 'https://link-base2.onrender.com';
    window.addEventListener('message', event => {
      if (event.origin !== origin || event.source !== window.top) return;
      const {type,id,method,params,token} = event.data || {};
      if (type !== 'LB_ACCESS_CALL' || typeof id !== 'string' || id.length > 64 ||
          !params || typeof params !== 'object' || typeof token !== 'string' || token.length !== 72) return;
      const reply = data => window.top.postMessage({type:'LB_ACCESS_REPLY',id,...data},origin);
      const runner = google.script.run.withSuccessHandler(result => reply({result}))
        .withFailureHandler(error => reply({error:error.message || '権限を確認できません。'}));
      if (method === 'staffOwnerDesk') runner.staffOwnerDesk(params,token);
      if (method === 'adminAuditAccess') runner.adminAuditAccess(params,token);
      if (method === 'manageAuditBrowsers') runner.manageAuditBrowsers(params,token);
    });
    window.top.postMessage({type:'LB_ACCESS_READY'},origin);
  </script>`).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// The staff code is shared with chat clients. It identifies a request but is never a credential.
const AUDIT_GRANT_PREFIX_ = 'LB_AUDIT_GRANT_V1_';
const AUDIT_PENDING_PREFIX_ = 'LB_AUDIT_REQUEST_V1_';
const AUDIT_LINKED_PREFIX_ = 'LB_AUDIT_LINKED_V1_';
const AUDIT_LINKED_PENDING_ = 'LB_AUDIT_LINKED_REQUEST_V1_';
function linkedAuditGrant_(id, generation) {
  if (!validStaffBrowserId_(id)) return null;
  const raw = PropertiesService.getScriptProperties().getProperty(AUDIT_LINKED_PREFIX_ + id);
  if (!raw) return null;
  const grant = JSON.parse(raw);
  const parent = grant && auditGrant_(grant.parentId, generation);
  return grant && grant.generation === generation && parent && parent.serial === grant.parentSerial ? grant : null;
}
function auditGrant_(id, generation) {
  if (!validStaffBrowserId_(id)) return null;
  const raw = PropertiesService.getScriptProperties().getProperty(AUDIT_GRANT_PREFIX_ + id);
  if (!raw) return null;
  const grant = JSON.parse(raw);
  return grant && grant.generation === generation ? grant : null;
}
function requireAdminAudit_(token){const details={};if(!isSessionValid_('AUDIT',token,details))throw new Error('監査用ログインの有効期限が切れました。もう一度認証してください。');return details.delegated===true;}
function checkAdminAuditSession(token) {
  return {ok:true, role:'audit', staffDesk:true, delegated:requireAdminAudit_(token)};
}

function adminAuditAccess(p, token) {
  requireAdmin_(token);
  const actor = activityActor_(token);
  const id = p && p.id;
  const proof = privateChatBrowserId_(p && p.secret);
  if (!actor || !validStaffBrowserId_(id) || actor.browserId !== id || !validStaffBrowserId_(actor.identityId) || !proof) {
    throw Error('このブラウザで管理者に再ログインしてください。');
  }
  if (p.operation === 'selfGrant') {
    // Reuse the dedicated login's password verification and authentication rate limit.
    const owner=authenticateAdmin('K:'+(typeof p.password==='string'?p.password:''),false,{supportsAuditLogin:true});
    try {
      return reviewLock_(() => {
        requireAdmin_(token);
        if(requireAdminAudit_(owner.token))throw Error('最高管理者パスワードで認証してください。');
        const serial=Utilities.getUuid();
        PropertiesService.getScriptProperties().setProperty(AUDIT_GRANT_PREFIX_+id,JSON.stringify({
          proof,generation:auditGeneration_(),serial
        }));
        CacheService.getScriptCache().put('LB_DESK_OWNER_V1_'+token,JSON.stringify({id,serial}),SESSION_TTL_SECONDS);
        return {allowed:true,independent:true,fullAccess:deskOwnerSession_(token)};
      });
    } finally {
      revokeNightSession_(owner.token);
      CacheService.getScriptCache().remove('LINK_CORE_AUDIT_'+owner.token);
    }
  }
  const generation = auditGeneration_();
  const linked = actor.identityId !== id;
  const parent = linked ? auditGrant_(actor.identityId, generation) : null;
  const directGrant = auditGrant_(id,generation);
  const inheritedGrant = linked ? linkedAuditGrant_(id,generation) : null;
  const independent = !!directGrant && directGrant.proof === proof;
  const grant = independent ? directGrant : inheritedGrant;
  const inherited = !independent && !!inheritedGrant && inheritedGrant.proof === proof && inheritedGrant.parentId === actor.identityId;
  const allowed = independent || inherited;
  if (p.operation === 'unlink') {
    if (linked && allowed) {
      const props=PropertiesService.getScriptProperties();
      props.deleteProperty(AUDIT_LINKED_PREFIX_ + id);
      if(independent)props.deleteProperty(AUDIT_GRANT_PREFIX_+id);
    }
    return {ok:true};
  }
  if (['linkedList','linkedGrant','linkedRevoke'].includes(p.operation)) {
    if (linked || !allowed) throw Error('許可済みのメインブラウザで操作してください。');
    return manageLinkedAuditBrowsers_(p,token,grant);
  }
  // Only an approved main browser proving its own secret can restore staff access.
  if (!linked && independent && (p.operation === 'status' || p.operation === 'request')) {
    CacheService.getScriptCache().put('LB_DESK_OWNER_V1_'+token,JSON.stringify({id,serial:directGrant.serial}),SESSION_TTL_SECONDS);
    const memberId=deskMemberId_(token);
    return {allowed:true,staffAccess:deskSnapshot_(memberId,deskMember_(memberId),token)};
  }
  if (p.operation === 'status') return {allowed};
  if (p.operation === 'request') {
    if (allowed) return {allowed:true};
    if (linked) {
      if (!parent) return {allowed:false, linked:true, message:'メインブラウザに権限がなくても、下の「最高管理者パスワードでこのブラウザを許可」から設定できます。'};
      return reviewLock_(() => {
        requireAdmin_(token);
        const current = auditGrant_(actor.identityId,generation);
        if (!current || current.serial !== parent.serial) throw Error('メインブラウザの権限が変わりました。開き直してください。');
        const cache=CacheService.getScriptCache(), key=AUDIT_LINKED_PENDING_+actor.identityId;
        const requests=JSON.parse(cache.get(key)||'[]').filter(r=>r.expiresAt>Date.now()&&r.parentSerial===parent.serial);
        const old=requests.find(r=>r.id===id);
        if(old&&old.proof!==proof)throw Error('同じIDの申請があります。10分後にもう一度お試しください。');
        if(!old&&requests.length>=20)throw Error('申請が多いため、10分後にもう一度お試しください。');
        const request=old||{id,proof,serial:Utilities.getUuid(),parentSerial:parent.serial};
        request.expiresAt=Date.now()+600000;
        if(!old)requests.push(request);
        cache.put(key,JSON.stringify(requests),600);
        return {allowed:false,linked:true,code:request.serial.slice(0,8).toUpperCase()};
      });
    }
    if (directGrant) throw Error('別の端末が許可されています。最高管理者に解除を依頼してください。');
    return reviewLock_(() => {
      const cache = CacheService.getScriptCache(), key = AUDIT_PENDING_PREFIX_ + id;
      const pending = JSON.parse(cache.get(key) || 'null');
      if (pending && pending.proof !== proof) throw Error('同じIDの申請があります。10分後にもう一度お試しください。');
      const serial = pending ? pending.serial : Utilities.getUuid();
      cache.put(key, JSON.stringify({proof, serial}), 600);
      return {allowed:false, code:serial.slice(0,8).toUpperCase()};
    });
  }
  if (p.operation !== 'open' || !allowed) throw Error('このブラウザには最高管理者権限がありません。');
  const auditToken = Utilities.getUuid() + Utilities.getUuid();
  // A delegated session never outlives the admin login or the exact approval that issued it.
  const session = storeSession_('AUDIT', auditToken, generation, {
    parentAdminToken:[token,id,grant.serial,inherited?'linked':'main'].join(':'),
    expiresAt:Math.min(cachedSessionDeadline_('ADMIN',token), Date.now()+SESSION_TTL_SECONDS*1000)
  });
  requireAdminAudit_(auditToken);
  auditAdminOperation_(token,'adminAuditAccess');
  return {ok:true, role:'audit', delegated:true, token:auditToken, ...session};
}

function manageLinkedAuditBrowsers_(p,token,parent) {
  return reviewLock_(() => {
    requireAdmin_(token);
    const actor=activityActor_(token), generation=auditGeneration_();
    const current=auditGrant_(p.id,generation);
    if(!actor||actor.browserId!==p.id||actor.identityId!==p.id||!current||
        current.serial!==parent.serial||current.proof!==privateChatBrowserId_(p.secret)) {
      throw Error('メインブラウザの権限を確認できません。');
    }
    const props=PropertiesService.getScriptProperties(),cache=CacheService.getScriptCache();
    const key=AUDIT_LINKED_PENDING_+p.id;
    const pending=JSON.parse(cache.get(key)||'[]').filter(r=>r.expiresAt>Date.now()&&r.parentSerial===current.serial);
    if(p.operation==='linkedList') {
      const approved=[];
      for(const key of props.getKeys()) {
        if(!key.startsWith(AUDIT_LINKED_PREFIX_))continue;
        const id=key.slice(AUDIT_LINKED_PREFIX_.length),grant=linkedAuditGrant_(id,generation);
        if(grant&&grant.parentId===p.id)approved.push({id,serial:grant.serial});
      }
      return {pending:pending.map(r=>({id:r.id,serial:r.serial,code:r.serial.slice(0,8).toUpperCase()})),approved};
    }
    if(!validStaffBrowserId_(p.target)||p.target===p.id)throw Error('サブブラウザのIDを確認してください。');
    if(p.operation==='linkedRevoke') {
      const grant=linkedAuditGrant_(p.target,generation);
      if(!grant||grant.parentId!==p.id||grant.serial!==p.serial)throw Error('許可の状態が変わりました。一覧を更新してください。');
      props.deleteProperty(AUDIT_LINKED_PREFIX_+p.target);
      cache.put(key,JSON.stringify(pending.filter(r=>r.id!==p.target)),600);
      return {ok:true};
    }
    const request=pending.find(r=>r.id===p.target&&r.serial===p.serial);
    if(p.operation!=='linkedGrant'||!request)throw Error('申請が変わったか期限切れです。サブブラウザで設定を開き直してください。');
    props.setProperty(AUDIT_LINKED_PREFIX_+p.target,JSON.stringify({proof:request.proof,generation,
      serial:Utilities.getUuid(),parentId:p.id,parentSerial:current.serial}));
    cache.put(key,JSON.stringify(pending.filter(r=>r!==request)),600);
    auditAdminOperation_(token,'linkedAuditGrant');
    return {ok:true};
  });
}

function manageAuditBrowsers(p, token) {
  function requireOwner() {
    if (requireAdminAudit_(token)) throw Error('権限の付与と解除には最高管理者パスワードでのログインが必要です。');
  }
  requireOwner();
  const props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  const generation = auditGeneration_();
  const name = id => auditShortText_(props.getProperty('LINK_CORE_STAFF_NAME_'+id) || '管理者',40);
  if (p.operation === 'list') {
    const items = [];
    for (const key of props.getKeys()) {
      if (!key.startsWith(AUDIT_GRANT_PREFIX_)) continue;
      const id = key.slice(AUDIT_GRANT_PREFIX_.length), grant = auditGrant_(id,generation);
      if (grant) items.push({id,name:name(id),serial:grant.serial});
    }
    return {items};
  }
  const id = p.id;
  if (!validStaffBrowserId_(id)) throw Error('staff- で始まるメインブラウザの連携コードを入力してください。');
  return reviewLock_(() => {
    requireOwner();
    const grant = auditGrant_(id,generation), key = AUDIT_PENDING_PREFIX_ + id;
    if (p.operation === 'revoke') {
      if (!grant || grant.serial !== p.serial) throw Error('登録内容が変わりました。一覧を開き直してください。');
      props.deleteProperty(AUDIT_GRANT_PREFIX_+id);
      cache.remove(key);
      return {ok:true};
    }
    if (grant) throw Error('このIDはすでに許可されています。');
    const request = JSON.parse(cache.get(key) || 'null');
    if (!request) throw Error('対象の管理者画面で「サブブラウザを設定」を開き直してください。');
    if (p.operation === 'preview') return {name:name(id),serial:request.serial,code:request.serial.slice(0,8).toUpperCase()};
    if (p.operation !== 'grant' || p.serial !== request.serial) throw Error('申請が変わりました。もう一度確認してください。');
    props.setProperty(AUDIT_GRANT_PREFIX_+id,JSON.stringify({proof:request.proof,generation,serial:Utilities.getUuid()}));
    cache.remove(key);
    return {ok:true};
  });
}
function logoutAdminAuditSession(token){requireAdminAudit_(token);revokeNightSession_(token);CacheService.getScriptCache().remove('LINK_CORE_AUDIT_'+token);return {ok:true};}
function auditShortText_(value,max){return String(value||'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,max);}
function activityActor_(token){let actor=null;try{actor=JSON.parse(CacheService.getScriptCache().get('LINK_CORE_ADMIN_ACTIVITY_'+token)||'null');}catch(_){}if(!actor)return null;const name=PropertiesService.getScriptProperties().getProperty('LINK_CORE_STAFF_NAME_'+actor.identityId);actor.name=auditShortText_(name||actor.name||'管理者',40);return actor;}
function newAdminActivityActor_(context){context=context&&typeof context==='object'?context:{};const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(v);const browserId=valid(context.browserId)?context.browserId:'admin-'+Utilities.getUuid();const identityId=valid(context.identityId)?context.identityId:browserId;const name=PropertiesService.getScriptProperties().getProperty('LINK_CORE_STAFF_NAME_'+identityId)||'管理者';const actor={browserId,identityId,name:auditShortText_(name,40),sessionId:Utilities.getUuid()};return actor;}
function bindAdminActivitySession_(token,context){let existing=activityActor_(token);if(existing)return existing;const actor=newAdminActivityActor_(context);CacheService.getScriptCache().put('LINK_CORE_ADMIN_ACTIVITY_'+token,JSON.stringify(actor),SESSION_TTL_SECONDS);return actor;}
function ensureAdminActivitySheet_(){const id=PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);if(!id)throw new Error('スプレッドシートIDが未設定です。');const ss=SpreadsheetApp.openById(id);const sheet=ss.getSheetByName(ADMIN_ACTIVITY_SHEET)||ss.insertSheet(ADMIN_ACTIVITY_SHEET);if(sheet.getLastRow()===0)sheet.getRange(1,1,1,ADMIN_ACTIVITY_HEADERS.length).setValues([ADMIN_ACTIVITY_HEADERS]);return sheet;}
function appendAdminActivities_(actor,items){if(!actor||!items.length)return;const lock=resourceLock_('activity');lock.acquire(5000);try{const sheet=ensureAdminActivitySheet_();if(items.some(e=>e.id)&&sheet.getLastRow()>1){const last=sheet.getLastRow(),first=Math.max(2,last-499),seen=new Set(sheet.getRange(first,1,last-first+1,1).getValues().map(r=>String(r[0])));items=items.filter(e=>!e.id||!seen.has(e.id));}if(!items.length)return;const now=new Date();const rows=items.map(e=>[e.id||Utilities.getUuid(),now,safeCell_(actor.browserId),safeCell_(actor.name),safeCell_(e.type),safeCell_(e.action),safeCell_(e.target||''),safeCell_(e.url||''),actor.sessionId]);sheet.getRange(sheet.getLastRow()+1,1,rows.length,ADMIN_ACTIVITY_HEADERS.length).setValues(rows);}finally{lock.releaseLock();}}
function auditAdminLogin_(token,context,method){try{const actor=bindAdminActivitySession_(token,context);appendAdminActivities_(actor,[{type:'login',action:'管理者ログイン',target:method}]);}catch(error){console.error('Admin activity login record failed: '+error.message);}}
function attachAdminActivitySession(context,token){requireAdmin_(token);const actor=bindAdminActivitySession_(token,context);return {ok:true};}
function auditAdminOperation_(token,method){try{const actor=activityActor_(token)||bindAdminActivitySession_(token,{});appendAdminActivities_(actor,[{type:method==='logout'?'logout':'operation',action:method==='logout'?'管理者ログアウト':'操作要求',target:auditShortText_(method,80)}]);}catch(error){console.error('Admin activity operation record failed: '+error.message);}}
function auditSafeUrl_(value){return String(value||'').replace(/[?#].*$/,'').replace(/^(https?:\/\/)[^/@]+@/i,'$1').slice(0,1000);}
function recordAdminActivities(events,token){
 requireAdmin_(token);if(!Array.isArray(events)||events.length>30)throw new Error('操作記録の件数が不正です。');const actor=activityActor_(token);if(!actor)throw new Error('管理者の操作記録セッションが未登録です。');
 const cache=CacheService.getScriptCache(),rateKey='LINK_CORE_ACTIVITY_RATE_'+actor.sessionId+'_'+Math.floor(Date.now()/60000);const used=Number(cache.get(rateKey)||0);if(used+events.length>300)throw new Error('操作記録が多すぎます。少し待って再送してください。');
 const valid=events.map(e=>{if(!e||typeof e.id!=='string'||!/^[0-9a-f-]{36}$/i.test(e.id)||!['click','link','navigate'].includes(e.type))throw new Error('操作記録の形式が不正です。');return {id:e.id,type:e.type,target:auditShortText_(e.target,100),linkId:auditShortText_(e.linkId,200)};});
 const dedupeKey='LINK_CORE_ACTIVITY_IDS_'+actor.sessionId;let seen=[];try{seen=JSON.parse(cache.get(dedupeKey)||'[]');}catch(_){}const batchSeen=new Set(seen);const filtered=valid.filter(e=>{if(batchSeen.has(e.id))return false;batchSeen.add(e.id);return true;});let links=[];if(filtered.some(e=>e.type==='link'))links=getLinksForToken_(token,true).links;
 const rows=filtered.map(e=>{if(e.type==='link'){const link=links.find(l=>l.id===e.linkId);if(!link)return {id:e.id,type:'click',action:'リンクを開く（対象不明）',target:e.linkId};return {id:e.id,type:'link',action:'リンクを開く',target:auditShortText_(link.title,200),url:auditSafeUrl_(link.url)};}return {id:e.id,type:e.type,action:e.type==='navigate'?'画面を表示':'ボタン操作',target:e.target};});
 appendAdminActivities_(actor,rows);cache.put(dedupeKey,JSON.stringify([...batchSeen].slice(-240)),SESSION_TTL_SECONDS);cache.put(rateKey,String(used+rows.length),60);return {ok:true,saved:rows.length};
}
function getAdminActivityLogs(options,token){
 requireAdminAudit_(token);options=options||{};const cursor=options.beforeRow;if(cursor!=null&&(!Number.isSafeInteger(cursor)||cursor<2))throw new Error('読み込み位置が不正です。');const type=String(options.type||'');if(type&&!['login','logout','operation','click','link','navigate'].includes(type))throw new Error('種別が不正です。');const actor=String(options.browserId||'');if(actor&&!/^[A-Za-z0-9_-]{8,100}$/.test(actor))throw new Error('管理者ブラウザIDが不正です。');const query=auditShortText_(options.query,80).toLowerCase();const start=String(options.start||''),end=String(options.end||'');if((start&&!/^\d{4}-\d{2}-\d{2}$/.test(start))||(end&&!/^\d{4}-\d{2}-\d{2}$/.test(end))||(start&&end&&start>end))throw new Error('日付の範囲が不正です。');
 const id=PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);const sheet=SpreadsheetApp.openById(id).getSheetByName(ADMIN_ACTIVITY_SHEET);const last=sheet?sheet.getLastRow():0;if(last<2)return {logs:[],nextCursor:null,hasMore:false,total:0};const before=Math.min(cursor||last+1,last+1),first=Math.max(2,before-1000);if(before<=2)return {logs:[],nextCursor:null,hasMore:false,total:last-1};const rows=sheet.getRange(first,1,before-first,9).getValues();const logs=[];let next=null;const names=PropertiesService.getScriptProperties().getProperties();
 for(let i=rows.length-1;i>=0;i--){const row=rows[i];const day=row[1] instanceof Date?Utilities.formatDate(row[1],'Asia/Tokyo','yyyy-MM-dd'):String(row[1]).slice(0,10);if(type&&row[4]!==type||actor&&row[2]!==actor||start&&day<start||end&&day>end)continue;const item={id:String(row[0]),date:toIso_(row[1]),browserId:String(row[2]),name:adminActivityDisplayName_(String(row[2]),row[3],names),type:String(row[4]),action:String(row[5]),target:String(row[6]),url:String(row[7]),sessionId:String(row[8])};if(query&&![item.name,item.browserId,item.action,item.target,item.url].join(' ').toLowerCase().includes(query))continue;logs.push(item);if(logs.length>=100){next=first+i;break;}}
 if(next===null)next=first;return {logs,nextCursor:next>2?next:null,hasMore:next>2,total:last-1};
}
function getAdminActivityOverview(token){requireAdminAudit_(token);const id=PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY);const sheet=SpreadsheetApp.openById(id).getSheetByName(ADMIN_ACTIVITY_SHEET);const last=sheet?sheet.getLastRow():0;if(last<2)return {total:0,sample:0,admins:[],counts:{}};const first=Math.max(2,last-1999),rows=sheet.getRange(first,1,last-first+1,9).getValues(),admins={},counts={};const names=PropertiesService.getScriptProperties().getProperties();rows.forEach(r=>{const browser=String(r[2]);admins[browser]={browserId:browser,name:adminActivityDisplayName_(browser,r[3],names)};counts[String(r[4])]=(counts[String(r[4])]||0)+1;});return {total:last-1,sample:rows.length,admins:Object.keys(admins).map(k=>admins[k]),counts};}




/** Browser labels assigned only by the super administrator; original activity rows stay intact. */
function setAdminActivityNickname(browserId,nickname,token){
 requireAdminAudit_(token);
 if(typeof browserId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(browserId))throw new Error('管理者ブラウザIDが不正です。');
 const name=typeof nickname==='string'?nickname.trim():'';
 if(!name||name.length>24||/[\x00-\x1F\x7F]/.test(name))throw new Error('ニックネームは1〜24文字で入力してください。');
 PropertiesService.getScriptProperties().setProperty('LINK_CORE_AUDIT_NAME_'+browserId,name);
 return {browserId:browserId,nickname:name};
}
function adminActivityDisplayName_(browserId,fallback,names){return String(names['LINK_CORE_AUDIT_NAME_'+browserId]||fallback||'管理者');}



/** Only the existing, separately authenticated highest administrator may review broadcasts. */
function getBroadcastApprovalSession(token) {
  requireAdminAudit_(token);
  const {url, props} = supabaseChatConfig_();
  const key=props.getProperty('LINK_CORE_SUPABASE_PUBLISHABLE_KEY');
  const secret=props.getProperty('LINK_CORE_SUPABASE_JWT_SECRET');
  if(!key||!secret)throw new Error('配信承認の接続設定を確認してください。');
  const now=Math.floor(Date.now()/1000),exp=Math.min(now+120,Math.floor(cachedSessionDeadline_('AUDIT',token)/1000));
  if(exp<=now)throw Error('ログインの有効期限が切れました。');
  const encode=value=>Utilities.base64EncodeWebSafe(value).replace(/=+$/,'');
  const header=encode(JSON.stringify({alg:'HS256',typ:'JWT'}));
  const claims=encode(JSON.stringify({role:'authenticated',aud:'authenticated',sub:Utilities.getUuid(),iat:now,exp,link_core_topics:['lc-chat-public'],link_base_reviewer:true}));
  const body=header+'.'+claims;
  return {enabled:true,url,key,token:body+'.'+encode(Utilities.computeHmacSha256Signature(body,secret)),expiresAt:exp*1000};
}

/** HTML documents stay in the existing private attachment folder. */
function sendChatHtmlDocument(payload, viewerToken) {
  requireLinkViewer_(viewerToken,'publicChat');
  requireStaffSupabase_();
  const file = validateStaffAttachment_(payload);
  if (!/\.html?$/i.test(file.filename)) throw new Error('HTMLファイルを選択してください。');
  const id = payload.requestId;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('送信IDが不正です。');
  const body = '[HTML:' + id + ':' + encodeURIComponent(file.filename) + ']';
  const cache=CacheService.getScriptCache(), key='LINK_CORE_CHAT_RATE_'+viewerToken;
  const lock=resourceLock_('chat');lock.acquire(15000);
  let created=null;
  try {
    requireLinkViewer_(viewerToken,'publicChat');requireChatWritable_();
    const existing=supabaseChatRows_({kind:'eq.public',id:'eq.'+id,select:'id,body,file_size',limit:1})[0];
    if(existing){if(existing.body===body&&Number(existing.file_size)===file.size)return {ok:true,id};throw new Error('送信IDが重複しています。');}
    if(cache.get(key))throw new Error('少し待ってから送信してください。');
    created=staffAttachmentFolder_().createFile(Utilities.newBlob(file.bytes,'text/html',file.filename));
    try {
      supabaseChatRequest_('post','link_core_chat',{kind:'public',id,author:publicChatAuthor_(viewerToken),body,image:'',created_at:new Date().toISOString(),file_id:created.getId(),file_name:file.filename,file_mime:'text/html',file_size:file.size,public_visitor_browser_id:publicChatVisitorBrowser_(viewerToken)},'return=minimal');
    }catch(error){
      let saved;
      try { saved=supabaseChatRows_({kind:'eq.public',id:'eq.'+id,select:'file_id',limit:1})[0]; }
      catch(lookupError) { created=null;throw error; }
      if(!saved||saved.file_id!==created.getId())throw error;
    }
    created=null;cache.put(key,'1',3);invalidateChatCache_();return {ok:true,id};
  }catch(error){if(created){try{created.setTrashed(true);}catch(_){}}throw error;}
  finally{lock.releaseLock();}
}
function getChatHtmlDocument(messageId,viewerToken){
  requireLinkViewer_(viewerToken,'publicChat');requireStaffSupabase_();
  if(typeof messageId!=='string'||!/^[0-9a-f-]{36}$/i.test(messageId))throw new Error('メッセージIDが不正です。');
  const row=supabaseChatRows_({kind:'eq.public',id:'eq.'+messageId,select:'file_id,file_name,file_mime,file_size',limit:1})[0];
  if(!row?.file_id||row.file_mime!=='text/html'||!/\.html?$/i.test(row.file_name)||!Number.isSafeInteger(Number(row.file_size))||Number(row.file_size)<1||Number(row.file_size)>STAFF_ATTACHMENT_INLINE_MAX_BYTES)throw new Error('HTMLが見つかりません。');
  const file=DriveApp.getFileById(row.file_id);
  if(file.isTrashed()||!staffAttachmentFileIsInFolder_(file))throw new Error('HTMLを取得できません。');
  const bytes=file.getBlob().getBytes();if(bytes.length!==Number(row.file_size))throw new Error('ファイルのサイズが一致しません。');
  return {base64:Utilities.base64Encode(bytes),name:row.file_name,mime:'text/html',size:bytes.length};
}

/** Admin-only upload into a fixed GitHub music directory; never expose the credential. */
function uploadBgmMp3(base64, adminToken) {
  requireAdmin_(adminToken,null,'music');
  const limit = 24 * 1024 * 1024;
  if (typeof base64 !== 'string' || !base64 || base64.length > Math.ceil(limit / 3) * 4 || base64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error('MP3のデータが不正、または24 MiBを超えています。');
  const secret = PropertiesService.getScriptProperties().getProperty('LINK_BASE_BGM_GITHUB_TOKEN');
  if (!secret) throw new Error('GASのスクリプトプロパティ LINK_BASE_BGM_GITHUB_TOKEN が未設定です。');
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length < 4 || bytes.length > limit) throw new Error('MP3のサイズが不正です。');
  const a = bytes[0] & 255, b = bytes[1] & 255, c = bytes[2] & 255;
  if (!(a === 73 && b === 68 && c === 51) && !(a === 255 && (b & 224) === 224 && (b & 6) === 2)) throw new Error('MP3形式の音源だけを追加できます。');
  const hex = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(v => (v & 255).toString(16).padStart(2, '0')).join('');
  const path = 'audio/bgm/upload-' + hex + '.mp3';
  const url = 'https://api.github.com/repos/morigu812-svg/My-Links/contents/' + path;
  const headers = {Authorization:'Bearer ' + secret, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28'};
  const response = UrlFetchApp.fetch(url, {method:'put',headers:headers,contentType:'application/json',payload:JSON.stringify({message:'Add LINK BASE music ' + hex.slice(0,12),content:base64,branch:'main'}),muteHttpExceptions:true,followRedirects:false});
  const code = response.getResponseCode();
  if (code === 201) return {path:path,alreadyExists:false};
  if (code === 409 || code === 422) {
    const existing = UrlFetchApp.fetch(url + '?ref=main',{headers:headers,muteHttpExceptions:true,followRedirects:false});
    if (existing.getResponseCode() === 200) {
      const item = JSON.parse(existing.getContentText());
      if (item.path === path && item.size === bytes.length) return {path:path,alreadyExists:true};
    }
  }
  throw new Error('GitHubへの保存に失敗しました（HTTP ' + code + '）。トークンのContents書き込み権限、またはブランチ設定を確認してください。');
}

/** Thumbnail uploads use the same repository credential as music uploads. */
function normalizeThumbnailUrl_(value) {
  const url=cleanText_(value,2000);
  if(!url)return '';
  if(/^\.\/assets\/site-thumbnails\/[a-zA-Z0-9_-]+\.(?:webp|png|jpg|jpeg)$/.test(url))return url;
  if(!/^https:\/\/[^\s<>"'\\]+$/i.test(url)||/^https:\/\/[^/]*@/i.test(url))throw new Error('サムネイルにはHTTPSの画像URLを入力してください。');
  return url;
}
function uploadLinkThumbnail(base64, adminToken) {
  requireAdmin_(adminToken,'uploadLinkThumbnail','add|edit');
  const limit=2*1024*1024;
  if(typeof base64!=='string'||!base64||base64.length>Math.ceil(limit/3)*4||base64.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))throw new Error('画像データが不正、または2 MiBを超えています。');
  const bytes=Utilities.base64Decode(base64),b=bytes.map(v=>v&255);
  let ext='';
  if(b[0]===255&&b[1]===216&&b[2]===255)ext='jpg';
  else if([137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))ext='png';
  else if(b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80)ext='webp';
  if(!ext||bytes.length>limit)throw new Error('JPEG・PNG・WebP画像を選択してください。');
  const props=PropertiesService.getScriptProperties();
  const secret=props.getProperty('LINK_BASE_THUMBNAIL_GITHUB_TOKEN')||props.getProperty('LINK_BASE_BGM_GITHUB_TOKEN');
  if(!secret)throw new Error('画像保存用のGitHubトークンが未設定です。画像URLで追加するか、管理者が保存先を設定してください。');
  const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(v=>(v&255).toString(16).padStart(2,'0')).join('');
  const path='assets/site-thumbnails/upload-'+hash+'.'+ext;
  const url='https://api.github.com/repos/morigu812-svg/My-Links/contents/'+path;
  const headers={Authorization:'Bearer '+secret,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
  const response=UrlFetchApp.fetch(url,{method:'put',headers:headers,contentType:'application/json',payload:JSON.stringify({message:'Add link thumbnail '+hash.slice(0,12),content:base64,branch:'main'}),muteHttpExceptions:true,followRedirects:false});
  const code=response.getResponseCode();
  if(code===201)return {url:'./'+path};
  if(code===409||code===422){
    const existing=UrlFetchApp.fetch(url+'?ref=main',{headers:headers,muteHttpExceptions:true,followRedirects:false});
    if(existing.getResponseCode()===200){const item=JSON.parse(existing.getContentText());if(item.path===path&&item.size===bytes.length)return {url:'./'+path};}
  }
  throw new Error('画像の保存に失敗しました（HTTP '+code+'）。もう一度お試しください。');
}

/**
 * bcrypt.js v3.0.3 — synchronous Apps Script adapter.
 * Upstream: https://github.com/dcodeIO/bcrypt.js/tree/v3.0.3
 * Upstream cryptographic implementation is preserved; only ES-module exports
 * and the Node import are adapted. No password or credential record is here.
 * Async APIs are intentionally unavailable in Apps Script.
 */
var LINK_BASE_PASSWORD_CRYPTO_ = (function () {
  var nodeCrypto = null;
  var process;
  function setTimeout() { throw new Error('Use synchronous password verification in Apps Script.'); }
/*
 Copyright (c) 2012 Nevins Bartolomeo <nevins.bartolomeo@gmail.com>
 Copyright (c) 2012 Shane Girish <shaneGirish@gmail.com>
 Copyright (c) 2025 Daniel Wirtz <dcode@dcode.io>

 Redistribution and use in source and binary forms, with or without
 modification, are permitted provided that the following conditions
 are met:
 1. Redistributions of source code must retain the above copyright
 notice, this list of conditions and the following disclaimer.
 2. Redistributions in binary form must reproduce the above copyright
 notice, this list of conditions and the following disclaimer in the
 documentation and/or other materials provided with the distribution.
 3. The name of the author may not be used to endorse or promote products
 derived from this software without specific prior written permission.

 THIS SOFTWARE IS PROVIDED BY THE AUTHOR ``AS IS'' AND ANY EXPRESS OR
 IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES
 OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.
 IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY DIRECT, INDIRECT,
 INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT
 NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
 DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
 THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
 (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF
 THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */

// The Node.js crypto module is used as a fallback for the Web Crypto API. When
// building for the browser, inclusion of the crypto module should be disabled,
// which the package hints at in its package.json for bundlers that support it.

/**
 * The random implementation to use as a fallback.
 * @type {?function(number):!Array.<number>}
 * @inner
 */
var randomFallback = null;

/**
 * Generates cryptographically secure random bytes.
 * @function
 * @param {number} len Bytes length
 * @returns {!Array.<number>} Random bytes
 * @throws {Error} If no random implementation is available
 * @inner
 */
function randomBytes(len) {
  // Web Crypto API. Globally available in the browser and in Node.js >=23.
  try {
    return crypto.getRandomValues(new Uint8Array(len));
  } catch {}
  // Node.js crypto module for non-browser environments.
  try {
    return nodeCrypto.randomBytes(len);
  } catch {}
  // Custom fallback specified with `setRandomFallback`.
  if (!randomFallback) {
    throw Error(
      "Neither WebCryptoAPI nor a crypto module is available. Use bcrypt.setRandomFallback to set an alternative",
    );
  }
  return randomFallback(len);
}

/**
 * Sets the pseudo random number generator to use as a fallback if neither node's `crypto` module nor the Web Crypto
 *  API is available. Please note: It is highly important that the PRNG used is cryptographically secure and that it
 *  is seeded properly!
 * @param {?function(number):!Array.<number>} random Function taking the number of bytes to generate as its
 *  sole argument, returning the corresponding array of cryptographically secure random byte values.
 * @see http://nodejs.org/api/crypto.html
 * @see http://www.w3.org/TR/WebCryptoAPI/
 */
function setRandomFallback(random) {
  randomFallback = random;
}

/**
 * Synchronously generates a salt.
 * @param {number=} rounds Number of rounds to use, defaults to 10 if omitted
 * @param {number=} seed_length Not supported.
 * @returns {string} Resulting salt
 * @throws {Error} If a random fallback is required but not set
 */
function genSaltSync(rounds, seed_length) {
  rounds = rounds || GENSALT_DEFAULT_LOG2_ROUNDS;
  if (typeof rounds !== "number")
    throw Error(
      "Illegal arguments: " + typeof rounds + ", " + typeof seed_length,
    );
  if (rounds < 4) rounds = 4;
  else if (rounds > 31) rounds = 31;
  var salt = [];
  salt.push("$2b$");
  if (rounds < 10) salt.push("0");
  salt.push(rounds.toString());
  salt.push("$");
  salt.push(base64_encode(randomBytes(BCRYPT_SALT_LEN), BCRYPT_SALT_LEN)); // May throw
  return salt.join("");
}

/**
 * Asynchronously generates a salt.
 * @param {(number|function(Error, string=))=} rounds Number of rounds to use, defaults to 10 if omitted
 * @param {(number|function(Error, string=))=} seed_length Not supported.
 * @param {function(Error, string=)=} callback Callback receiving the error, if any, and the resulting salt
 * @returns {!Promise} If `callback` has been omitted
 * @throws {Error} If `callback` is present but not a function
 */
function genSalt(rounds, seed_length, callback) {
  if (typeof seed_length === "function")
    (callback = seed_length), (seed_length = undefined); // Not supported.
  if (typeof rounds === "function") (callback = rounds), (rounds = undefined);
  if (typeof rounds === "undefined") rounds = GENSALT_DEFAULT_LOG2_ROUNDS;
  else if (typeof rounds !== "number")
    throw Error("illegal arguments: " + typeof rounds);

  function _async(callback) {
    nextTick(function () {
      // Pretty thin, but salting is fast enough
      try {
        callback(null, genSaltSync(rounds));
      } catch (err) {
        callback(err);
      }
    });
  }

  if (callback) {
    if (typeof callback !== "function")
      throw Error("Illegal callback: " + typeof callback);
    _async(callback);
  } else
    return new Promise(function (resolve, reject) {
      _async(function (err, res) {
        if (err) {
          reject(err);
          return;
        }
        resolve(res);
      });
    });
}

/**
 * Synchronously generates a hash for the given password.
 * @param {string} password Password to hash
 * @param {(number|string)=} salt Salt length to generate or salt to use, default to 10
 * @returns {string} Resulting hash
 */
function hashSync(password, salt) {
  if (typeof salt === "undefined") salt = GENSALT_DEFAULT_LOG2_ROUNDS;
  if (typeof salt === "number") salt = genSaltSync(salt);
  if (typeof password !== "string" || typeof salt !== "string")
    throw Error("Illegal arguments: " + typeof password + ", " + typeof salt);
  return _hash(password, salt);
}

/**
 * Asynchronously generates a hash for the given password.
 * @param {string} password Password to hash
 * @param {number|string} salt Salt length to generate or salt to use
 * @param {function(Error, string=)=} callback Callback receiving the error, if any, and the resulting hash
 * @param {function(number)=} progressCallback Callback successively called with the percentage of rounds completed
 *  (0.0 - 1.0), maximally once per `MAX_EXECUTION_TIME = 100` ms.
 * @returns {!Promise} If `callback` has been omitted
 * @throws {Error} If `callback` is present but not a function
 */
function hash(password, salt, callback, progressCallback) {
  function _async(callback) {
    if (typeof password === "string" && typeof salt === "number")
      genSalt(salt, function (err, salt) {
        _hash(password, salt, callback, progressCallback);
      });
    else if (typeof password === "string" && typeof salt === "string")
      _hash(password, salt, callback, progressCallback);
    else
      nextTick(
        callback.bind(
          this,
          Error("Illegal arguments: " + typeof password + ", " + typeof salt),
        ),
      );
  }

  if (callback) {
    if (typeof callback !== "function")
      throw Error("Illegal callback: " + typeof callback);
    _async(callback);
  } else
    return new Promise(function (resolve, reject) {
      _async(function (err, res) {
        if (err) {
          reject(err);
          return;
        }
        resolve(res);
      });
    });
}

/**
 * Compares two strings of the same length in constant time.
 * @param {string} known Must be of the correct length
 * @param {string} unknown Must be the same length as `known`
 * @returns {boolean}
 * @inner
 */
function safeStringCompare(known, unknown) {
  var diff = known.length ^ unknown.length;
  for (var i = 0; i < known.length; ++i) {
    diff |= known.charCodeAt(i) ^ unknown.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Synchronously tests a password against a hash.
 * @param {string} password Password to compare
 * @param {string} hash Hash to test against
 * @returns {boolean} true if matching, otherwise false
 * @throws {Error} If an argument is illegal
 */
function compareSync(password, hash) {
  if (typeof password !== "string" || typeof hash !== "string")
    throw Error("Illegal arguments: " + typeof password + ", " + typeof hash);
  if (hash.length !== 60) return false;
  return safeStringCompare(
    hashSync(password, hash.substring(0, hash.length - 31)),
    hash,
  );
}

/**
 * Asynchronously tests a password against a hash.
 * @param {string} password Password to compare
 * @param {string} hashValue Hash to test against
 * @param {function(Error, boolean)=} callback Callback receiving the error, if any, otherwise the result
 * @param {function(number)=} progressCallback Callback successively called with the percentage of rounds completed
 *  (0.0 - 1.0), maximally once per `MAX_EXECUTION_TIME = 100` ms.
 * @returns {!Promise} If `callback` has been omitted
 * @throws {Error} If `callback` is present but not a function
 */
function compare(password, hashValue, callback, progressCallback) {
  function _async(callback) {
    if (typeof password !== "string" || typeof hashValue !== "string") {
      nextTick(
        callback.bind(
          this,
          Error(
            "Illegal arguments: " + typeof password + ", " + typeof hashValue,
          ),
        ),
      );
      return;
    }
    if (hashValue.length !== 60) {
      nextTick(callback.bind(this, null, false));
      return;
    }
    hash(
      password,
      hashValue.substring(0, 29),
      function (err, comp) {
        if (err) callback(err);
        else callback(null, safeStringCompare(comp, hashValue));
      },
      progressCallback,
    );
  }

  if (callback) {
    if (typeof callback !== "function")
      throw Error("Illegal callback: " + typeof callback);
    _async(callback);
  } else
    return new Promise(function (resolve, reject) {
      _async(function (err, res) {
        if (err) {
          reject(err);
          return;
        }
        resolve(res);
      });
    });
}

/**
 * Gets the number of rounds used to encrypt the specified hash.
 * @param {string} hash Hash to extract the used number of rounds from
 * @returns {number} Number of rounds used
 * @throws {Error} If `hash` is not a string
 */
function getRounds(hash) {
  if (typeof hash !== "string")
    throw Error("Illegal arguments: " + typeof hash);
  return parseInt(hash.split("$")[2], 10);
}

/**
 * Gets the salt portion from a hash. Does not validate the hash.
 * @param {string} hash Hash to extract the salt from
 * @returns {string} Extracted salt part
 * @throws {Error} If `hash` is not a string or otherwise invalid
 */
function getSalt(hash) {
  if (typeof hash !== "string")
    throw Error("Illegal arguments: " + typeof hash);
  if (hash.length !== 60)
    throw Error("Illegal hash length: " + hash.length + " != 60");
  return hash.substring(0, 29);
}

/**
 * Tests if a password will be truncated when hashed, that is its length is
 * greater than 72 bytes when converted to UTF-8.
 * @param {string} password The password to test
 * @returns {boolean} `true` if truncated, otherwise `false`
 */
function truncates(password) {
  if (typeof password !== "string")
    throw Error("Illegal arguments: " + typeof password);
  return utf8Length(password) > 72;
}

/**
 * Continues with the callback after yielding to the event loop.
 * @function
 * @param {function(...[*])} callback Callback to execute
 * @inner
 */
var nextTick =
  typeof setImmediate === "function"
    ? setImmediate
    : typeof scheduler === "object" && typeof scheduler.postTask === "function"
      ? scheduler.postTask.bind(scheduler)
      : setTimeout;

/** Calculates the byte length of a string encoded as UTF8. */
function utf8Length(string) {
  var len = 0,
    c = 0;
  for (var i = 0; i < string.length; ++i) {
    c = string.charCodeAt(i);
    if (c < 128) len += 1;
    else if (c < 2048) len += 2;
    else if (
      (c & 0xfc00) === 0xd800 &&
      (string.charCodeAt(i + 1) & 0xfc00) === 0xdc00
    ) {
      ++i;
      len += 4;
    } else len += 3;
  }
  return len;
}

/** Converts a string to an array of UTF8 bytes. */
function utf8Array(string) {
  var offset = 0,
    c1,
    c2;
  var buffer = new Array(utf8Length(string));
  for (var i = 0, k = string.length; i < k; ++i) {
    c1 = string.charCodeAt(i);
    if (c1 < 128) {
      buffer[offset++] = c1;
    } else if (c1 < 2048) {
      buffer[offset++] = (c1 >> 6) | 192;
      buffer[offset++] = (c1 & 63) | 128;
    } else if (
      (c1 & 0xfc00) === 0xd800 &&
      ((c2 = string.charCodeAt(i + 1)) & 0xfc00) === 0xdc00
    ) {
      c1 = 0x10000 + ((c1 & 0x03ff) << 10) + (c2 & 0x03ff);
      ++i;
      buffer[offset++] = (c1 >> 18) | 240;
      buffer[offset++] = ((c1 >> 12) & 63) | 128;
      buffer[offset++] = ((c1 >> 6) & 63) | 128;
      buffer[offset++] = (c1 & 63) | 128;
    } else {
      buffer[offset++] = (c1 >> 12) | 224;
      buffer[offset++] = ((c1 >> 6) & 63) | 128;
      buffer[offset++] = (c1 & 63) | 128;
    }
  }
  return buffer;
}

// A base64 implementation for the bcrypt algorithm. This is partly non-standard.

/**
 * bcrypt's own non-standard base64 dictionary.
 * @type {!Array.<string>}
 * @const
 * @inner
 **/
var BASE64_CODE =
  "./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".split("");

/**
 * @type {!Array.<number>}
 * @const
 * @inner
 **/
var BASE64_INDEX = [
  -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
  -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
  -1, -1, -1, -1, -1, -1, -1, -1, 0, 1, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63,
  -1, -1, -1, -1, -1, -1, -1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, -1, -1, -1, -1, -1, -1, 28,
  29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47,
  48, 49, 50, 51, 52, 53, -1, -1, -1, -1, -1,
];

/**
 * Encodes a byte array to base64 with up to len bytes of input.
 * @param {!Array.<number>} b Byte array
 * @param {number} len Maximum input length
 * @returns {string}
 * @inner
 */
function base64_encode(b, len) {
  var off = 0,
    rs = [],
    c1,
    c2;
  if (len <= 0 || len > b.length) throw Error("Illegal len: " + len);
  while (off < len) {
    c1 = b[off++] & 0xff;
    rs.push(BASE64_CODE[(c1 >> 2) & 0x3f]);
    c1 = (c1 & 0x03) << 4;
    if (off >= len) {
      rs.push(BASE64_CODE[c1 & 0x3f]);
      break;
    }
    c2 = b[off++] & 0xff;
    c1 |= (c2 >> 4) & 0x0f;
    rs.push(BASE64_CODE[c1 & 0x3f]);
    c1 = (c2 & 0x0f) << 2;
    if (off >= len) {
      rs.push(BASE64_CODE[c1 & 0x3f]);
      break;
    }
    c2 = b[off++] & 0xff;
    c1 |= (c2 >> 6) & 0x03;
    rs.push(BASE64_CODE[c1 & 0x3f]);
    rs.push(BASE64_CODE[c2 & 0x3f]);
  }
  return rs.join("");
}

/**
 * Decodes a base64 encoded string to up to len bytes of output.
 * @param {string} s String to decode
 * @param {number} len Maximum output length
 * @returns {!Array.<number>}
 * @inner
 */
function base64_decode(s, len) {
  var off = 0,
    slen = s.length,
    olen = 0,
    rs = [],
    c1,
    c2,
    c3,
    c4,
    o,
    code;
  if (len <= 0) throw Error("Illegal len: " + len);
  while (off < slen - 1 && olen < len) {
    code = s.charCodeAt(off++);
    c1 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
    code = s.charCodeAt(off++);
    c2 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
    if (c1 == -1 || c2 == -1) break;
    o = (c1 << 2) >>> 0;
    o |= (c2 & 0x30) >> 4;
    rs.push(String.fromCharCode(o));
    if (++olen >= len || off >= slen) break;
    code = s.charCodeAt(off++);
    c3 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
    if (c3 == -1) break;
    o = ((c2 & 0x0f) << 4) >>> 0;
    o |= (c3 & 0x3c) >> 2;
    rs.push(String.fromCharCode(o));
    if (++olen >= len || off >= slen) break;
    code = s.charCodeAt(off++);
    c4 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
    o = ((c3 & 0x03) << 6) >>> 0;
    o |= c4;
    rs.push(String.fromCharCode(o));
    ++olen;
  }
  var res = [];
  for (off = 0; off < olen; off++) res.push(rs[off].charCodeAt(0));
  return res;
}

/**
 * @type {number}
 * @const
 * @inner
 */
var BCRYPT_SALT_LEN = 16;

/**
 * @type {number}
 * @const
 * @inner
 */
var GENSALT_DEFAULT_LOG2_ROUNDS = 10;

/**
 * @type {number}
 * @const
 * @inner
 */
var BLOWFISH_NUM_ROUNDS = 16;

/**
 * @type {number}
 * @const
 * @inner
 */
var MAX_EXECUTION_TIME = 100;

/**
 * @type {Array.<number>}
 * @const
 * @inner
 */
var P_ORIG = [
  0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344, 0xa4093822, 0x299f31d0,
  0x082efa98, 0xec4e6c89, 0x452821e6, 0x38d01377, 0xbe5466cf, 0x34e90c6c,
  0xc0ac29b7, 0xc97c50dd, 0x3f84d5b5, 0xb5470917, 0x9216d5d9, 0x8979fb1b,
];

/**
 * @type {Array.<number>}
 * @const
 * @inner
 */
var S_ORIG = [
  0xd1310ba6, 0x98dfb5ac, 0x2ffd72db, 0xd01adfb7, 0xb8e1afed, 0x6a267e96,
  0xba7c9045, 0xf12c7f99, 0x24a19947, 0xb3916cf7, 0x0801f2e2, 0x858efc16,
  0x636920d8, 0x71574e69, 0xa458fea3, 0xf4933d7e, 0x0d95748f, 0x728eb658,
  0x718bcd58, 0x82154aee, 0x7b54a41d, 0xc25a59b5, 0x9c30d539, 0x2af26013,
  0xc5d1b023, 0x286085f0, 0xca417918, 0xb8db38ef, 0x8e79dcb0, 0x603a180e,
  0x6c9e0e8b, 0xb01e8a3e, 0xd71577c1, 0xbd314b27, 0x78af2fda, 0x55605c60,
  0xe65525f3, 0xaa55ab94, 0x57489862, 0x63e81440, 0x55ca396a, 0x2aab10b6,
  0xb4cc5c34, 0x1141e8ce, 0xa15486af, 0x7c72e993, 0xb3ee1411, 0x636fbc2a,
  0x2ba9c55d, 0x741831f6, 0xce5c3e16, 0x9b87931e, 0xafd6ba33, 0x6c24cf5c,
  0x7a325381, 0x28958677, 0x3b8f4898, 0x6b4bb9af, 0xc4bfe81b, 0x66282193,
  0x61d809cc, 0xfb21a991, 0x487cac60, 0x5dec8032, 0xef845d5d, 0xe98575b1,
  0xdc262302, 0xeb651b88, 0x23893e81, 0xd396acc5, 0x0f6d6ff3, 0x83f44239,
  0x2e0b4482, 0xa4842004, 0x69c8f04a, 0x9e1f9b5e, 0x21c66842, 0xf6e96c9a,
  0x670c9c61, 0xabd388f0, 0x6a51a0d2, 0xd8542f68, 0x960fa728, 0xab5133a3,
  0x6eef0b6c, 0x137a3be4, 0xba3bf050, 0x7efb2a98, 0xa1f1651d, 0x39af0176,
  0x66ca593e, 0x82430e88, 0x8cee8619, 0x456f9fb4, 0x7d84a5c3, 0x3b8b5ebe,
  0xe06f75d8, 0x85c12073, 0x401a449f, 0x56c16aa6, 0x4ed3aa62, 0x363f7706,
  0x1bfedf72, 0x429b023d, 0x37d0d724, 0xd00a1248, 0xdb0fead3, 0x49f1c09b,
  0x075372c9, 0x80991b7b, 0x25d479d8, 0xf6e8def7, 0xe3fe501a, 0xb6794c3b,
  0x976ce0bd, 0x04c006ba, 0xc1a94fb6, 0x409f60c4, 0x5e5c9ec2, 0x196a2463,
  0x68fb6faf, 0x3e6c53b5, 0x1339b2eb, 0x3b52ec6f, 0x6dfc511f, 0x9b30952c,
  0xcc814544, 0xaf5ebd09, 0xbee3d004, 0xde334afd, 0x660f2807, 0x192e4bb3,
  0xc0cba857, 0x45c8740f, 0xd20b5f39, 0xb9d3fbdb, 0x5579c0bd, 0x1a60320a,
  0xd6a100c6, 0x402c7279, 0x679f25fe, 0xfb1fa3cc, 0x8ea5e9f8, 0xdb3222f8,
  0x3c7516df, 0xfd616b15, 0x2f501ec8, 0xad0552ab, 0x323db5fa, 0xfd238760,
  0x53317b48, 0x3e00df82, 0x9e5c57bb, 0xca6f8ca0, 0x1a87562e, 0xdf1769db,
  0xd542a8f6, 0x287effc3, 0xac6732c6, 0x8c4f5573, 0x695b27b0, 0xbbca58c8,
  0xe1ffa35d, 0xb8f011a0, 0x10fa3d98, 0xfd2183b8, 0x4afcb56c, 0x2dd1d35b,
  0x9a53e479, 0xb6f84565, 0xd28e49bc, 0x4bfb9790, 0xe1ddf2da, 0xa4cb7e33,
  0x62fb1341, 0xcee4c6e8, 0xef20cada, 0x36774c01, 0xd07e9efe, 0x2bf11fb4,
  0x95dbda4d, 0xae909198, 0xeaad8e71, 0x6b93d5a0, 0xd08ed1d0, 0xafc725e0,
  0x8e3c5b2f, 0x8e7594b7, 0x8ff6e2fb, 0xf2122b64, 0x8888b812, 0x900df01c,
  0x4fad5ea0, 0x688fc31c, 0xd1cff191, 0xb3a8c1ad, 0x2f2f2218, 0xbe0e1777,
  0xea752dfe, 0x8b021fa1, 0xe5a0cc0f, 0xb56f74e8, 0x18acf3d6, 0xce89e299,
  0xb4a84fe0, 0xfd13e0b7, 0x7cc43b81, 0xd2ada8d9, 0x165fa266, 0x80957705,
  0x93cc7314, 0x211a1477, 0xe6ad2065, 0x77b5fa86, 0xc75442f5, 0xfb9d35cf,
  0xebcdaf0c, 0x7b3e89a0, 0xd6411bd3, 0xae1e7e49, 0x00250e2d, 0x2071b35e,
  0x226800bb, 0x57b8e0af, 0x2464369b, 0xf009b91e, 0x5563911d, 0x59dfa6aa,
  0x78c14389, 0xd95a537f, 0x207d5ba2, 0x02e5b9c5, 0x83260376, 0x6295cfa9,
  0x11c81968, 0x4e734a41, 0xb3472dca, 0x7b14a94a, 0x1b510052, 0x9a532915,
  0xd60f573f, 0xbc9bc6e4, 0x2b60a476, 0x81e67400, 0x08ba6fb5, 0x571be91f,
  0xf296ec6b, 0x2a0dd915, 0xb6636521, 0xe7b9f9b6, 0xff34052e, 0xc5855664,
  0x53b02d5d, 0xa99f8fa1, 0x08ba4799, 0x6e85076a, 0x4b7a70e9, 0xb5b32944,
  0xdb75092e, 0xc4192623, 0xad6ea6b0, 0x49a7df7d, 0x9cee60b8, 0x8fedb266,
  0xecaa8c71, 0x699a17ff, 0x5664526c, 0xc2b19ee1, 0x193602a5, 0x75094c29,
  0xa0591340, 0xe4183a3e, 0x3f54989a, 0x5b429d65, 0x6b8fe4d6, 0x99f73fd6,
  0xa1d29c07, 0xefe830f5, 0x4d2d38e6, 0xf0255dc1, 0x4cdd2086, 0x8470eb26,
  0x6382e9c6, 0x021ecc5e, 0x09686b3f, 0x3ebaefc9, 0x3c971814, 0x6b6a70a1,
  0x687f3584, 0x52a0e286, 0xb79c5305, 0xaa500737, 0x3e07841c, 0x7fdeae5c,
  0x8e7d44ec, 0x5716f2b8, 0xb03ada37, 0xf0500c0d, 0xf01c1f04, 0x0200b3ff,
  0xae0cf51a, 0x3cb574b2, 0x25837a58, 0xdc0921bd, 0xd19113f9, 0x7ca92ff6,
  0x94324773, 0x22f54701, 0x3ae5e581, 0x37c2dadc, 0xc8b57634, 0x9af3dda7,
  0xa9446146, 0x0fd0030e, 0xecc8c73e, 0xa4751e41, 0xe238cd99, 0x3bea0e2f,
  0x3280bba1, 0x183eb331, 0x4e548b38, 0x4f6db908, 0x6f420d03, 0xf60a04bf,
  0x2cb81290, 0x24977c79, 0x5679b072, 0xbcaf89af, 0xde9a771f, 0xd9930810,
  0xb38bae12, 0xdccf3f2e, 0x5512721f, 0x2e6b7124, 0x501adde6, 0x9f84cd87,
  0x7a584718, 0x7408da17, 0xbc9f9abc, 0xe94b7d8c, 0xec7aec3a, 0xdb851dfa,
  0x63094366, 0xc464c3d2, 0xef1c1847, 0x3215d908, 0xdd433b37, 0x24c2ba16,
  0x12a14d43, 0x2a65c451, 0x50940002, 0x133ae4dd, 0x71dff89e, 0x10314e55,
  0x81ac77d6, 0x5f11199b, 0x043556f1, 0xd7a3c76b, 0x3c11183b, 0x5924a509,
  0xf28fe6ed, 0x97f1fbfa, 0x9ebabf2c, 0x1e153c6e, 0x86e34570, 0xeae96fb1,
  0x860e5e0a, 0x5a3e2ab3, 0x771fe71c, 0x4e3d06fa, 0x2965dcb9, 0x99e71d0f,
  0x803e89d6, 0x5266c825, 0x2e4cc978, 0x9c10b36a, 0xc6150eba, 0x94e2ea78,
  0xa5fc3c53, 0x1e0a2df4, 0xf2f74ea7, 0x361d2b3d, 0x1939260f, 0x19c27960,
  0x5223a708, 0xf71312b6, 0xebadfe6e, 0xeac31f66, 0xe3bc4595, 0xa67bc883,
  0xb17f37d1, 0x018cff28, 0xc332ddef, 0xbe6c5aa5, 0x65582185, 0x68ab9802,
  0xeecea50f, 0xdb2f953b, 0x2aef7dad, 0x5b6e2f84, 0x1521b628, 0x29076170,
  0xecdd4775, 0x619f1510, 0x13cca830, 0xeb61bd96, 0x0334fe1e, 0xaa0363cf,
  0xb5735c90, 0x4c70a239, 0xd59e9e0b, 0xcbaade14, 0xeecc86bc, 0x60622ca7,
  0x9cab5cab, 0xb2f3846e, 0x648b1eaf, 0x19bdf0ca, 0xa02369b9, 0x655abb50,
  0x40685a32, 0x3c2ab4b3, 0x319ee9d5, 0xc021b8f7, 0x9b540b19, 0x875fa099,
  0x95f7997e, 0x623d7da8, 0xf837889a, 0x97e32d77, 0x11ed935f, 0x16681281,
  0x0e358829, 0xc7e61fd6, 0x96dedfa1, 0x7858ba99, 0x57f584a5, 0x1b227263,
  0x9b83c3ff, 0x1ac24696, 0xcdb30aeb, 0x532e3054, 0x8fd948e4, 0x6dbc3128,
  0x58ebf2ef, 0x34c6ffea, 0xfe28ed61, 0xee7c3c73, 0x5d4a14d9, 0xe864b7e3,
  0x42105d14, 0x203e13e0, 0x45eee2b6, 0xa3aaabea, 0xdb6c4f15, 0xfacb4fd0,
  0xc742f442, 0xef6abbb5, 0x654f3b1d, 0x41cd2105, 0xd81e799e, 0x86854dc7,
  0xe44b476a, 0x3d816250, 0xcf62a1f2, 0x5b8d2646, 0xfc8883a0, 0xc1c7b6a3,
  0x7f1524c3, 0x69cb7492, 0x47848a0b, 0x5692b285, 0x095bbf00, 0xad19489d,
  0x1462b174, 0x23820e00, 0x58428d2a, 0x0c55f5ea, 0x1dadf43e, 0x233f7061,
  0x3372f092, 0x8d937e41, 0xd65fecf1, 0x6c223bdb, 0x7cde3759, 0xcbee7460,
  0x4085f2a7, 0xce77326e, 0xa6078084, 0x19f8509e, 0xe8efd855, 0x61d99735,
  0xa969a7aa, 0xc50c06c2, 0x5a04abfc, 0x800bcadc, 0x9e447a2e, 0xc3453484,
  0xfdd56705, 0x0e1e9ec9, 0xdb73dbd3, 0x105588cd, 0x675fda79, 0xe3674340,
  0xc5c43465, 0x713e38d8, 0x3d28f89e, 0xf16dff20, 0x153e21e7, 0x8fb03d4a,
  0xe6e39f2b, 0xdb83adf7, 0xe93d5a68, 0x948140f7, 0xf64c261c, 0x94692934,
  0x411520f7, 0x7602d4f7, 0xbcf46b2e, 0xd4a20068, 0xd4082471, 0x3320f46a,
  0x43b7d4b7, 0x500061af, 0x1e39f62e, 0x97244546, 0x14214f74, 0xbf8b8840,
  0x4d95fc1d, 0x96b591af, 0x70f4ddd3, 0x66a02f45, 0xbfbc09ec, 0x03bd9785,
  0x7fac6dd0, 0x31cb8504, 0x96eb27b3, 0x55fd3941, 0xda2547e6, 0xabca0a9a,
  0x28507825, 0x530429f4, 0x0a2c86da, 0xe9b66dfb, 0x68dc1462, 0xd7486900,
  0x680ec0a4, 0x27a18dee, 0x4f3ffea2, 0xe887ad8c, 0xb58ce006, 0x7af4d6b6,
  0xaace1e7c, 0xd3375fec, 0xce78a399, 0x406b2a42, 0x20fe9e35, 0xd9f385b9,
  0xee39d7ab, 0x3b124e8b, 0x1dc9faf7, 0x4b6d1856, 0x26a36631, 0xeae397b2,
  0x3a6efa74, 0xdd5b4332, 0x6841e7f7, 0xca7820fb, 0xfb0af54e, 0xd8feb397,
  0x454056ac, 0xba489527, 0x55533a3a, 0x20838d87, 0xfe6ba9b7, 0xd096954b,
  0x55a867bc, 0xa1159a58, 0xcca92963, 0x99e1db33, 0xa62a4a56, 0x3f3125f9,
  0x5ef47e1c, 0x9029317c, 0xfdf8e802, 0x04272f70, 0x80bb155c, 0x05282ce3,
  0x95c11548, 0xe4c66d22, 0x48c1133f, 0xc70f86dc, 0x07f9c9ee, 0x41041f0f,
  0x404779a4, 0x5d886e17, 0x325f51eb, 0xd59bc0d1, 0xf2bcc18f, 0x41113564,
  0x257b7834, 0x602a9c60, 0xdff8e8a3, 0x1f636c1b, 0x0e12b4c2, 0x02e1329e,
  0xaf664fd1, 0xcad18115, 0x6b2395e0, 0x333e92e1, 0x3b240b62, 0xeebeb922,
  0x85b2a20e, 0xe6ba0d99, 0xde720c8c, 0x2da2f728, 0xd0127845, 0x95b794fd,
  0x647d0862, 0xe7ccf5f0, 0x5449a36f, 0x877d48fa, 0xc39dfd27, 0xf33e8d1e,
  0x0a476341, 0x992eff74, 0x3a6f6eab, 0xf4f8fd37, 0xa812dc60, 0xa1ebddf8,
  0x991be14c, 0xdb6e6b0d, 0xc67b5510, 0x6d672c37, 0x2765d43b, 0xdcd0e804,
  0xf1290dc7, 0xcc00ffa3, 0xb5390f92, 0x690fed0b, 0x667b9ffb, 0xcedb7d9c,
  0xa091cf0b, 0xd9155ea3, 0xbb132f88, 0x515bad24, 0x7b9479bf, 0x763bd6eb,
  0x37392eb3, 0xcc115979, 0x8026e297, 0xf42e312d, 0x6842ada7, 0xc66a2b3b,
  0x12754ccc, 0x782ef11c, 0x6a124237, 0xb79251e7, 0x06a1bbe6, 0x4bfb6350,
  0x1a6b1018, 0x11caedfa, 0x3d25bdd8, 0xe2e1c3c9, 0x44421659, 0x0a121386,
  0xd90cec6e, 0xd5abea2a, 0x64af674e, 0xda86a85f, 0xbebfe988, 0x64e4c3fe,
  0x9dbc8057, 0xf0f7c086, 0x60787bf8, 0x6003604d, 0xd1fd8346, 0xf6381fb0,
  0x7745ae04, 0xd736fccc, 0x83426b33, 0xf01eab71, 0xb0804187, 0x3c005e5f,
  0x77a057be, 0xbde8ae24, 0x55464299, 0xbf582e61, 0x4e58f48f, 0xf2ddfda2,
  0xf474ef38, 0x8789bdc2, 0x5366f9c3, 0xc8b38e74, 0xb475f255, 0x46fcd9b9,
  0x7aeb2661, 0x8b1ddf84, 0x846a0e79, 0x915f95e2, 0x466e598e, 0x20b45770,
  0x8cd55591, 0xc902de4c, 0xb90bace1, 0xbb8205d0, 0x11a86248, 0x7574a99e,
  0xb77f19b6, 0xe0a9dc09, 0x662d09a1, 0xc4324633, 0xe85a1f02, 0x09f0be8c,
  0x4a99a025, 0x1d6efe10, 0x1ab93d1d, 0x0ba5a4df, 0xa186f20f, 0x2868f169,
  0xdcb7da83, 0x573906fe, 0xa1e2ce9b, 0x4fcd7f52, 0x50115e01, 0xa70683fa,
  0xa002b5c4, 0x0de6d027, 0x9af88c27, 0x773f8641, 0xc3604c06, 0x61a806b5,
  0xf0177a28, 0xc0f586e0, 0x006058aa, 0x30dc7d62, 0x11e69ed7, 0x2338ea63,
  0x53c2dd94, 0xc2c21634, 0xbbcbee56, 0x90bcb6de, 0xebfc7da1, 0xce591d76,
  0x6f05e409, 0x4b7c0188, 0x39720a3d, 0x7c927c24, 0x86e3725f, 0x724d9db9,
  0x1ac15bb4, 0xd39eb8fc, 0xed545578, 0x08fca5b5, 0xd83d7cd3, 0x4dad0fc4,
  0x1e50ef5e, 0xb161e6f8, 0xa28514d9, 0x6c51133c, 0x6fd5c7e7, 0x56e14ec4,
  0x362abfce, 0xddc6c837, 0xd79a3234, 0x92638212, 0x670efa8e, 0x406000e0,
  0x3a39ce37, 0xd3faf5cf, 0xabc27737, 0x5ac52d1b, 0x5cb0679e, 0x4fa33742,
  0xd3822740, 0x99bc9bbe, 0xd5118e9d, 0xbf0f7315, 0xd62d1c7e, 0xc700c47b,
  0xb78c1b6b, 0x21a19045, 0xb26eb1be, 0x6a366eb4, 0x5748ab2f, 0xbc946e79,
  0xc6a376d2, 0x6549c2c8, 0x530ff8ee, 0x468dde7d, 0xd5730a1d, 0x4cd04dc6,
  0x2939bbdb, 0xa9ba4650, 0xac9526e8, 0xbe5ee304, 0xa1fad5f0, 0x6a2d519a,
  0x63ef8ce2, 0x9a86ee22, 0xc089c2b8, 0x43242ef6, 0xa51e03aa, 0x9cf2d0a4,
  0x83c061ba, 0x9be96a4d, 0x8fe51550, 0xba645bd6, 0x2826a2f9, 0xa73a3ae1,
  0x4ba99586, 0xef5562e9, 0xc72fefd3, 0xf752f7da, 0x3f046f69, 0x77fa0a59,
  0x80e4a915, 0x87b08601, 0x9b09e6ad, 0x3b3ee593, 0xe990fd5a, 0x9e34d797,
  0x2cf0b7d9, 0x022b8b51, 0x96d5ac3a, 0x017da67d, 0xd1cf3ed6, 0x7c7d2d28,
  0x1f9f25cf, 0xadf2b89b, 0x5ad6b472, 0x5a88f54c, 0xe029ac71, 0xe019a5e6,
  0x47b0acfd, 0xed93fa9b, 0xe8d3c48d, 0x283b57cc, 0xf8d56629, 0x79132e28,
  0x785f0191, 0xed756055, 0xf7960e44, 0xe3d35e8c, 0x15056dd4, 0x88f46dba,
  0x03a16125, 0x0564f0bd, 0xc3eb9e15, 0x3c9057a2, 0x97271aec, 0xa93a072a,
  0x1b3f6d9b, 0x1e6321f5, 0xf59c66fb, 0x26dcf319, 0x7533d928, 0xb155fdf5,
  0x03563482, 0x8aba3cbb, 0x28517711, 0xc20ad9f8, 0xabcc5167, 0xccad925f,
  0x4de81751, 0x3830dc8e, 0x379d5862, 0x9320f991, 0xea7a90c2, 0xfb3e7bce,
  0x5121ce64, 0x774fbe32, 0xa8b6e37e, 0xc3293d46, 0x48de5369, 0x6413e680,
  0xa2ae0810, 0xdd6db224, 0x69852dfd, 0x09072166, 0xb39a460a, 0x6445c0dd,
  0x586cdecf, 0x1c20c8ae, 0x5bbef7dd, 0x1b588d40, 0xccd2017f, 0x6bb4e3bb,
  0xdda26a7e, 0x3a59ff45, 0x3e350a44, 0xbcb4cdd5, 0x72eacea8, 0xfa6484bb,
  0x8d6612ae, 0xbf3c6f47, 0xd29be463, 0x542f5d9e, 0xaec2771b, 0xf64e6370,
  0x740e0d8d, 0xe75b1357, 0xf8721671, 0xaf537d5d, 0x4040cb08, 0x4eb4e2cc,
  0x34d2466a, 0x0115af84, 0xe1b00428, 0x95983a1d, 0x06b89fb4, 0xce6ea048,
  0x6f3f3b82, 0x3520ab82, 0x011a1d4b, 0x277227f8, 0x611560b1, 0xe7933fdc,
  0xbb3a792b, 0x344525bd, 0xa08839e1, 0x51ce794b, 0x2f32c9b7, 0xa01fbac9,
  0xe01cc87e, 0xbcc7d1f6, 0xcf0111c3, 0xa1e8aac7, 0x1a908749, 0xd44fbd9a,
  0xd0dadecb, 0xd50ada38, 0x0339c32a, 0xc6913667, 0x8df9317c, 0xe0b12b4f,
  0xf79e59b7, 0x43f5bb3a, 0xf2d519ff, 0x27d9459c, 0xbf97222c, 0x15e6fc2a,
  0x0f91fc71, 0x9b941525, 0xfae59361, 0xceb69ceb, 0xc2a86459, 0x12baa8d1,
  0xb6c1075e, 0xe3056a0c, 0x10d25065, 0xcb03a442, 0xe0ec6e0e, 0x1698db3b,
  0x4c98a0be, 0x3278e964, 0x9f1f9532, 0xe0d392df, 0xd3a0342b, 0x8971f21e,
  0x1b0a7441, 0x4ba3348c, 0xc5be7120, 0xc37632d8, 0xdf359f8d, 0x9b992f2e,
  0xe60b6f47, 0x0fe3f11d, 0xe54cda54, 0x1edad891, 0xce6279cf, 0xcd3e7e6f,
  0x1618b166, 0xfd2c1d05, 0x848fd2c5, 0xf6fb2299, 0xf523f357, 0xa6327623,
  0x93a83531, 0x56cccd02, 0xacf08162, 0x5a75ebb5, 0x6e163697, 0x88d273cc,
  0xde966292, 0x81b949d0, 0x4c50901b, 0x71c65614, 0xe6c6c7bd, 0x327a140a,
  0x45e1d006, 0xc3f27b9a, 0xc9aa53fd, 0x62a80f00, 0xbb25bfe2, 0x35bdd2f6,
  0x71126905, 0xb2040222, 0xb6cbcf7c, 0xcd769c2b, 0x53113ec0, 0x1640e3d3,
  0x38abbd60, 0x2547adf0, 0xba38209c, 0xf746ce76, 0x77afa1c5, 0x20756060,
  0x85cbfe4e, 0x8ae88dd8, 0x7aaaf9b0, 0x4cf9aa7e, 0x1948c25c, 0x02fb8a8c,
  0x01c36ae4, 0xd6ebe1f9, 0x90d4f869, 0xa65cdea0, 0x3f09252d, 0xc208e69f,
  0xb74e6132, 0xce77e25b, 0x578fdfe3, 0x3ac372e6,
];

/**
 * @type {Array.<number>}
 * @const
 * @inner
 */
var C_ORIG = [
  0x4f727068, 0x65616e42, 0x65686f6c, 0x64657253, 0x63727944, 0x6f756274,
];

/**
 * @param {Array.<number>} lr
 * @param {number} off
 * @param {Array.<number>} P
 * @param {Array.<number>} S
 * @returns {Array.<number>}
 * @inner
 */
function _encipher(lr, off, P, S) {
  // This is our bottleneck: 1714/1905 ticks / 90% - see profile.txt
  var n,
    l = lr[off],
    r = lr[off + 1];

  l ^= P[0];

  /*
    for (var i=0, k=BLOWFISH_NUM_ROUNDS-2; i<=k;)
        // Feistel substitution on left word
        n  = S[l >>> 24],
        n += S[0x100 | ((l >> 16) & 0xff)],
        n ^= S[0x200 | ((l >> 8) & 0xff)],
        n += S[0x300 | (l & 0xff)],
        r ^= n ^ P[++i],
        // Feistel substitution on right word
        n  = S[r >>> 24],
        n += S[0x100 | ((r >> 16) & 0xff)],
        n ^= S[0x200 | ((r >> 8) & 0xff)],
        n += S[0x300 | (r & 0xff)],
        l ^= n ^ P[++i];
    */

  //The following is an unrolled version of the above loop.
  //Iteration 0
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[1];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[2];
  //Iteration 1
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[3];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[4];
  //Iteration 2
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[5];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[6];
  //Iteration 3
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[7];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[8];
  //Iteration 4
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[9];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[10];
  //Iteration 5
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[11];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[12];
  //Iteration 6
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[13];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[14];
  //Iteration 7
  n = S[l >>> 24];
  n += S[0x100 | ((l >> 16) & 0xff)];
  n ^= S[0x200 | ((l >> 8) & 0xff)];
  n += S[0x300 | (l & 0xff)];
  r ^= n ^ P[15];
  n = S[r >>> 24];
  n += S[0x100 | ((r >> 16) & 0xff)];
  n ^= S[0x200 | ((r >> 8) & 0xff)];
  n += S[0x300 | (r & 0xff)];
  l ^= n ^ P[16];

  lr[off] = r ^ P[BLOWFISH_NUM_ROUNDS + 1];
  lr[off + 1] = l;
  return lr;
}

/**
 * @param {Array.<number>} data
 * @param {number} offp
 * @returns {{key: number, offp: number}}
 * @inner
 */
function _streamtoword(data, offp) {
  for (var i = 0, word = 0; i < 4; ++i)
    (word = (word << 8) | (data[offp] & 0xff)),
      (offp = (offp + 1) % data.length);
  return { key: word, offp: offp };
}

/**
 * @param {Array.<number>} key
 * @param {Array.<number>} P
 * @param {Array.<number>} S
 * @inner
 */
function _key(key, P, S) {
  var offset = 0,
    lr = [0, 0],
    plen = P.length,
    slen = S.length,
    sw;
  for (var i = 0; i < plen; i++)
    (sw = _streamtoword(key, offset)),
      (offset = sw.offp),
      (P[i] = P[i] ^ sw.key);
  for (i = 0; i < plen; i += 2)
    (lr = _encipher(lr, 0, P, S)), (P[i] = lr[0]), (P[i + 1] = lr[1]);
  for (i = 0; i < slen; i += 2)
    (lr = _encipher(lr, 0, P, S)), (S[i] = lr[0]), (S[i + 1] = lr[1]);
}

/**
 * Expensive key schedule Blowfish.
 * @param {Array.<number>} data
 * @param {Array.<number>} key
 * @param {Array.<number>} P
 * @param {Array.<number>} S
 * @inner
 */
function _ekskey(data, key, P, S) {
  var offp = 0,
    lr = [0, 0],
    plen = P.length,
    slen = S.length,
    sw;
  for (var i = 0; i < plen; i++)
    (sw = _streamtoword(key, offp)), (offp = sw.offp), (P[i] = P[i] ^ sw.key);
  offp = 0;
  for (i = 0; i < plen; i += 2)
    (sw = _streamtoword(data, offp)),
      (offp = sw.offp),
      (lr[0] ^= sw.key),
      (sw = _streamtoword(data, offp)),
      (offp = sw.offp),
      (lr[1] ^= sw.key),
      (lr = _encipher(lr, 0, P, S)),
      (P[i] = lr[0]),
      (P[i + 1] = lr[1]);
  for (i = 0; i < slen; i += 2)
    (sw = _streamtoword(data, offp)),
      (offp = sw.offp),
      (lr[0] ^= sw.key),
      (sw = _streamtoword(data, offp)),
      (offp = sw.offp),
      (lr[1] ^= sw.key),
      (lr = _encipher(lr, 0, P, S)),
      (S[i] = lr[0]),
      (S[i + 1] = lr[1]);
}

/**
 * Internaly crypts a string.
 * @param {Array.<number>} b Bytes to crypt
 * @param {Array.<number>} salt Salt bytes to use
 * @param {number} rounds Number of rounds
 * @param {function(Error, Array.<number>=)=} callback Callback receiving the error, if any, and the resulting bytes. If
 *  omitted, the operation will be performed synchronously.
 *  @param {function(number)=} progressCallback Callback called with the current progress
 * @returns {!Array.<number>|undefined} Resulting bytes if callback has been omitted, otherwise `undefined`
 * @inner
 */
function _crypt(b, salt, rounds, callback, progressCallback) {
  var cdata = C_ORIG.slice(),
    clen = cdata.length,
    err;

  // Validate
  if (rounds < 4 || rounds > 31) {
    err = Error("Illegal number of rounds (4-31): " + rounds);
    if (callback) {
      nextTick(callback.bind(this, err));
      return;
    } else throw err;
  }
  if (salt.length !== BCRYPT_SALT_LEN) {
    err = Error(
      "Illegal salt length: " + salt.length + " != " + BCRYPT_SALT_LEN,
    );
    if (callback) {
      nextTick(callback.bind(this, err));
      return;
    } else throw err;
  }
  rounds = (1 << rounds) >>> 0;

  var P,
    S,
    i = 0,
    j;

  //Use typed arrays when available - huge speedup!
  if (typeof Int32Array === "function") {
    P = new Int32Array(P_ORIG);
    S = new Int32Array(S_ORIG);
  } else {
    P = P_ORIG.slice();
    S = S_ORIG.slice();
  }

  _ekskey(salt, b, P, S);

  /**
   * Calcualtes the next round.
   * @returns {Array.<number>|undefined} Resulting array if callback has been omitted, otherwise `undefined`
   * @inner
   */
  function next() {
    if (progressCallback) progressCallback(i / rounds);
    if (i < rounds) {
      var start = Date.now();
      for (; i < rounds; ) {
        i = i + 1;
        _key(b, P, S);
        _key(salt, P, S);
        if (Date.now() - start > MAX_EXECUTION_TIME) break;
      }
    } else {
      for (i = 0; i < 64; i++)
        for (j = 0; j < clen >> 1; j++) _encipher(cdata, j << 1, P, S);
      var ret = [];
      for (i = 0; i < clen; i++)
        ret.push(((cdata[i] >> 24) & 0xff) >>> 0),
          ret.push(((cdata[i] >> 16) & 0xff) >>> 0),
          ret.push(((cdata[i] >> 8) & 0xff) >>> 0),
          ret.push((cdata[i] & 0xff) >>> 0);
      if (callback) {
        callback(null, ret);
        return;
      } else return ret;
    }
    if (callback) nextTick(next);
  }

  // Async
  if (typeof callback !== "undefined") {
    next();

    // Sync
  } else {
    var res;
    while (true) if (typeof (res = next()) !== "undefined") return res || [];
  }
}

/**
 * Internally hashes a password.
 * @param {string} password Password to hash
 * @param {?string} salt Salt to use, actually never null
 * @param {function(Error, string=)=} callback Callback receiving the error, if any, and the resulting hash. If omitted,
 *  hashing is performed synchronously.
 *  @param {function(number)=} progressCallback Callback called with the current progress
 * @returns {string|undefined} Resulting hash if callback has been omitted, otherwise `undefined`
 * @inner
 */
function _hash(password, salt, callback, progressCallback) {
  var err;
  if (typeof password !== "string" || typeof salt !== "string") {
    err = Error("Invalid string / salt: Not a string");
    if (callback) {
      nextTick(callback.bind(this, err));
      return;
    } else throw err;
  }

  // Validate the salt
  var minor, offset;
  if (salt.charAt(0) !== "$" || salt.charAt(1) !== "2") {
    err = Error("Invalid salt version: " + salt.substring(0, 2));
    if (callback) {
      nextTick(callback.bind(this, err));
      return;
    } else throw err;
  }
  if (salt.charAt(2) === "$") (minor = String.fromCharCode(0)), (offset = 3);
  else {
    minor = salt.charAt(2);
    if (
      (minor !== "a" && minor !== "b" && minor !== "y") ||
      salt.charAt(3) !== "$"
    ) {
      err = Error("Invalid salt revision: " + salt.substring(2, 4));
      if (callback) {
        nextTick(callback.bind(this, err));
        return;
      } else throw err;
    }
    offset = 4;
  }

  // Extract number of rounds
  if (salt.charAt(offset + 2) > "$") {
    err = Error("Missing salt rounds");
    if (callback) {
      nextTick(callback.bind(this, err));
      return;
    } else throw err;
  }
  var r1 = parseInt(salt.substring(offset, offset + 1), 10) * 10,
    r2 = parseInt(salt.substring(offset + 1, offset + 2), 10),
    rounds = r1 + r2,
    real_salt = salt.substring(offset + 3, offset + 25);
  password += minor >= "a" ? "\x00" : "";

  var passwordb = utf8Array(password),
    saltb = base64_decode(real_salt, BCRYPT_SALT_LEN);

  /**
   * Finishes hashing.
   * @param {Array.<number>} bytes Byte array
   * @returns {string}
   * @inner
   */
  function finish(bytes) {
    var res = [];
    res.push("$2");
    if (minor >= "a") res.push(minor);
    res.push("$");
    if (rounds < 10) res.push("0");
    res.push(rounds.toString());
    res.push("$");
    res.push(base64_encode(saltb, saltb.length));
    res.push(base64_encode(bytes, C_ORIG.length * 4 - 1));
    return res.join("");
  }

  // Sync
  if (typeof callback == "undefined")
    return finish(_crypt(passwordb, saltb, rounds));
  // Async
  else {
    _crypt(
      passwordb,
      saltb,
      rounds,
      function (err, bytes) {
        if (err) callback(err, null);
        else callback(null, finish(bytes));
      },
      progressCallback,
    );
  }
}

/**
 * Encodes a byte array to base64 with up to len bytes of input, using the custom bcrypt alphabet.
 * @function
 * @param {!Array.<number>} bytes Byte array
 * @param {number} length Maximum input length
 * @returns {string}
 */
function encodeBase64(bytes, length) {
  return base64_encode(bytes, length);
}

/**
 * Decodes a base64 encoded string to up to len bytes of output, using the custom bcrypt alphabet.
 * @function
 * @param {string} string String to decode
 * @param {number} length Maximum output length
 * @returns {!Array.<number>}
 */
function decodeBase64(string, length) {
  return base64_decode(string, length);
}

return {
  setRandomFallback,
  genSaltSync,
  genSalt,
  hashSync,
  hash,
  compareSync,
  compare,
  getRounds,
  getSalt,
  truncates,
  encodeBase64,
  decodeBase64,
};

}());



// Mini-game rankings share this web app and reuse the existing Drive records.
// Storage initialization and bot key management are editor-only private helpers.
function doPost(e) {
  return miniGamesRankingDoPost_(e);
}

const RANKING_FILE_MAP_KEY = 'MINI_GAMES_RANKING_DRIVE_FILES_V1';
const RANKING_BOT_KEY = 'MINI_GAMES_RANKING_BOT_KEY_DIGEST_V1';
const RANKING_BOT_BOARDS = /^(?:2048|pacman|garden-gnome|block-blast:|suika:|floppy2048:)/;
const RANKING_LIMIT = 50;
const RANKING_BOARDS = Object.freeze({
  '2048': 'rank_2048',
  'block-blast:classic': 'rank_block_blast_classic',
  'block-blast:gems': 'rank_block_blast_gems',
  'chess': 'rank_chess',
  'othello': 'rank_othello',
  'shogi': 'rank_shogi',
  'suika:normal': 'rank_suika_normal',
  'suika:slippery': 'rank_suika_slippery',
  'garden-gnome': 'rank_garden_gnome',
  'pacman': 'rank_pacman',
  'floppy2048:easy': 'rank_floppy2048_easy',
  'floppy2048:normal': 'rank_floppy2048_normal',
  'floppy2048:hard': 'rank_floppy2048_hard',
  'floppy2048:extreme': 'rank_floppy2048_extreme',
  'floppy-bird': 'rank_floppy_bird',
  'tetris:normal': 'rank_tetris_normal',
  'tetris:sand': 'rank_tetris_sand'
});

// スクリプトエディタで手動実行する初期設定。繰り返してもランキングは消さない。
function setupMiniGamesRanking_() {
  if (PropertiesService.getScriptProperties().getProperty(RANKING_FILE_MAP_KEY)) return;
  const lock = resourceLock_('games');
  lock.acquire(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(RANKING_FILE_MAP_KEY)) {
      console.log('初期設定済みです。既存の記録は変更していません。');
      return;
    }
    const folders = DriveApp.getFoldersByName('MINI GAMES 共通ランキング');
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('MINI GAMES 共通ランキング');
    if (folders.hasNext()) throw new Error('MINI_GAMES_RANKING_AMBIGUOUS_FOLDER');
    const files = {};
    Object.keys(RANKING_BOARDS).forEach(board => {
      const filename = RANKING_BOARDS[board] + '.json';
      const existing = folder.getFilesByName(filename);
      const file = existing.hasNext() ? existing.next() :
        folder.createFile(filename, JSON.stringify({version: 1, board, rows: []}), MimeType.PLAIN_TEXT);
      if (existing.hasNext()) throw new Error('MINI_GAMES_RANKING_AMBIGUOUS_FILE');
      files[board] = file.getId();
    });
    props.setProperty(RANKING_FILE_MAP_KEY, JSON.stringify(files));
    console.log('共通ランキングの保存先を準備しました。');
  } finally {
    lock.releaseLock();
  }
}

// Apps Script のエディタから響だけが実行。再実行すると古い専用コードは無効になる。
function issueMiniGamesBotKey_() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toLowerCase();
  PropertiesService.getScriptProperties().setProperty(RANKING_BOT_KEY, rankingBotDigest_(key));
  console.log('bot登録専用コード（他の人に渡さない）：' + key);
}

function rankingBotDigest_(key) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8));
}

function rankingBotAuthorized_(key) {
  if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) return false;
  const expected = PropertiesService.getScriptProperties().getProperty(RANKING_BOT_KEY);
  if (!expected) return false;
  const actual = rankingBotDigest_(key);
  let difference = actual.length ^ expected.length;
  for (let i = 0; i < actual.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

function miniGamesRankingDoGet_(e) {
  const query = e && e.parameter || {};
  const callback = query.callback;
  if (callback != null && (typeof callback !== 'string' || !/^[A-Za-z_$][0-9A-Za-z_$]{0,63}$/.test(callback))) {
    return rankingResponse_(rankingError_('BAD_CALLBACK', 'コールバック名が無効です。'));
  }
  try {
    const board = rankingBoardKey_(query.board);
    if (query.action !== 'list' && query.action !== 'receipt') {
      return rankingResponse_(rankingError_('BAD_ACTION', '読み込み操作が無効です。'), callback);
    }
    if (!board) return rankingResponse_(rankingError_('BAD_BOARD', 'ランキング名が無効です。'), callback);
    setupMiniGamesRanking_();
    if (query.action === 'list') {
      const standings = rankingStandings_(rankingStore_(board).data.rows, rankingId_(query.playerId));
      return rankingResponse_({ok: true, board, ...standings, personalRanking: true}, callback);
    }
    const id = rankingId_(query.id);
    if (!id) return rankingResponse_(rankingError_('BAD_ID', '送信IDが無効です。'), callback);
    const entry = rankingPublicEntry_(rankingStore_(board).data.rows.find(row => row.id === id));
    return rankingResponse_(entry ? {ok: true, board, id, found: true, entry} : {ok: true, board, id, found: false}, callback);
  } catch (error) {
    return rankingResponse_(rankingCaught_(error), callback);
  }
}

function miniGamesRankingDoPost_(e) {
  const post = e && e.postData;
  if (!post || typeof post.contents !== 'string' || post.contents.length > 2048 ||
      !/^text\/plain(?:\s*;|$)/i.test(String(post.type || ''))) {
    return rankingResponse_(rankingError_('BAD_REQUEST', '送信データが無効です。'));
  }
  let payload;
  try {
    payload = JSON.parse(post.contents);
  } catch (error) {
    return rankingResponse_(rankingError_('BAD_REQUEST', '送信データが無効です。'));
  }
  if (!payload || Array.isArray(payload) || !['submit', 'submitBot'].includes(payload.action)) {
    return rankingResponse_(rankingError_('BAD_ACTION', '送信操作が無効です。'));
  }
  const board = rankingBoardKey_(payload.board);
  const id = rankingId_(payload.id);
  const bot = payload.action === 'submitBot';
  const name = bot ? 'bot' : rankingName_(payload.name);
  const score = payload.score;
  const playerId = payload.playerId == null ? '' : rankingId_(payload.playerId);
  if (payload.playerId != null && !playerId) return rankingResponse_(rankingError_('BAD_PLAYER', 'プレイヤーIDが無効です。'));
  if (!board) return rankingResponse_(rankingError_('BAD_BOARD', 'ランキング名が無効です。'));
  if (!id) return rankingResponse_(rankingError_('BAD_ID', '送信IDが無効です。'));
  if (bot && (!RANKING_BOT_BOARDS.test(board) || !rankingBotAuthorized_(payload.key))) {
    return rankingResponse_(rankingError_('BOT_DENIED', 'bot登録専用コードが必要です。'));
  }
  if (!bot && typeof payload.name === 'string' &&
      payload.name.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().toLowerCase() === 'bot') {
    return rankingResponse_(rankingError_('BOT_RESERVED', '「bot」は管理者の自動プレイ専用です。'));
  }
  if (!name) return rankingResponse_(rankingError_('BAD_NAME', 'ニックネームは1〜24文字にしてね。'));
  if (!rankingScore_(score) || (['chess', 'othello', 'shogi'].includes(board) && (score < 0 || score > 20))) {
    return rankingResponse_(rankingError_('BAD_SCORE', 'スコアが無効です。'));
  }

  try {
    setupMiniGamesRanking_();
  } catch (error) {
    return rankingResponse_(rankingCaught_(error));
  }
  const lock = resourceLock_('games');
  try {
    if (!lock.tryLock(5000)) return rankingResponse_(rankingError_('BUSY', '混み合っています。同じ送信IDでもう一度試せます。'));
    try {
      const store = rankingStore_(board);
      const row = store.data.rows.find(row => row.id === id);
      if (row) {
        const entry = rankingPublicEntry_(row);
        if (!entry || entry.name !== name || entry.score !== score || (row.playerId || '') !== playerId) {
          return rankingResponse_(rankingError_('ID_CONFLICT', 'この送信IDは別の記録に使われています。'));
        }
        return rankingResponse_({ok: true, board, id, saved: true, duplicate: true, entry});
      }
      const entry = {name, score, createdAt: new Date().toISOString()};
      store.data.rows.push({id, playerId, ...entry});
      store.file.setContent(JSON.stringify(store.data));
      return rankingResponse_({ok: true, board, id, saved: true, duplicate: false, entry});
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return rankingResponse_(rankingCaught_(error));
  }
}

function rankingBoardKey_(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(RANKING_BOARDS, value) ? value : '';
}

function rankingId_(value) {
  if (typeof value !== 'string' || !/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(value)) return '';
  return value.toLowerCase();
}

function rankingName_(value) {
  if (typeof value !== 'string' || value.length > 80 || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(value)) return '';
  const trimmed = value.trim();
  return trimmed && Array.from(trimmed).length <= 24 ? trimmed : '';
}

function rankingScore_(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function rankingStore_(board) {
  const raw = PropertiesService.getScriptProperties().getProperty(RANKING_FILE_MAP_KEY);
  if (!raw) throw new Error('MINI_GAMES_RANKING_SETUP_REQUIRED');
  const fileId = JSON.parse(raw)[board];
  if (!fileId || typeof fileId !== 'string') throw new Error('MINI_GAMES_RANKING_STORAGE_INVALID');
  const file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) throw new Error('MINI_GAMES_RANKING_STORAGE_INVALID');
  const data = JSON.parse(file.getBlob().getDataAsString('UTF-8'));
  if (!data || data.version !== 1 || data.board !== board || !Array.isArray(data.rows)) {
    throw new Error('MINI_GAMES_RANKING_STORAGE_INVALID');
  }
  return {file, data};
}

function rankingPublicEntry_(row) {
  if (!row || !rankingId_(row.id) || !rankingScore_(row.score)) return null;
  const name = rankingName_(row.name);
  const date = new Date(row.createdAt);
  return name && typeof row.createdAt === 'string' && !isNaN(date.getTime()) ?
    {name, score: row.score, createdAt: date.toISOString()} : null;
}

function rankingStandings_(rows, playerId) {
  const best = new Map();
  const ownersByName = new Map();
  for (const row of rows) {
    const entry = rankingPublicEntry_(row);
    const owner = rankingId_(row.playerId);
    if (!entry || !owner) continue;
    if (!ownersByName.has(entry.name)) ownersByName.set(entry.name, new Set());
    ownersByName.get(entry.name).add(owner);
  }
  for (const row of rows) {
    const entry = rankingPublicEntry_(row);
    if (!entry) continue;
    let owner = rankingId_(row.playerId);
    const knownOwners = ownersByName.get(entry.name);
    if (!owner && knownOwners && knownOwners.size === 1) owner = Array.from(knownOwners)[0];
    const key = owner ? 'player:' + owner : 'legacy:' + entry.name;
    const previous = best.get(key);
    if (!previous || entry.score > previous.entry.score ||
        (entry.score === previous.entry.score && entry.createdAt < previous.entry.createdAt)) {
      best.set(key, {entry, owner});
    }
  }
  const sorted = Array.from(best.values()).sort((a, b) =>
    b.entry.score - a.entry.score || a.entry.createdAt.localeCompare(b.entry.createdAt));
  const entries = sorted.slice(0, RANKING_LIMIT).map((row, index) => ({rank:index+1, ...row.entry}));
  const ownIndex = playerId ? sorted.findIndex(row => row.owner === playerId) : -1;
  const self = ownIndex < 0 ? null : {rank:ownIndex+1, ...sorted[ownIndex].entry};
  return {entries, self};
}

function rankingList_(rows) {
  return rankingStandings_(rows, '').entries;
}

function rankingError_(error, message) {
  return {ok: false, error, message};
}

function rankingCaught_(error) {
  if (error && error.message === 'MINI_GAMES_RANKING_SETUP_REQUIRED') {
    return rankingError_('SETUP_REQUIRED', 'ランキング設定がまだ完了していません。');
  }
  if (/MINI_GAMES_RANKING_AMBIGUOUS_/.test(error && error.message || '')) {
    return rankingError_('STORAGE_AMBIGUOUS', '既存のランキング保存先が複数見つかりました。管理者に確認してください。');
  }
  return rankingError_('UNAVAILABLE', 'ランキングに接続できません。少し待ってもう一度試してね。');
}

function rankingResponse_(payload, callback) {
  // JSONP を読み込む側は、表示時に textContent を使う。ここでは JS リテラルを安全に直列化する。
  const safe = JSON.stringify(payload)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return ContentService.createTextOutput(callback ? '/**/' + callback + '(' + safe + ');' : safe)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}


/** 改善リクエスト。一般管理者は受付キーのある申請のみ閲覧、回答は最高管理者専用。 */
function improvementRequestSheet_(){
  const book=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty(SPREADSHEET_PROPERTY));
  let sheet=book.getSheetByName('AdminImprovementRequests');
  if(!sheet){sheet=book.insertSheet('AdminImprovementRequests');sheet.appendRow(['ID','受付キーハッシュ','受付日時','申請JSON','回答JSON','更新日時']);}
  return sheet;
}
function improvementKeyHash_(key){
  if(typeof key!=='string'||!/^[-a-zA-Z0-9]{32,128}$/.test(key))throw new Error('受付キーが無効です。');
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key,Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}
function improvementText_(v,max,required){
  const s=String(v??'').trim();if((required&&!s)||s.length>max)throw new Error('必須項目または文字数を確認してください。');return s;
}
function improvementRequestRows_(sheet){return sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,6).getValues():[];}
function improvementPublicRow_(r){return {id:String(r[0]),createdAt:toIso_(r[2]),request:JSON.parse(r[3]),review:JSON.parse(r[4]),updatedAt:toIso_(r[5])};}
function submitImprovementRequest(input,token){
  requireAdmin_(token,null,'requests');const hash=improvementKeyHash_(input.key);
  const request={title:improvementText_(input.title,100,true),target:improvementText_(input.target,100,true),body:improvementText_(input.body,4000,true),steps:improvementText_(input.steps,2000,false)};
  const lock=resourceLock_('requests');lock.acquire(10000);
  try{const sheet=improvementRequestSheet_(),rows=improvementRequestRows_(sheet),existing=rows.find(r=>r[1]===hash);if(existing)return improvementPublicRow_(existing);
    const now=new Date(),id=Utilities.getUuid(),review={status:'受付',assignee:'',plan:'',due:'',reason:'',alternative:'',verification:''};
    const row=[id,hash,now,JSON.stringify(request),JSON.stringify(review),now];sheet.appendRow(row);return improvementPublicRow_(row);
  }finally{lock.releaseLock();}
}
function getMyImprovementRequests(keys,token){
  requireAdmin_(token,null,'requests');if(!Array.isArray(keys)||keys.length>300)throw new Error('受付キーの形式が無効です。');
  const hashes=new Set(keys.map(improvementKeyHash_));const lock=resourceLock_('requests');lock.acquire(10000);
  try{return improvementRequestRows_(improvementRequestSheet_()).filter(r=>hashes.has(r[1])).reverse().map(improvementPublicRow_);}finally{lock.releaseLock();}
}
function getImprovementRequests(token){
  requireAdminAudit_(token);const lock=resourceLock_('requests');lock.acquire(10000);
  try{return improvementRequestRows_(improvementRequestSheet_()).reverse().map(improvementPublicRow_);}finally{lock.releaseLock();}
}
function reviewImprovementRequest(input,token){
  requireAdminAudit_(token);
  const statuses=['受付','確認中','対応予定','保留','見送り','完了'];
  if(!statuses.includes(input.status))throw new Error('対応状況を確認してください。');
  const review={status:input.status,assignee:improvementText_(input.assignee,100,false),plan:improvementText_(input.plan,4000,false),due:improvementText_(input.due,100,false),reason:improvementText_(input.reason,2000,false),alternative:improvementText_(input.alternative,2000,false),verification:improvementText_(input.verification,2000,false)};
  if(review.status==='対応予定'&&(!review.assignee||!review.plan||!review.due))throw new Error('担当・対応内容・予定を入力してください。');
  if(['保留','見送り'].includes(review.status)&&(!review.reason||!review.alternative))throw new Error('理由と代替案（ない場合はその旨）を入力してください。');
  if(review.status==='完了'&&(!review.plan||!review.verification))throw new Error('対応内容と確認結果を入力してください。');
  const lock=resourceLock_('requests');lock.acquire(10000);
  try{const sheet=improvementRequestSheet_(),rows=improvementRequestRows_(sheet),i=rows.findIndex(r=>r[0]===input.id);
    if(i<0)throw new Error('申請が見つかりません。');
    if(String(input.expectedUpdatedAt)!==toIso_(rows[i][5]))throw new Error('別の回答が保存されています。再読み込みしてください。');
    const now=new Date();sheet.getRange(i+2,5,1,2).setValues([[JSON.stringify(review),now]]);return improvementPublicRow_([ ...rows[i].slice(0,4),JSON.stringify(review),now ]);
  }finally{lock.releaseLock();}
}


/* Temporary login-screen support: no site session is granted by these methods. */
function loginSupportKey_(browser) {
  if(typeof browser!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(browser))return '';
  return 'LINK_BASE_LOGIN_SUPPORT_V1_'+browser;
}
function loginSupportInbox_(browser) {
  if(supabaseChatMode_()!=='supabase')return '';
  const rows=supabaseChatRequest_('get','link_core_visitor_chat_identity?browser_id=eq.'+encodeURIComponent(browser)+'&select=inbox&limit=1');
  const inbox=Array.isArray(rows)&&rows.length===1?rows[0].inbox:'';
  return /^dm_[0-9a-f]{64}$/.test(inbox)?inbox:'';
}
function loginSupportLoad_(key) {
  if(!key)return null;
  try {
    const state=JSON.parse(CacheService.getScriptCache().get(key)||'null');
    return state&&state.expiresAt>Date.now()&&typeof state.id==='string'&&/^dm_[0-9a-f]{64}$/.test(state.inbox)&&Array.isArray(state.messages)?state:null;
  }catch(_){return null;}
}
function loginSupportSave_(key,state) {
  const seconds=Math.min(21600,Math.ceil((state.expiresAt-Date.now())/1000));
  if(seconds<=0)throw Error('チャットの期限が切れました。');
  while(state.messages.length>40||JSON.stringify(state).length>24000)state.messages.shift();
  CacheService.getScriptCache().put(key,JSON.stringify(state),seconds);
}
function loginSupportView_(state) {
  return state?{active:true,sessionId:state.id,expiresAt:state.expiresAt,messages:state.messages}:{active:false};
}
function loginSupportAppend_(state,role,message) {
  if(typeof message!=='string'||!message.trim()||message.trim().length>500)throw Error('メッセージは1〜500文字で入力してください。');
  const now=Date.now();
  const last=state.messages.slice().reverse().find(row=>row.role===role);
  if(last&&now-last.at<1000)throw Error('少し待ってから再送してください。');
  state.messages.push({id:Utilities.getUuid(),role,text:message.trim(),at:now});
}

/* Anonymous first-visit support presence. No authenticated site session or
   normal browser identity is created; only an opaque support ID is listed. */
const LOGIN_SUPPORT_PRESENCE_KEY_='LINK_BASE_LOGIN_SUPPORT_PRESENCE_V2';
function preLoginSupportIdentity_(secret){
  if(typeof secret!=='string'||!/^[0-9a-f]{64}$/.test(secret))return null;
  const digest=prefix=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,prefix+secret,Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
  return {browser:'pre-'+digest('login-support-id-v2:'),inbox:'dm_'+digest('login-support-proof-v2:')};
}
function isPreLoginSupportId_(browser){return typeof browser==='string'&&/^pre-[0-9a-f]{64}$/.test(browser);}
function loginSupportPresence_(){
  try{
    const rows=JSON.parse(CacheService.getScriptCache().get(LOGIN_SUPPORT_PRESENCE_KEY_)||'[]');
    return Array.isArray(rows)?rows.filter(r=>r&&isPreLoginSupportId_(r.browser)&&/^dm_[0-9a-f]{64}$/.test(r.inbox)&&Number.isFinite(r.seenAt)&&r.seenAt>Date.now()-120000&&r.seenAt<=Date.now()+1000):[];
  }catch(_){return [];}
}
function registerPreLoginSupport_(identity){
  if(!identity)return;
  const cache=CacheService.getScriptCache();
  if(cache.get('LINK_BASE_LOGIN_SUPPORT_SEEN_'+identity.browser))return;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(250))return;
  try{
    const rows=loginSupportPresence_().filter(r=>r.browser!==identity.browser);
    rows.unshift({...identity,seenAt:Date.now()});
    cache.put(LOGIN_SUPPORT_PRESENCE_KEY_,JSON.stringify(rows.slice(0,150)),120);
    cache.put('LINK_BASE_LOGIN_SUPPORT_SEEN_'+identity.browser,'1',25);
  }finally{lock.releaseLock();}
}
function listPreLoginSupportBrowsers(adminToken){
  requireAdmin_(adminToken,null,'support');
  return {browsers:loginSupportPresence_().map(r=>({browserId:r.browser,lastSeen:r.seenAt}))};
}
function loginSupportStatusForBrowser_(browser,secret){
  const identity=preLoginSupportIdentity_(secret);
  if(!identity)return {active:false};
  try{registerPreLoginSupport_(identity);}catch(_){}
  let normal={active:false};
  if(!isPreLoginSupportId_(browser)&&loginSupportLoad_(loginSupportKey_(browser))){
    try{normal=visitorLoginSupport(browser,secret,'read','','');}catch(_){}
  }
  if(normal.active)return {...normal,targetBrowser:browser};
  const guest=visitorLoginSupport(identity.browser,secret,'read','','');
  return guest.active?{...guest,targetBrowser:identity.browser}:{active:false};
}

function adminLoginSupport(browser,action,message,expectedSession,adminToken) {
  requireAdmin_(adminToken,action==='read'?undefined:'adminLoginSupport','support');
  const key=loginSupportKey_(browser);
  if(!key||!['read','start','send','close'].includes(action))throw Error('操作またはブラウザIDが不正です。');
  if(action==='read')return loginSupportView_(loginSupportLoad_(key));
  const preLogin=isPreLoginSupportId_(browser);
  const registeredInbox=action==='start'&&!preLogin?loginSupportInbox_(browser):'';
  const lock=resourceLock_('support');lock.acquire(10000);
  try {
    let state=loginSupportLoad_(key);
    requireAdmin_(adminToken,null,'support');
    if(action==='start'){
      if(preLogin&&state)return loginSupportView_(state);
      const inbox=preLogin?(loginSupportPresence_().find(r=>r.browser===browser)?.inbox||''):registeredInbox;
      if(!inbox)throw Error('対象のブラウザを確認できません。ログイン画面を開いてから、接続中の一覧を更新してください。');
      if(state&&state.inbox===inbox)return loginSupportView_(state);
      state={id:Utilities.getUuid(),inbox,expiresAt:Date.now()+21600000,messages:[]};
      loginSupportSave_(key,state);return loginSupportView_(state);
    }
    if(!state||state.id!==expectedSession)throw Error('チャットの状態が変わりました。再確認してください。');
    if(action==='close'){CacheService.getScriptCache().remove(key);return {active:false};}
    loginSupportAppend_(state,'admin',message);loginSupportSave_(key,state);return loginSupportView_(state);
  }finally{lock.releaseLock();}
}
function visitorLoginSupport(browser,secret,action,message,expectedSession) {
  const key=loginSupportKey_(browser),state=loginSupportLoad_(key);
  if(!state||!['read','send'].includes(action))return {active:false};
  // A public support ID cannot substitute for the secret.
  const preLogin=isPreLoginSupportId_(browser),identity=preLogin?preLoginSupportIdentity_(secret):null;
  if(preLogin&&identity?.browser!==browser)return {active:false};
  const inbox=preLogin?identity?.inbox:privateChatBrowserId_(secret);
  if(!inbox||inbox!==state.inbox)return {active:false};
  if(!preLogin&&loginSupportInbox_(browser)!==inbox)return {active:false};
  if(action==='read'){
    const latest=loginSupportLoad_(key);
    return latest&&latest.id===state.id?loginSupportView_(latest):{active:false};
  }
  const lock=resourceLock_('support');lock.acquire(10000);
  try {
    const latest=loginSupportLoad_(key);
    if(!latest||latest.id!==state.id||latest.id!==expectedSession||latest.inbox!==inbox)return {active:false};
    loginSupportAppend_(latest,'visitor',message);loginSupportSave_(key,latest);return loginSupportView_(latest);
  }finally{lock.releaseLock();}
}

// Dedicated storage keeps restricted messages out of Supabase's shared direct
// inbox, realtime topics, push queue and regular administrator exports.
const REVIEW_ROOM_ = 'LB_REVIEW_ROOM_';
const REVIEW_DEVICE_ = 'LB_REVIEW_DEVICE';
function reviewRoom_(peer) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty(REVIEW_ROOM_ + peer) || 'null');
}
function reviewDevice_(secret) {
  const digest = privateChatBrowserId_(secret);
  if (!digest) throw Error('端末の登録を確認してください。');
  return privateChatBrowserId_(adminAuditCredentialGeneration_({hash:null,legacy:digest + auditGeneration_()}));
}
function reviewLock_(work) {
  const lock = resourceLock_('chat');
  lock.acquire(10000);
  try { return work(); } finally { lock.releaseLock(); }
}
function reviewSheet_(room, create) {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('LB_REVIEW_BOOK');
  if (!id && create) {
    id = SpreadsheetApp.create('LINK BASE 最高管理者専用').getId();
    props.setProperty('LB_REVIEW_BOOK', id);
  }
  if (!id) throw Error('保存先を確認してください。');
  const book = SpreadsheetApp.openById(id);
  let sheet = book.getSheetByName(room.sheet);
  if (!sheet && create) {
    sheet = book.insertSheet(room.sheet);
    sheet.appendRow(['ID','送信日時','送信者','本文(JSON)','返信先','既読']);
    SpreadsheetApp.flush();
  }
  if (!sheet) throw Error('会話を読み込めません。');
  return sheet;
}
function reviewAdmin(p, token) {
  if (requireAdminAudit_(token)) throw Error('シークレットチャットには最高管理者の専用ログインが必要です。');
  const props = PropertiesService.getScriptProperties();
  const proof = reviewDevice_(p.device);
  const registered = () => proof === props.getProperty(REVIEW_DEVICE_);
  if (p.operation === 'status') return {registered:registered()};
  if (p.operation === 'register') {
    const rate = getAuthRateState_('ADMIN');
    checkAuthRateLimit_(rate);
    const credential = readAdminAuditCredential_(props);
    if (!verifyAdminAuditPassword_(p.password,credential)) {
      recordAuthFailure_(rate,'AUDIT');
      throw Error('最高管理者パスワードを確認してください。');
    }
    clearAuthFailures_(rate);
    return reviewLock_(() => {
      requireAdminAudit_(token);
      props.setProperty(REVIEW_DEVICE_,proof);
      return {registered:true};
    });
  }
  if (!registered()) throw Error('最高管理者のブラウザ登録が解除されました。');
  if (p.operation === 'unregister') return reviewLock_(() => {
    if (registered()) props.deleteProperty(REVIEW_DEVICE_);
    return {registered:false};
  });
  if (p.operation === 'list' || p.operation === 'notice') {
    const settings = props.getProperties();
    const rooms = Object.keys(settings).filter(k=>k.startsWith(REVIEW_ROOM_)).map(k=>{
      const r=JSON.parse(settings[k]);
      return {peer:k.slice(REVIEW_ROOM_.length),active:r.active,unread:r.unread,updated:r.updated};
    });
    if (p.operation === 'notice') return {unread:rooms.reduce((n,r)=>n+r.unread,0)};
    const people = visitorDirectoryData_({separateDevices:true}).logs.map(v=>({peer:v.browserId,name:v.browserName||v.nickname||'',school:v.school}));
    return {rooms,people};
  }
  const peer = p.peer;
  if (typeof peer!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(peer)) throw Error('利用者を選んでください。');
  if (p.operation === 'toggle') return reviewLock_(()=>{
    if (!registered()) throw Error('端末を確認してください。');
    let room = reviewRoom_(peer);
    if (typeof p.enabled!=='boolean'||(room?.route||'')!==p.route) throw Error('設定を再読み込みしてください。');
    if (p.enabled && !loginSupportInbox_(peer)) throw Error('個人トークの利用登録がありません。');
    if (!room) {
      room = {sheet:Utilities.getUuid(),unread:0,updated:0};
      reviewSheet_(room,true);
    }
    room.active = p.enabled;
    room.route = Utilities.getUuid();
    const identity = props.getProperty('LINK_CORE_VISITOR_DM_VERSION_'+peer)||'initial';
    if (p.enabled && room.identity && room.identity!==identity) {
      room.sheet=Utilities.getUuid();
      room.unread=0;
      room.updated=0;
      reviewSheet_(room,true);
    }
    if (p.enabled) room.identity = identity;
    props.setProperty(REVIEW_ROOM_+peer,JSON.stringify(room));
    return {ok:true};
  });
  return reviewConversation_(peer,p,true,token,registered);
}
function reviewConversation_(peer,p,admin,token,registered) {
  const props=PropertiesService.getScriptProperties();
  const work=()=>{
    const room=reviewRoom_(peer);
    if (admin) {
      requireAdminAudit_(token);
      if (!registered()) throw Error('登録が解除されました。');
      if (!room && p.operation==='read') return {active:false,route:'',messages:[]};
    } else if (!room?.active || !visitorDmSessionCurrent_(peer,token) ||
        room.identity!==(props.getProperty('LINK_CORE_VISITOR_DM_VERSION_'+peer)||'initial')) {
      throw Error('送信先を確認できません。最高管理者に再設定を依頼してください。');
    }
    if (!room) throw Error('会話がありません。');
    if (p.operation==='presence') return {online:false};
    if (!['send','read','markRead'].includes(p.operation)) throw Error('この会話ではテキストのみ送信できます。');
    if (p.operation==='send' && (!room.active || p.route!==room.route || p.upload_id))
      throw Error('送信先が変わりました。会話を開き直してください。');
    const sheet=reviewSheet_(room,false);
    const last=sheet.getLastRow();
    const role=admin?'audit':'visitor';
    const valid=id=>typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
    const rowFor=id=>{
      if (!valid(id)||last<2) return 0;
      const match=sheet.getRange(2,1,last-1,1).createTextFinder(id).matchEntireCell(true).findNext();
      return match?match.getRow():0;
    };
    if (p.operation==='send') {
      const body=typeof p.message==='string'?p.message.trim():'';
      if (!valid(p.message_id)||!body||body.length>1000) throw Error('本文は1〜1000文字で入力してください。');
      if (rowFor(p.message_id)) return {ok:true};
      if (p.reply_to!=null&&!rowFor(p.reply_to)) throw Error('返信先を確認してください。');
      const cache=CacheService.getScriptCache(),key='LINK_CORE_DM_RATE_'+token;
      if (cache.get(key)) throw Error('少し待ってから再送してください。');
      cache.put(key,'1',2);
      room.updated=Date.now();
      sheet.appendRow([p.message_id,room.updated,role,JSON.stringify(body),p.reply_to||'',false]);
      SpreadsheetApp.flush();
      if (!admin) room.unread++;
      props.setProperty(REVIEW_ROOM_+peer,JSON.stringify(room));
      return {ok:true};
    }
    if (p.operation==='markRead') {
      if (!Array.isArray(p.message_ids)||p.message_ids.length>100) throw Error('既読対象を確認してください。');
      const ids=[];
      for (const id of new Set(p.message_ids)) {
        const row=rowFor(id);
        if (!row) continue;
        const values=sheet.getRange(row,3,1,4).getValues()[0];
        if (values[0]===role) continue;
        ids.push(id);
        if (!values[3]) {
          sheet.getRange(row,6).setValue(true);
          if (admin) room.unread=Math.max(0,room.unread-1);
        }
      }
      SpreadsheetApp.flush();
      if (admin) props.setProperty(REVIEW_ROOM_+peer,JSON.stringify(room));
      return {ok:true,ids};
    }
    const end=Number.isSafeInteger(p.before_cursor)?Math.min(last,p.before_cursor-1):last;
    const start=Math.max(2,end-99);
    const rows=end>=start?sheet.getRange(start,1,end-start+1,6).getValues():[];
    const messages=rows.map(([id,time,sender,body,reply,read])=>{
      const own=sender===role;
      return p.summary?{id,own}:{id,own,message:JSON.parse(body),createdAt:new Date(time).toISOString(),
        replyTo:reply||null,readByPeer:own&&!!read,readByMe:!own&&!!read};
    });
    return {active:room.active,restricted:true,route:room.route,messages,nextCursor:start>2?start:null,replyRequired:false};
  };
  return ['send','markRead'].includes(p.operation)?reviewLock_(work):work();
}

// Public HTML only. Never forward browser credentials, headers or the admin token.
function fetchPublicHtml(url,adminToken) {
  requireAdmin_(adminToken);
  const page=htmlSourceUrl_(url);
  reservePublicFetch_('HTML',deskMemberId_(adminToken)||adminToken,1);
  return readPublicHtml_(page);
}

// Keep both counters atomic, including redirect batches. No network I/O
// or admin lookup runs inside the short cache read/modify/write section.
function reservePublicFetch_(kind,member,count) {
  const cache=CacheService.getScriptCache(),lock=LockService.getScriptLock();
  const html=kind==='HTML';
  if(!lock.tryLock(3000))throw Error('取得処理が集中しています。少し待ってお試しください。');
  try {
    const key='LB_'+kind+'_'+Math.floor(Date.now()/60000),user=key+'_'+member;
    const values=cache.getAll([key,user]);
    const total=Number(values[key]||0)+count,used=Number(values[user]||0)+count;
    if(total>(html?60:180)||used>(html?12:48))
      throw Error(html?'HTML取得が集中しています。1分後に再度お試しください。':'CSSの取得が集中しています。');
    cache.putAll({[key]:String(total),[user]:String(used)},65);
  } finally {lock.releaseLock();}
}

function htmlSourceUrl_(value) {
  const invalid=()=>{throw Error('公開サイトのHTTPS URLを指定してください。');};
  if(typeof value!=='string'||value.length>2048||/[\s\\\x00-\x1f\x7f]/.test(value))invalid();
  const m=/^https:\/\/([a-z0-9.-]+)(?::443)?([/?][^#]*)?(?:#.*)?$/i.exec(value);
  if(!m)invalid();
  const host=m[1].toLowerCase(),labels=host.split('.');
  if(host.length>253||labels.length<2||labels.some(x=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))||
     !/^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(labels.pop())||
     /\.(?:local|localhost|internal|intranet|arpa|invalid|test|onion|lan|home|corp|localdomain)$/.test(host))invalid();
  const path=m[2]||'/';
  return {host,url:'https://'+host+(path[0]==='?'?'/':'')+path};
}

function readPublicHtml_(page) {
  const seen=new Set();
  for(let step=0;step<=4;step++){
    if(seen.has(page.url))break;
    seen.add(page.url);
    let res;
    try{
      res=UrlFetchApp.fetch(page.url,{method:'get',followRedirects:false,validateHttpsCertificates:true,
        muteHttpExceptions:true,headers:{Accept:'text/html,application/xhtml+xml,text/plain;q=0.8'}});
    }catch(e){throw Error('GASからサイトに接続できませんでした。');}
    const status=res.getResponseCode(),headers=res.getHeaders();
    const header=name=>String(headers[Object.keys(headers).find(k=>k.toLowerCase()===name)]||'');
    if([301,302,303,307,308].includes(status)){
      let next=header('location').trim();
      if(!next)throw Error('転送先がありません。');
      const base=page.url.split('?')[0];
      if(next.startsWith('//'))next='https:'+next;
      else if(next.startsWith('/'))next='https://'+page.host+next;
      else if(next.startsWith('?'))next=base+next;
      else if(!/^[a-z][a-z0-9+.-]*:/i.test(next))next=base.slice(0,base.lastIndexOf('/')+1)+next;
      page=htmlSourceUrl_(next);
      continue;
    }
    if(status<200||status>=300)throw Error('取得先が HTTP '+status+' を返しました。');
    const type=header('content-type');
    const mime=type.split(';')[0].trim().toLowerCase();
    if(!/^(?:text\/[a-z0-9.+_-]+|application\/(?:[a-z0-9._-]+\+(?:json|xml)|json|xml|(?:x-)?(?:javascript|ecmascript|typescript|yaml|toml|ndjson|python|ruby|php|sh|sql|graphql|httpd-php|tex|latex|markdown|jsonlines)|manifest\+json)|image\/svg\+xml)$/.test(mime))
      throw Error('HTML形式またはテキスト形式のページを指定してください。');
    const bytes=res.getContent();
    const a=bytes[0]&255,b=bytes[1]&255,c=bytes[2]&255;
    const bom=a===255&&b===254?'UTF-16LE':a===254&&b===255?'UTF-16BE':a===239&&b===187&&c===191?'UTF-8':'';
    let html=res.getContentText();
    const declared=/charset\s*=\s*["']?([a-z0-9._-]+)/i.exec(type);
    const meta=/^(text\/html|application\/xhtml\+xml|.*xml)$/.test(mime)&&
      /(?:<meta\b[^>]*?charset|<\?xml\b[^>]*?encoding)\s*=\s*["']?([a-z0-9._-]+)/i.exec(html.slice(0,2048));
    const charset=bom||(declared&&declared[1])||(meta&&meta[1]);
    if(charset&&!/^utf-?8$/i.test(charset)){
      try{html=res.getContentText(charset);}catch(e){}
    }
    html=html.replace(/^\uFEFF/,'');
    if(!html.trim())throw Error('HTMLが空です。');
    if(html.indexOf('\x00')!==-1)throw Error('バイナリファイルは表示できません。');
    return {host:page.host,base:page.url.split('?')[0],html,mime};
  }
  throw Error('ページの転送が多すぎます。最終ページのURLを指定してください。');
}

// Only public stylesheets. Do not forward credentials or follow unchecked redirects.
function fetchPublicCss(urls,adminToken) {
  requireAdmin_(adminToken);
  if(!Array.isArray(urls)||!urls.length||urls.length>12)throw Error('CSSは一度に12件までです。');
  return readPublicStyles_(urls,deskMemberId_(adminToken)||adminToken);
}

function readPublicStyles_(urls,member) {
  let batch=urls.map((url,index)=>({index,url:htmlSourceUrl_(url).url}));
  const result=urls.map(()=>null);
  for(let round=0;round<3&&batch.length;round++){
    reservePublicFetch_('CSS',member,batch.length);
    const responses=UrlFetchApp.fetchAll(batch.map(({url})=>({
      url,method:'get',headers:{Accept:'text/css'},validateHttpsCertificates:true,
      followRedirects:false,muteHttpExceptions:true
    })));
    const next=[];
    responses.forEach((res,i)=>{
      try{
        const {url,index}=batch[i],status=res.getResponseCode(),headers=res.getHeaders();
        const header=name=>String(headers[Object.keys(headers).find(k=>k.toLowerCase()===name)]||'');
        if([301,302,303,307,308].includes(status)){
          let dest=header('location').trim();
          if(!dest)return;
          const base=url.split('?')[0];
          if(dest.startsWith('//'))dest='https:'+dest;
          else if(dest.startsWith('/'))dest='https://'+htmlSourceUrl_(url).host+dest;
          else if(dest.startsWith('?'))dest=base+dest;
          else if(!/^[a-z][a-z0-9+.-]*:/i.test(dest))dest=base.slice(0,base.lastIndexOf('/')+1)+dest;
          next.push({index,url:htmlSourceUrl_(dest).url});
          return;
        }
        const type=header('content-type');
        if(status!==200||!/^text\/css(?:\s*;|$)/i.test(type))return;
        const charset=/charset\s*=\s*["']?([a-z0-9._-]+)/i.exec(type);
        const css=charset?res.getContentText(charset[1]):res.getContentText();
        result[index]={base:url.split('?')[0],css};
      }catch(e){/* Keep the other stylesheets if one is invalid. */}
    });
    batch=next;
  }
  return result;
}

// Public, login-free reader for the static Browser. No account, cookie or admin RPC.
function browserPublicBridge_() {
  return HtmlService.createHtmlOutput(`<!doctype html><meta charset="utf-8"><script>
  (()=>{
    const origin='https://kazubrowser.onrender.com';
    const send=data=>window.top.postMessage(data,origin);
    window.addEventListener('message',event=>{
      if(event.origin!==origin||event.source!==window.top)return;
      const {type,id,kind,value}=event.data||{};
      if(type!=='BROWSER_PUBLIC_READ'||typeof id!=='string'||id.length>40||
         (kind!=='html'&&kind!=='css'))return;
      const reply=data=>send({type:'BROWSER_PUBLIC_REPLY',id,...data});
      google.script.run.withSuccessHandler(result=>reply({result}))
        .withFailureHandler(error=>reply({error:error.message||'取得できませんでした。'}))
        .browserPublicRead(kind,value);
    });
    send({type:'BROWSER_PUBLIC_READY'});
  })();
  </script>`).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// All anonymous requests share a single member budget. Never accept a caller's
// member identifier, method name, cookies, headers or authenticated session.
function browserPublicRead(kind,value) {
  const member='static_browser_v1';
  if(kind==='html'){
    const page=htmlSourceUrl_(value);
    reservePublicFetch_('HTML',member,1);
    return readPublicHtml_(page);
  }
  if(kind==='css'&&Array.isArray(value)&&value.length>0&&value.length<=3){
    return readPublicStyles_(value,member);
  }
  throw Error('取得対象が不正です。');
}
