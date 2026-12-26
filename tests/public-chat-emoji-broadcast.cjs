const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
for(const file of ['emoji-broadcast.js','emoji-broadcast.css'])assert.equal(fs.existsSync(path.join(root,file)),false);
for(const file of ['index.html','admin.html','admin-audit.html','memos.html','sw.js','routing-client.js','bridge.html','Code.gs','virtual/entry-guard.js','virtual/arcade/migration.html','virtual/login-required.html']){
 assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'),/emoji[-_]?broadcast|broadcast_emoji/i,file);
}
console.log('PASS no broadcast assets, timers, RPC or GAS endpoint for emoji');
