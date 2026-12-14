const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
const ctx = vm.createContext({Date, console});
vm.runInContext(source, ctx);
const headers = [...vm.runInContext('HEADERS', ctx)];
const rows = [headers];
const calls = [];
const sheet = {
  getLastRow: () => rows.length,
  getLastColumn: () => headers.length,
  getRange(row, column, height = 1, width = 1) {
    return {
      getDisplayValues: () => rows.slice(row - 1, row - 1 + height).map(r => r.slice(column - 1, column - 1 + width).map(String)),
      getValues: () => rows.slice(row - 1, row - 1 + height).map(r => r.slice(column - 1, column - 1 + width)),
      setValues(values) {
        values.forEach((valuesRow, offset) => { rows[row + offset - 1] = valuesRow; });
      }
    };
  }
};
ctx.requireAdmin_ = token => { if (token !== 'admin') throw Error('authentication required'); };
ctx.ensureSheet_ = () => sheet;
ctx.getColumnMap_ = () => Object.fromEntries(headers.map((name, index) => [name, index + 1]));
ctx.LockService = {getScriptLock: () => ({waitLock() {}, releaseLock() {}})};
ctx.Utilities = {getUuid: () => 'generated-id'};
ctx.recordLinkOperation_ = (_sheet, action) => calls.push(action);
ctx.invalidateLinksCache_ = () => calls.push('invalidate');
ctx.refreshLinksCacheFromSheet_ = () => ctx.readLinksFromData_(rows);

const base = {id:'retryable-id', title:'新しいリンク', url:'example.com/page', category:'ツール',
  memo:'説明', visibleToVisitors:true, isNew:true, excludedFilters:[], openMode:'external'};
assert.throws(() => ctx.saveLink(base, 'invalid'), /authentication required/);
assert.equal(rows.length, 1);
const result = ctx.saveLink(base, 'admin');
assert.equal(rows.length, 2);
assert.equal(result.links[0].url, 'https://example.com/page');
assert.equal(result.links[0].title, '新しいリンク');
assert.equal(result.links[0].visibleToVisitors, true);
assert.equal(result.links[0].openMode, 'external');
assert.ok(result.links[0].firstPublishedAt,'publication timestamp must be recorded');
assert.deepEqual(calls, ['追加', 'invalidate']);
ctx.saveLink(base, 'admin');
assert.equal(rows.length, 2, 'a retry updates the same link');
const edited = ctx.saveLink({...base,title:'編集後',thumbnailUrl:'https://example.com/image.jpg',excludedFilters:['学校A']}, 'admin');
assert.equal(edited.links[0].title, '編集後');
assert.equal(edited.links[0].firstPublishedAt,result.links[0].firstPublishedAt,'editing must not restart the recent-publication window');
assert.equal(edited.links[0].thumbnailUrl, 'https://example.com/image.jpg');
assert.equal(edited.links[0].excludedFilters[0], '学校A');
assert.equal(rows.length, 2);
assert.throws(() => ctx.saveLink({...base,id:'bad',url:'javascript://invalid'}, 'admin'), /URL/);
assert.equal(rows.length, 2);
console.log('PASS link save: create, read back, retry, edit, publication, thumbnail, validation and auth');

const current=ctx.saveLink({...base,id:'conflict-test',expectedUpdatedAt:null},'admin').links.find(x=>x.id==='conflict-test');assert.ok(current);assert.throws(()=>ctx.saveLink({...base,id:'conflict-test',title:'stale edit',expectedUpdatedAt:'2000-01-01T00:00:00Z'},'admin'),/別の変更/);assert.equal(ctx.readLinksFromData_(rows).links.find(x=>x.id==='conflict-test').title,base.title);ctx.saveLink({...base,id:'conflict-test',expectedUpdatedAt:null},'admin');assert.equal(rows.filter(r=>r[0]==='conflict-test').length,1,'retries must not duplicate rows');
