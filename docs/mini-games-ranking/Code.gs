// MINI GAMES 共通ランキング。新しい Google スプレッドシートの Apps Script に貼り付ける。
// 最初の1回だけ setupMiniGamesRanking を実行してから、ウェブアプリとしてデプロイ。
// 生のメールアドレス／パスワード／端末識別子は収集しない。公開するのは送信したニックネームと記録。

const RANKING_BOOK_KEY = 'MINI_GAMES_RANKING_SPREADSHEET_ID_V1';
const RANKING_BOT_KEY = 'MINI_GAMES_RANKING_BOT_KEY_DIGEST_V1';
const RANKING_BOT_BOARDS = /^(?:2048|pacman|garden-gnome|block-blast:|suika:|floppy2048:)/;
const RANKING_HEADER = Object.freeze(['送信ID', 'ニックネーム（JSON）', '記録', '受付日時']);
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
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('ランキング用スプレッドシートの「拡張機能 → Apps Script」から実行してね。');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    const previous = props.getProperty(RANKING_BOOK_KEY);
    if (previous && previous !== book.getId()) {
      throw new Error('別のランキング用スプレッドシートが設定済みです。既存データを守るため変更していません。');
    }
    Object.values(RANKING_BOARDS).forEach(sheetName => {
      const sheet = book.getSheetByName(sheetName) || book.insertSheet(sheetName);
      if (!sheet.getLastRow()) {
        sheet.getRange(1, 1, 1, RANKING_HEADER.length).setValues([RANKING_HEADER.slice()]);
        sheet.setFrozenRows(1);
      } else {
        const actual = sheet.getRange(1, 1, 1, RANKING_HEADER.length).getValues()[0];
        if (!RANKING_HEADER.every((value, i) => actual[i] === value)) {
          throw new Error('「' + sheetName + '」は別のデータに使われています。既存データは変更していません。');
        }
      }
    });
    SpreadsheetApp.flush();
    props.setProperty(RANKING_BOOK_KEY, book.getId());
    console.log('ランキングの初期設定は完了。ウェブアプリとしてデプロイできます。');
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
      return rankingResponse_({ok: true, board, entries: rankingList_(rankingSheet_(board))}, callback);
    }
    const id = rankingId_(query.id);
    if (!id) return rankingResponse_(rankingError_('BAD_ID', '送信IDが無効です。'), callback);
    const sheet = rankingSheet_(board);
    const row = rankingFind_(sheet, id);
    const entry = row ? rankingRead_(sheet.getRange(row, 1, 1, 4).getValues()[0]) : null;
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
  if (!rankingScore_(score) || (['chess', 'othello', 'shogi'].includes(board) && (score < 1 || score > 20))) {
    return rankingResponse_(rankingError_('BAD_SCORE', 'スコアが無効です。'));
  }

  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(5000)) return rankingResponse_(rankingError_('BUSY', '混み合っています。同じ送信IDでもう一度試せます。'));
    try {
      const sheet = rankingSheet_(board);
      const row = rankingFind_(sheet, id);
      if (row) {
        const entry = rankingRead_(sheet.getRange(row, 1, 1, 4).getValues()[0]);
        if (!entry || entry.name !== name || entry.score !== score) {
          return rankingResponse_(rankingError_('ID_CONFLICT', 'この送信IDは別の記録に使われています。'));
        }
        return rankingResponse_({ok: true, board, id, saved: true, duplicate: true, entry});
      }
      const now = new Date();
      // ID／名前／スコアに固定の先頭文字を付けて数値の丸めと数式解釈を防ぐ。
      sheet.appendRow(['id:' + id, JSON.stringify(name), 's:' + score, now]);
      SpreadsheetApp.flush();
      return rankingResponse_({ok: true, board, id, saved: true, duplicate: false, entry: {name, score, createdAt: now.toISOString()}});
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

function rankingSheet_(board) {
  const bookId = PropertiesService.getScriptProperties().getProperty(RANKING_BOOK_KEY);
  if (!bookId) throw new Error('MINI_GAMES_RANKING_SETUP_REQUIRED');
  const sheet = SpreadsheetApp.openById(bookId).getSheetByName(RANKING_BOARDS[board]);
  if (!sheet) throw new Error('MINI_GAMES_RANKING_SETUP_REQUIRED');
  return sheet;
}

function rankingFind_(sheet, id) {
  const count = sheet.getLastRow() - 1;
  if (count < 1) return 0;
  const match = sheet.getRange(2, 1, count, 1).createTextFinder('id:' + id)
    .matchEntireCell(true).matchCase(true).useRegularExpression(false).findNext();
  return match ? match.getRow() : 0;
}

function rankingRead_(row) {
  if (typeof row[0] !== 'string' || !row[0].startsWith('id:') || !rankingId_(row[0].slice(3))) return null;
  if (typeof row[2] !== 'string' || !/^s:[0-9]+$/.test(row[2])) return null;
  const score = Number(row[2].slice(2));
  if (!rankingScore_(score)) return null;
  try {
    const name = rankingName_(JSON.parse(row[1]));
    const date = new Date(row[3]);
    return name && !isNaN(date.getTime()) ? {name, score, createdAt: date.toISOString()} : null;
  } catch (error) {
    return null;
  }
}

function rankingList_(sheet) {
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, 4).getValues().map(rankingRead_).filter(Boolean)
    .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt))
    .slice(0, RANKING_LIMIT)
    .map((entry, index) => ({rank: index + 1, name: entry.name, score: entry.score, createdAt: entry.createdAt}));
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
