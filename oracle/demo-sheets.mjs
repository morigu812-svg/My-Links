import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const scope = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const range = 'DemoItems!A1:C21';
const header = ['id', 'title', 'category'];
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function validateCredentials(account) {
  if (!account || account.type !== 'service_account' ||
      !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.gserviceaccount\.com$/.test(account.client_email || '') ||
      typeof account.private_key !== 'string') throw Error('Invalid demo service account');
  let key;
  try { key = createPrivateKey(account.private_key); } catch { throw Error('Invalid demo service account key'); }
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails?.modulusLength < 2048) throw Error('Invalid demo RSA key');
  return { email: account.client_email, key };
}

export function parseDemoRows(data) {
  const rows = data?.values;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 21 ||
      !Array.isArray(rows[0]) || rows[0].length !== 3 ||
      !header.every((name, i) => rows[0][i] === name)) throw Error('Invalid demo sheet header');
  const items = [];
  const ids = new Set();
  for (const row of rows.slice(1)) {
    if (!Array.isArray(row) || row.length > 3 || row.some(v => typeof v !== 'string')) throw Error('Invalid demo row');
    if (row.every(v => !v.trim())) continue;
    const [id, title, category] = row.map(v => v.trim());
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id || '') || ids.has(id) ||
        !title || title.length > 160 || !category || category.length > 64) throw Error('Invalid demo row');
    ids.add(id);
    items.push(Object.freeze({ id, title, category }));
  }
  return Object.freeze(items);
}

async function responseJson(response) {
  if (!response.ok || !response.body ||
      !(response.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    if (response.body) await response.body.cancel();
    throw Error('Demo Google API request failed');
  }
  const reader = response.body.getReader();
  let size = 0;
  const parts = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 131072) throw Error('Demo Google response too large');
      parts.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    await reader.cancel().catch(() => {});
    throw Error('Invalid demo Google response');
  } finally { reader.releaseLock(); }
}

// Fixed read-only Sheets integration for a dedicated synthetic test dataset.
// No caller-controlled URL, sheet ID, range, query or credentials.
export function createDemoSheetsProvider({ spreadsheetId, serviceAccount }, { fetchImpl = fetch, now = Date.now } = {}) {
  if (!/^[A-Za-z0-9_-]{20,150}$/.test(spreadsheetId || '')) throw Error('Invalid demo spreadsheet ID');
  const { email, key } = validateCredentials(serviceAccount);
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + spreadsheetId +
    '/values/' + encodeURIComponent(range) + '?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE';
  let accessToken = '', tokenUntil = 0, items, cacheUntil = 0, pending;
  async function getToken() {
    if (accessToken && tokenUntil > now()) return accessToken;
    const iat = Math.floor(now() / 1000);
    const assertionBody = encode({ alg: 'RS256', typ: 'JWT' }) + '.' +
      encode({ iss: email, scope, aud: tokenUrl, iat, exp: iat + 600 });
    const assertion = assertionBody + '.' + sign('RSA-SHA256', Buffer.from(assertionBody), key).toString('base64url');
    const response = await fetchImpl(tokenUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    const data = await responseJson(response);
    if (typeof data.access_token !== 'string' || !data.access_token ||
        typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer' ||
        !Number.isFinite(data.expires_in) || data.expires_in <= 60) throw Error('Invalid demo Google token');
    accessToken = data.access_token;
    tokenUntil = now() + (Math.min(data.expires_in, 3600) - 60) * 1000;
    return accessToken;
  }
  async function load() {
    const token = await getToken();
    const response = await fetchImpl(url, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(4000),
      headers: { Authorization: 'Bearer ' + token },
    });
    if (response.status === 401) { accessToken = ''; tokenUntil = 0; }
    const data = await responseJson(response);
    items = parseDemoRows(data);
    cacheUntil = now() + 15000;
    return items;
  }
  return function readItems() {
    if (items && now() < cacheUntil) return Promise.resolve(items);
    if (!pending) pending = load().finally(() => { pending = undefined; });
    return pending;
  };
}
export function demoSheetsFromEnv(env) {
  const spreadsheetId = env.DEMO_SHEETS_ID;
  const credentialsFile = env.DEMO_SHEETS_CREDENTIALS_FILE;
  if (!spreadsheetId && !credentialsFile) return undefined;
  if (!spreadsheetId || !credentialsFile) throw Error('Both demo Sheets settings are required');
  let serviceAccount;
  try { serviceAccount = JSON.parse(readFileSync(credentialsFile, 'utf8')); }
  catch { throw Error('Cannot read demo Sheets credentials'); }
  return createDemoSheetsProvider({ spreadsheetId, serviceAccount });
}
