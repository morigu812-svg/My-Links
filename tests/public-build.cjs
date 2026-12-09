const assert=require('node:assert/strict'),{isPublic,requiredAssets,required}=require('../scripts/build-public.cjs');
const allowed=[...required,'favicon.png','assets/site-thumbnails/a.webp','audio/bgm/music.mp3','virtual/vendor/THREE-LICENSE.txt','virtual/arcade/games/board-games/chess.js','robots.txt','sitemap.xml','site-thumbnails-manifest.json'];
const blocked=['OraclePortal.html','Code.gs','sql/bgm.sql','supabase/chat.sql','tests/sample.js','ops/sheets-backup.gs','scripts/build-public.cjs','package.json','README.md','.github/workflows/ci.yml','assets/site-thumbnails/prompts.json','virtual/arcade/games/board-games/cpu.test.cjs','virtual/tests/helper.js','assets/../Code.gs','../index.html','/index.html','assets\\secret.js','assets/.hidden/key.json'];
for(const file of allowed)assert.equal(isPublic(file),true,file);
for(const file of blocked)assert.equal(isPublic(file),false,file);
assert.deepEqual(requiredAssets([...allowed,...blocked]),[...new Set(allowed)].sort());
assert.throws(()=>requiredAssets(required.filter(f=>f!=='bridge.html')),/bridge.html/);
console.log('PASS public build allowlist');
