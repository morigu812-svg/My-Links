const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'Code.gs'), 'utf8');
const visitor = fs.readFileSync(path.join(root, 'index-page.js'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin-page.js'), 'utf8');

function functionSource(source, name, next) {
  const start = source.indexOf('function ' + name + '(');
  const end = source.indexOf('\n' + next, start);
  assert.ok(start >= 0 && end > start, name + ' is present');
  return source.slice(start, end);
}

const authorSource = functionSource(server, 'publicChatAuthor_', 'function postPublicChat_(');
const context = vm.createContext({
  isSessionValid_: (role, token) => role === 'ADMIN' && token === 'admin',
  visitorProfileBrowser_: (browser, token) => {
    assert.equal(browser, '');
    assert.equal(token, 'visitor');
    return 'verified-browser';
  },
  readVisitorChatProfile_: (browser, token) => {
    assert.equal(browser, 'verified-browser');
    assert.equal(token, 'visitor');
    return {nickname: context.nickname};
  }
});
vm.runInContext(authorSource + '\nglobalThis.author = publicChatAuthor_;', context);
context.nickname = 'かずき';
assert.equal(context.author('visitor'), '利用者 · かずき');
context.nickname = '';
assert.equal(context.author('visitor'), '利用者');
context.nickname = '管理者';
assert.equal(context.author('visitor'), '利用者 · 管理者', 'visitor nickname cannot impersonate the admin author');
assert.equal(context.author('admin'), '管理者');
context.readVisitorChatProfile_ = () => { throw Error('profile temporarily unavailable'); };
assert.equal(context.author('visitor'), '利用者', 'a profile lookup failure cannot prevent an authenticated chat send');
assert.match(server, /supabaseChatInsert_\('public', \{author:publicChatAuthor_\(viewerToken\)/);
assert.match(server, /row\[col\['投稿者'\]\]=publicChatAuthor_\(viewerToken\)/);
assert.match(server, /author:chatType==='public'\?publicChatAuthor_\(viewerToken\)/);
assert.match(server, /kind:'public',id,author:publicChatAuthor_\(viewerToken\)/);

const sendSource = functionSource(visitor, 'sendViewerChat', 'async function refreshChat(');
const calls = [];
const client = vm.createContext({
  viewerReply: null,
  call: (...args) => { calls.push(args); return {ok:true}; },
  crypto: {randomUUID: () => 'reply-uuid'},
  viewerChatRealtime: {send: () => { throw new Error('public chat must resolve names through the server'); }}
});
vm.runInContext(sendSource + '\nglobalThis.send = sendViewerChat;', client);
client.send('hello', 'visitor');
assert.deepEqual(calls.pop(), ['sendChatMessage', 'hello', 'visitor']);
client.viewerReply = {target:{id:'target-uuid'}};
client.send('reply', 'visitor');
assert.deepEqual(calls.pop(), ['sendChatReply', 'reply', 'public', '', 'target-uuid', '', 'reply-uuid', 'visitor']);

assert.match(admin, /messages\.map\(item => \(\{\.\.\.item, own: item\.author === '管理者'\}\)\)/);
assert.match(admin, /author\.textContent = item\.author \|\| '管理者'/);
assert.match(admin, /item\.author !== '管理者'/);
console.log('PASS public chat: authenticated nickname, admin role, direct send bypass, reply, admin display and unread');
