const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const sources = ['index-page.js', 'admin-page.js', 'admin-audit.js', 'memos-page.js', 'emoji-broadcast.js', 'virtual/arcade/gas-ranking.mjs', 'virtual/visitor-downtime.js'];
const endpoints = sources.map(name => {
  const source = fs.readFileSync(path.join(root, name), 'utf8');
  const matches = source.match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/g) || [];
  assert.equal(matches.length, 1, name + ' should have one explicit GAS endpoint');
  return matches[0];
});
assert.equal(new Set(endpoints).size, 1, 'all site features must use the same deployed GAS version');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
for (const asset of ['emoji-broadcast.js', 'memos-page.js', 'virtual/visitor-downtime.js']) {
  const name = sw.match(new RegExp("'\\./" + asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\?v=[^']+'"));
  assert.ok(name, asset + ' is precached with a current version');
}
console.log('PASS shared GAS endpoint: admin, visitor, memos, broadcasts, games and downtime');
