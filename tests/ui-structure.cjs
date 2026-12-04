/* Verify refactored assets, load order, and offline precache. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const expected={
  "index.html": [
    {
      "file": "ui-visitor-terms.css",
      "kind": "css",
      "ids": [
        "lb-terms-simulation-style"
      ]
    },
    {
      "file": "ui-visitor-guide.css",
      "kind": "css",
      "ids": [
        "lc-page-guide-notes-style"
      ]
    },
    {
      "file": "ui-visitor-share.css",
      "kind": "css",
      "ids": [
        "lc-share-style"
      ]
    },
    {
      "file": "ui-qrcode-loader.js",
      "kind": "js"
    },
    {
      "file": "ui-page-guide.js",
      "kind": "js"
    },
    {
      "file": "ui-viewport.js",
      "kind": "js"
    },
    {
      "file": "ui-visitor-finder.css",
      "kind": "css",
      "ids": [
        "desktop-rendering",
        "visitor-admin-appearance",
        "anonymous",
        "lc-ui-refresh"
      ]
    },
    {
      "file": "ui-visitor-mobile.css",
      "kind": "css",
      "ids": [
        "anonymous",
        "mobile-usability",
        "mobile-sidebar-drawer"
      ]
    },
    {
      "file": "ui-mobile-sidebar.js",
      "kind": "js"
    },
    {
      "file": "ui-visitor-chat-and-status.css",
      "kind": "css",
      "ids": [
        "anonymous",
        "visitor-chat-folder-style",
        "anonymous",
        "public-chat-main-layout",
        "visitor-ban-style",
        "anonymous",
        "visitor-admin-consistency"
      ]
    },
    {
      "file": "ui-visitor-glass-final.css",
      "kind": "css",
      "ids": [
        "lb-page-horizontal-lock",
        "lb-visitor-glass-polish"
      ]
    }
  ],
  "admin.html": [
    {
      "file": "ui-admin-history-card.css",
      "kind": "css",
      "ids": [
        "anonymous",
        "visitor-visible-card-highlight"
      ]
    },
    {
      "file": "ui-admin-finder-chat.css",
      "kind": "css",
      "ids": [
        "link-core-folder-visual-fix",
        "anonymous",
        "anonymous",
        "anonymous",
        "anonymous",
        "anonymous",
        "staff-attachment-styles",
        "click-history-readable-style",
        "link-feed-privacy-note-style"
      ]
    },
    {
      "file": "ui-admin-settings.css",
      "kind": "css",
      "ids": [
        "anonymous",
        "anonymous",
        "anonymous",
        "anonymous",
        "anonymous",
        "anonymous"
      ]
    },
    {
      "file": "ui-admin-guide-share.css",
      "kind": "css",
      "ids": [
        "anonymous",
        "lc-page-guide-notes-style",
        "lc-share-style"
      ]
    },
    {
      "file": "ui-qrcode-loader.js",
      "kind": "js"
    },
    {
      "file": "ui-page-guide.js",
      "kind": "js"
    },
    {
      "file": "ui-viewport.js",
      "kind": "js"
    },
    {
      "file": "ui-admin-mobile.css",
      "kind": "css",
      "ids": [
        "desktop-rendering",
        "mobile-usability",
        "mobile-sidebar-drawer"
      ]
    },
    {
      "file": "ui-mobile-sidebar.js",
      "kind": "js"
    },
    {
      "file": "ui-admin-directory-history.css",
      "kind": "css",
      "ids": [
        "anonymous",
        "click-history-readability",
        "anonymous",
        "anonymous",
        "anonymous",
        "anonymous",
        "lc-sidebar-organize-style",
        "lc-visitor-directory-style"
      ]
    },
    {
      "file": "ui-admin-navigation-final.css",
      "kind": "css",
      "ids": [
        "admin-navigation-refresh"
      ]
    },
    {
      "file": "ui-admin-auth.css",
      "kind": "css",
      "ids": [
        "admin-auth-refinement"
      ]
    },
    {
      "file": "ui-admin-terms.css",
      "kind": "css",
      "ids": [
        "lb-terms-simulation-style"
      ]
    }
  ]
};
function run(read){const sw=read('sw.js');for(const [file,assets] of Object.entries(expected)){const html=read(file);let previous=-1;for(const a of assets){const urls=Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g),m=>m[1]).filter(url=>url.startsWith('./'+a.file+'?v='));assert.equal(urls.length,1,file+': '+a.file);const url=urls[0];const at=html.indexOf(url);assert.ok(at>previous,'asset order changed '+url);previous=at;assert.ok(sw.includes("'"+url+"'"),'missing precache '+url);const src=read(a.file);assert.ok(src.trim(),a.file+' empty');if(a.kind==='js')new Function(src);}assert.ok(html.indexOf('./ui-qrcode-loader.js?v=1')<html.indexOf('id="lc-share-script"'),'QR loader must load before share handler');assert.ok(!/<script[^>]*src="[^"]*ui-qrcode\.js/.test(html),'QR library must not load eagerly');assert.ok(sw.includes("'./ui-qrcode.js?v=1'"),'QR library cache route missing');}}
if(require.main===module){run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'));console.log('PASS UI structure');}module.exports=run;
