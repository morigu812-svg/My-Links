// Browser integration test against real API handlers on disposable local HTTPS origins.
// Apps Script templating/iframe are simulated; no actual GAS, OCI or production data.
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createServer as httpsServer } from 'node:https';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, webkit, expect } from '@playwright/test';
import { createApiServer } from '../server.mjs';
import { demoCredentials, createDemoAuth, createDemoStore } from '../demo-auth.mjs';
import { createDemoCommunications } from '../demo-communications.mjs';
import { createDemoSurveys } from '../demo-surveys.mjs';
import { createDemoEntertainment } from '../demo-entertainment.mjs';
import { createRehearsalSet } from '../legacy/rehearsal-set.mjs';
import { makeRehearsalFixture } from '../legacy/rehearsal-fixture.mjs';
import { createRehearsalStatus } from '../rehearsal-status.mjs';

const engine = process.argv[2] || 'chromium';
assert.ok(['chromium','webkit'].includes(engine));
const dir=mkdtempSync(join(tmpdir(),'linkbase-browser-'));
const servers=[];
let browser;
const password=()=>randomBytes(24).toString('base64url');
const hash=value=>{const salt=randomBytes(16);return salt.toString('hex')+':'+scryptSync(value,salt,32).toString('hex');};
const visitorPassword=password(),adminPassword=password();
const read=name=>readFileSync(new URL('../gas/'+name,import.meta.url),'utf8');
const prefix='/api/v1/linkbase/demo';
async function listen(server){
  servers.push(server);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return 'https://127.0.0.1:'+server.address().port;
}
async function close(server){
  await new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.();});
}
const pageErrors=[];
async function checkVisible(frame,selector){await expect(frame.locator(selector)).toBeVisible();}
async function text(frame,selector,value){await expect(frame.locator(selector)).toContainText(value);}
async function panel(frame,nav,view,status){
  await frame.locator(nav).click();
  await checkVisible(frame,view);
  await expect(frame.locator(status)).toContainText('取得完了');
}
try{
  // Self-signed loopback certificate only; never weaken TLS in deployed code.
  const cert=join(dir,'cert.pem'),key=join(dir,'key.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost','-keyout',key,'-out',cert],{stdio:'ignore'});
  const tls={key:readFileSync(key),cert:readFileSync(cert)};
  const credentials=demoCredentials({DEMO_VISITOR_HASH:hash(visitorPassword),DEMO_ADMIN_HASH:hash(adminPassword)});
  let apiOrigin,frameOrigin;
  // Evaluate actual doGet and expand only the known, static HtmlService template includes.
  function render(query){
    const context={
      PropertiesService:{getScriptProperties:()=>({getProperty:name=>name==='ORACLE_API_ORIGIN'?apiOrigin:''})},
      HtmlService:{
        createHtmlOutputFromFile:name=>({getContent:()=>read(name+'.html')}),
        createTemplateFromFile:name=>({
          apiOrigin:'',
          evaluate(){
            assert.ok(['Finder','Index'].includes(name));
            const html=read(name+'.html').replaceAll('<?= apiOrigin ?>',this.apiOrigin)
              .replace(/<\?!= HtmlService\.createHtmlOutputFromFile\('([A-Za-z]+)'\)\.getContent\(\); \?>/g,(_,file)=>{
                assert.ok(['FinderClient','EntertainmentClient'].includes(file));return read(file+'.html');
              });
            assert.ok(!html.includes('<?'),'Unexpanded template scriptlet');
            return {html,setTitle(){return this;},addMetaTag(){return this;}};
          },
        }),
      },
    };
    const doGet=runInNewContext(read('Code.gs')+'\ndoGet;',context);
    return doGet({parameter:{view:query}}).html;
  }
  const frontend=httpsServer(tls,(req,res)=>{
    if(!['/','/diagnostics','/web-diagnostics'].includes(req.url)){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
    if(req.url==='/web-diagnostics'){
      const doGet=runInNewContext(read('web/Code.gs')+'\ndoGet;',{
        UrlFetchApp:{fetch(url,options){
          assert.equal(url,'https://raw.githubusercontent.com/morigu812-svg/My-Links/'+encodeURIComponent('オラクル')+'/oracle/gas/web/Diagnostics.html');
          assert.equal(options.followRedirects,false);
          return {getResponseCode:()=>200,getContentText:()=>read('web/Diagnostics.html')};
        }},
        HtmlService:{createHtmlOutput(html){return {html,setTitle(){return this;},addMetaTag(){return this;}};}},
        console:{error(){throw Error('Mock GAS diagnostics failed');}},
      });
      // Only in this isolated test, substitute the disposable HTTPS API origin.
      res.end(doGet({parameter:{view:'diagnostics'}}).html.replaceAll('https://linkbase.freemyip.com',apiOrigin));
      return;
    }
    res.end(render(req.url==='/diagnostics'?'diagnostics':''));
  });
  frameOrigin=await listen(frontend);
  const allowedOrigins=new Set([frameOrigin]);
  const rehearsalDir=join(dir,'rehearsal');
  createRehearsalSet(rehearsalDir,makeRehearsalFixture());
  const real=createApiServer({allowedOrigins,demoAuth:createDemoAuth(credentials,{
    writeStore:createDemoStore(),communications:createDemoCommunications(),
    surveys:createDemoSurveys(),entertainment:createDemoEntertainment(),readRehearsal:createRehearsalStatus(rehearsalDir),
  })});
  // Serve the exact Node API request listener using TLS in this fixture.
  const api=httpsServer(tls,real.listeners('request')[0]);
  apiOrigin=await listen(api);
  const wrapper=await listen(httpsServer(tls,(req,res)=>{
    if(!['/','/web-diagnostics'].includes(req.url)){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{width:100vw;height:100vh;border:0;display:block}</style><iframe id="app" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" src="'+frameOrigin+(req.url==='/web-diagnostics'?'/web-diagnostics':'/')+'"></iframe>');
  }));
  browser=await (engine==='webkit'?webkit:chromium).launch();
  async function makePage(viewport){
    // Certificate exception is confined to these isolated test browser contexts.
    const ctx=await browser.newContext({viewport,ignoreHTTPSErrors:true});
    // Refuse all external traffic: tests cannot touch production services.
    await ctx.route('**/*',route=>{
      const origin=new URL(route.request().url()).origin;
      return [apiOrigin,frameOrigin,wrapper].includes(origin)?route.continue():route.abort();
    });
    const page=await ctx.newPage();
    page.on('pageerror',err=>pageErrors.push(err.message));
    await page.goto(wrapper);
    const frame=page.frameLocator('#app');
    await checkVisible(frame,'#loginPanel');
    await text(frame,'#origin',frameOrigin);
    return {page,frame};
  }
  const {page:adminPage,frame:admin}=await makePage({width:1280,height:900});
  const {page:visitorPage,frame:visitor}=await makePage({width:390,height:844});
  const topNavigations=[];
  for(const page of [adminPage,visitorPage])page.on('framenavigated',frame=>{if(frame===page.mainFrame())topNavigations.push(frame.url());});
  async function login(frame,role,pw){
    await frame.locator('#role').selectOption(role);
    await frame.locator('#password').fill(pw);
    await frame.locator('#loginButton').click();
    await checkVisible(frame,'#workspace');
    await text(frame,'#status','取得完了');
  }
  await login(admin,'admin',adminPassword);
  await login(visitor,'visitor',visitorPassword);
  await expect(visitor.locator('#adminActions')).toBeHidden();
  await expect(admin.locator('#adminActions')).toBeVisible();
  await expect(visitor.locator('#rehearsalPanel')).toBeHidden();
  await checkVisible(admin,'#rehearsalPanel');
  await admin.locator('#checkRehearsal').click();
  await text(admin,'#rehearsalStatus','9 / 9 DB の整合性確認完了');
  await expect(admin.locator('#rehearsalCounts dd')).toHaveCount(12);
  await text(admin,'#rehearsalCounts','ワールドゲーム保存');
  console.log('PASS: '+engine+' admin-only real SQLite inspection panel');
  // Real cross-origin fetch, including browser-managed CORS preflight.
  await admin.locator('#addItem').click();
  await admin.locator('#itemTitle').fill('Browser test item');
  await admin.locator('#itemCategory').fill('Browser category');
  await admin.locator('#saveItem').click();
  await text(admin,'#status','更新しました');
  await visitor.locator('#refresh').click();
  await text(visitor,'#status','取得完了');
  await visitor.locator('#search').fill('Browser test');
  const card=visitor.locator('#items .item').filter({hasText:'Browser test item'});
  await expect(card).toBeVisible();
  await card.locator('.favorite').click();
  await visitor.locator('#favorites').click();
  await expect(card).toBeVisible();
  await visitor.locator('#search').fill('');
  await visitor.locator('#all').click();
  await visitor.locator('#theme').click();
  assert.equal(await visitor.locator('html').getAttribute('data-theme'),'dark');
  console.log('PASS: '+engine+' authenticated desktop/mobile Finder, edits, search, favorites and theme');

  await panel(admin,'#noticesNav','#commsView','#commsStatus');
  await admin.locator('#noticeTitle').fill('Browser notice');
  await admin.locator('#commsText').fill('Synthetic notice');
  await admin.locator('#postComms').click();
  await text(admin,'#commsList','Browser notice');
  await panel(visitor,'#noticesNav','#commsView','#commsStatus');
  await text(visitor,'#commsList','Synthetic notice');
  await expect(visitor.locator('#commsForm')).toBeHidden();
  await panel(visitor,'#chatNav','#commsView','#commsStatus');
  await visitor.locator('#commsText').fill('Synthetic chat');
  await visitor.locator('#commsText').press('Shift+Enter');
  await expect(visitor.locator('#commsText')).toHaveValue('Synthetic chat\n');
  await visitor.locator('#commsText').press('Enter');
  await text(visitor,'#commsList','Synthetic chat');
  await panel(admin,'#chatNav','#commsView','#commsStatus');
  await text(admin,'#commsList','Synthetic chat');
  console.log('PASS: '+engine+' notices, group chat and keyboard submission');

  // Real session rate limiter: wait out its documented two-second write interval.
  await delay(2100);
  await panel(admin,'#directNav','#commsView','#commsStatus');
  await admin.locator('#directJoin').click();
  await expect(admin.locator('#directLeave')).toBeVisible();
  await panel(visitor,'#directNav','#commsView','#commsStatus');
  await visitor.locator('#directJoin').click();
  await expect(visitor.locator('#directLeave')).toBeVisible();
  await admin.locator('#refresh').click();
  await text(admin,'#commsStatus','取得完了');
  await expect(admin.locator('#directPeer option')).toHaveCount(2);
  await expect(visitor.locator('#directPeer option')).toHaveCount(2);
  await admin.locator('#directPeer').selectOption({index:1});
  await visitor.locator('#directPeer').selectOption({index:1});
  await delay(2100);
  await admin.locator('#commsText').fill('Synthetic private message');
  await admin.locator('#postComms').click();
  await text(admin,'#commsList','Synthetic private message');
  await visitor.locator('#refresh').click();
  await text(visitor,'#commsList','Synthetic private message');
  const privateCard=visitor.locator('#commsList article').filter({hasText:'Synthetic private message'});
  await expect(privateCard.getByRole('button',{name:'削除',exact:true})).toHaveCount(0);
  await privateCard.getByRole('button',{name:'返信',exact:true}).click();
  await text(visitor,'#replyLabel','Synthetic private message');
  await visitor.locator('#commsText').fill('Synthetic private reply');
  await visitor.locator('#commsText').press('Enter');
  await text(visitor,'#commsList','Synthetic private reply');
  await admin.locator('#refresh').click();
  await text(admin,'#commsList','Synthetic private reply');
  await delay(2100);
  const replyCard=admin.locator('#commsList article').filter({hasText:'Synthetic private reply'});
  await replyCard.getByRole('button',{name:'リアクション 👍',exact:true}).click();
  await expect(replyCard.getByRole('button',{name:'リアクション 👍',exact:true})).toHaveAttribute('aria-pressed','true');
  const {frame:outsider}=await makePage({width:800,height:900});
  await login(outsider,'admin',adminPassword);
  await panel(outsider,'#directNav','#commsView','#commsStatus');
  await outsider.locator('#directJoin').click();
  await expect(outsider.locator('#directPeer option')).toHaveCount(3);
  await outsider.locator('#directPeer').selectOption({index:1});
  await expect(outsider.locator('#commsList article')).toHaveCount(0);
  await outsider.locator('#directPeer').selectOption({index:2});
  await expect(outsider.locator('#commsList article')).toHaveCount(0);
  await outsider.locator('#logout').click();
  await checkVisible(outsider,'#loginPanel');
  await admin.locator('#directLeave').click();
  await admin.locator('#confirmCommsDelete').click();
  await expect(admin.locator('#directJoin')).toBeVisible();
  await visitor.locator('#refresh').click();
  await expect(visitor.locator('#directPeer option')).toHaveCount(1);
  await expect(visitor.locator('#commsList article')).toHaveCount(0);
  console.log('PASS: '+engine+' direct chat, replies, reactions, outsider isolation and exit cleanup');

  await panel(admin,'#surveyNav','#surveyView','#surveyStatus');
  await admin.locator('#surveyTitle').fill('Browser survey');
  await admin.locator('#surveyQuestions [data-field="title"]').fill('Choose one');
  await admin.locator('#surveyQuestions [data-field="options"]').fill('A\nB');
  await admin.locator('#surveyCreate button[type="submit"]').click();
  await text(admin,'#surveyList','Browser survey');
  const survey=admin.locator('#surveyList .survey-card').filter({hasText:'Browser survey'});
  await survey.getByRole('button',{name:'公開',exact:true}).click();
  await admin.locator('#surveyConfirmAction').click();
  await text(admin,'#surveyList','回答受付中');
  await panel(visitor,'#surveyNav','#surveyView','#surveyStatus');
  await visitor.locator('#surveyList select').selectOption('0');
  await visitor.getByRole('button',{name:'回答を送信',exact:true}).click();
  await text(visitor,'#surveyList','回答済み');
  await admin.locator('#refresh').click();
  await text(admin,'#surveyList','1件の回答');
  console.log('PASS: '+engine+' survey creation, publish, response and results');

  await panel(visitor,'#gamesNav','#entertainmentView','#entertainmentStatus');
  await expect(visitor.locator('#gameCatalog .item')).toHaveCount(13);
  await visitor.getByRole('button',{name:'検証版をプレイ',exact:true}).click();
  await expect(visitor.locator('#gameBoard .game-tile')).toHaveCount(16);
  await visitor.locator('#gameControls [data-dir="left"]').click();
  await checkVisible(visitor,'#gameScore');
  await visitor.locator('#gameClose').click();
  await checkVisible(visitor,'#gameCatalog');
  await visitor.locator('#musicNav').click();
  await expect(visitor.locator('#musicCatalog .survey-card')).toHaveCount(10);
  await expect(visitor.locator('#musicCatalog button').first()).toBeDisabled();
  assert.equal(await visitor.locator('#musicAudio').getAttribute('src'),null);
  await visitor.locator('#logout').click();
  await checkVisible(visitor,'#loginPanel');
  await expect(visitor.locator('#workspace')).toBeHidden();
  await expect(visitor.locator('#musicCatalog .survey-card')).toHaveCount(0);
  await admin.locator('#logout').click();
  await checkVisible(admin,'#loginPanel');
  assert.deepEqual(topNavigations,[]);
  assert.equal(adminPage.url(),wrapper+'/');assert.equal(visitorPage.url(),wrapper+'/');
  assert.deepEqual(pageErrors,[]);
  console.log('PASS: '+engine+' game, disabled unconfigured audio, logout and no uncaught page errors');
  // Independently exercise the active web/ loader and the current main-derived
  // UI, not just the older authenticated Finder demo. No live services are used.
  const previewLoader=runInNewContext(read('web/Code.gs')+'\ndoGet;',{
    UrlFetchApp:{fetch(url,options){
      assert.equal(url,'https://raw.githubusercontent.com/morigu812-svg/My-Links/'+encodeURIComponent('オラクル')+'/oracle/gas/web/Index.html');
      assert.equal(options.followRedirects,false);
      return {getResponseCode:()=>200,getContentText:()=>read('web/Index.html')};
    }},
    HtmlService:{createHtmlOutput(html){return {html,setTitle(){return this;},addMetaTag(){return this;}};}},
    console:{error(){throw Error('Mock GAS page failed');}},
  });
  const previewHtml=previewLoader({parameter:{}}).html;
  for(const viewport of [{width:1280,height:900},{width:820,height:1180},{width:390,height:844}]){
    const ctx=await browser.newContext({viewport});
    try{
      const requests=[],errors=[];
      await ctx.route('**/*',route=>{
        requests.push(route.request().url());
        return route.abort();
      });
      const page=await ctx.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      // Simulate the HTML Service outer iframe and the sandboxed preview inside.
      await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{display:block;border:0;width:100vw;height:100vh}</style><iframe id="gas" sandbox="allow-scripts allow-same-origin allow-forms"></iframe>');
      await page.locator('#gas').evaluate((frame,html)=>{frame.srcdoc=html;},previewHtml);
      const outer=page.frameLocator('#gas'),ui=outer.frameLocator('#preview');
      await expect(outer.locator('[data-screen="visitor"]')).toHaveAttribute('aria-pressed','true');
      await expect(outer.locator('#preview')).toHaveAttribute('sandbox','allow-scripts');
      await expect(ui.locator('html')).toHaveAttribute('data-lb-display','luxury');
      await expect(ui.locator('html')).toHaveAttribute('data-lb-wallpaper','ocean');
      await expect(ui.locator('body')).toHaveClass(/\blb-glass-active\b/);
      await checkVisible(ui,'#linksPanel');
      await expect(ui.locator('#list .lc-link-card')).toHaveCount(6);
      await checkVisible(ui,'#list .lc-link-card:first-child');
      await expect(ui.locator('#list .lc-link-card:first-child .lc-card-heading')).toBeVisible();
      // Test actual input and selection on desktop and iPad-sized layouts.
      if(viewport.width>760){
        await ui.locator('#search').fill('数学');
        await expect(ui.locator('#list .lc-link-card')).toHaveCount(1);
        await text(ui,'#list','数学のノート');
        await ui.locator('#list .lc-link-card button[aria-label="お気に入り"]').click();
        await ui.locator('#search').fill('');
        await ui.locator('.sidebar [data-view="favorites"]').click();
        await expect(ui.locator('#list .lc-link-card')).toHaveCount(1);
        await ui.locator('.sidebar [data-view="all"]').click();
        await expect(ui.locator('#list .lc-link-card')).toHaveCount(6);
      }
      await outer.locator('[data-screen="admin"]').click();
      await checkVisible(ui,'#finderWindow');
      await expect(ui.locator('html')).toHaveAttribute('data-lb-display','luxury');
      await expect(ui.locator('#list .lc-link-card')).toHaveCount(6);
      await expect(ui.locator('#list .acts button')).toHaveCount(12);
      for(const button of await ui.locator('#list .acts button').all())await expect(button).toBeDisabled();
      await outer.locator('[data-screen="login"]').click();
      await checkVisible(ui,'#loginPanel');
      await expect(ui.locator('html')).toHaveAttribute('data-lb-display','luxury');
      await expect(ui.locator('#sitePassword')).toBeDisabled();
      await expect(ui.locator('#loginButton')).toBeDisabled();
      await outer.locator('[data-screen="visitor"]').click();
      await checkVisible(ui,'#linksPanel');
      assert.deepEqual(errors,[],'Uncaught current preview errors');
      assert.deepEqual(requests,[],'Current preview must not send network requests');
      console.log('PASS: '+engine+' current luxury preview, '+viewport.width+'x'+viewport.height+', zero network requests');
    }finally{await ctx.close();}
  }
  // Actual active web diagnostics: browser CORS, login, real API-backed writes,
  // visitor refresh, search and logout, using the isolated local API only.
  const diagnosticsContext=await browser.newContext({viewport:{width:820,height:1180},ignoreHTTPSErrors:true});
  try{
    const errors=[],external=[],requests=[];
    await diagnosticsContext.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(![apiOrigin,frameOrigin,wrapper].includes(url.origin)){external.push(url.origin);return route.abort();}
      if(url.origin===apiOrigin)requests.push([route.request().method(),url.pathname]);
      return route.continue();
    });
    async function diag(role,password){
      const page=await diagnosticsContext.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(wrapper+'/web-diagnostics');
      const frame=page.frameLocator('#app');
      await expect(frame.locator('#loginButton')).toBeDisabled();
      await expect(frame.locator('#workspace')).toBeHidden();
      await frame.locator('#connect').click();
      await text(frame,'#status','接続成功');
      await expect(frame.locator('#loginButton')).toBeEnabled();
      await frame.locator('#role').selectOption(role);
      await frame.locator('#password').fill(password);
      await frame.locator('#loginButton').click();
      await expect(frame.locator('#workspace')).toBeVisible();
      await text(frame,'#listStatus','取得完了');
      await expect(frame.locator('#password')).toHaveValue('');
      return frame;
    }
    const webAdmin=await diag('admin',adminPassword),webVisitor=await diag('visitor',visitorPassword);
    await expect(webVisitor.locator('#addItem')).toBeHidden();
    await expect(webAdmin.locator('#addItem')).toBeVisible();
    await webAdmin.locator('#addItem').click();
    await webAdmin.locator('#itemTitle').fill('Real web diagnostics item');
    await webAdmin.locator('#itemCategory').fill('Integration test');
    await webAdmin.locator('#saveItem').click();
    await text(webAdmin,'#listStatus','更新しました');
    await webVisitor.locator('#refresh').click();
    await text(webVisitor,'#listStatus','取得完了');
    await webVisitor.locator('#search').fill('Real web diagnostics item');
    await expect(webVisitor.locator('#items li')).toHaveCount(1);
    await text(webVisitor,'#items','Real web diagnostics item');
    await expect(webVisitor.locator('#items').getByRole('button',{name:'編集',exact:true})).toHaveCount(0);
    await webAdmin.locator('#items li').filter({hasText:'Real web diagnostics item'}).getByRole('button',{name:'削除',exact:true}).click();
    await webAdmin.locator('#saveItem').click();
    await text(webAdmin,'#listStatus','更新しました');
    await webVisitor.locator('#refresh').click();
    await text(webVisitor,'#items','該当する項目はありません');
    for(const frame of [webAdmin,webVisitor]){
      await frame.locator('#logout').click();
      await expect(frame.locator('#workspace')).toBeHidden();
      await text(frame,'#authStatus','ログアウトしました');
    }
    assert.ok(requests.some(([method,path])=>method==='GET'&&path==='/api/v1/linkbase/health'));
    assert.ok(requests.some(([method,path])=>method==='POST'&&path===prefix+'/auth/login'));
    assert.ok(requests.some(([method,path])=>method==='POST'&&path===prefix+'/admin/items'));
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log('PASS: '+engine+' active GAS diagnostics with direct authenticated HTTPS API');
  }finally{await diagnosticsContext.close();}
  console.log('BROWSER_SMOKE_OK '+engine);
}finally{
  if(browser)await browser.close();
  for(const server of servers.reverse())await close(server);
  rmSync(dir,{recursive:true,force:true});
}
