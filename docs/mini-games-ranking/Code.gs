// MINI GAMES 共通ランキング。https://script.google.com/ で作る単独の Apps Script に貼り付ける。
// 記録はマイドライブに新規作成するフォルダ内のJSONに保存。シートは使いません。
// 最初の1回だけ setupMiniGamesRanking を実行してから、ウェブアプリとしてデプロイ。
// 生のメールアドレス／パスワード／端末識別子は収集しない。公開するのは送信したニックネームと記録。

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
function setupMiniGamesRanking() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(RANKING_FILE_MAP_KEY)) {
      console.log('初期設定済みです。既存の記録は変更していません。');
      return;
    }
    const folder = DriveApp.createFolder('MINI GAMES 共通ランキング');
    const files = {};
    Object.keys(RANKING_BOARDS).forEach(board => {
      const filename = RANKING_BOARDS[board] + '.json';
      files[board] = folder.createFile(filename, JSON.stringify({version: 1, board, rows: []}), MimeType.PLAIN_TEXT).getId();
    });
    props.setProperty(RANKING_FILE_MAP_KEY, JSON.stringify(files));
    console.log('初期設定完了。マイドライブに記録用フォルダを作りました。');
  } finally {
    lock.releaseLock();
  }
}

// Apps Script のエディタから響だけが実行。再実行すると古い専用コードは無効になる。
function issueMiniGamesBotKey() {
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

function doGet(e) {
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

function doPost(e) {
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

  const lock = LockService.getScriptLock();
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
