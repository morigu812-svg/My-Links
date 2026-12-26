const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const near=(a,b,message)=>assert.ok(Math.abs(a-b)<=2,message+': '+a+' vs '+b);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  for(const [file,rootId] of [['index.html','linksPanel'],['admin.html','finderWindow']]){
   for(const width of [1600,1366,1024,820,390]){
    const page=await browser.newPage({viewport:{width,height:800},hasTouch:width<=1024});
    const html=read(file).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.hostname==='script.google.com')return route.fulfill({contentType:'text/html',body:'<!doctype html><p>Embedded test page</p>'});
     if(u.hostname!=='sidebar-width.test')return route.abort();
     const name=u.pathname.slice(1),target=path.resolve(root,name);
     if(!target.startsWith(root+path.sep))return route.abort();
     if(name===file)return route.fulfill({contentType:'text/html',body:html});
     try{return route.fulfill({body:fs.readFileSync(target),contentType:({'css':'text/css','svg':'image/svg+xml'})[path.extname(target).slice(1)]||'application/octet-stream'});}
     catch{return route.fulfill({status:404,body:''});}
    });
    await page.goto('https://sidebar-width.test/'+file,{waitUntil:'load'});
    await page.evaluate(id=>{
     const root=document.getElementById(id);
     root.hidden=false;root.inert=false;root.classList.remove('hidden');document.body.classList.remove('auth-locked');
     const gate=document.getElementById('authGate');if(gate){gate.classList.add('is-hidden');gate.hidden=true;}
     const login=document.getElementById('loginPanel');if(login){login.hidden=true;login.classList.add('hidden');}
     const list=document.getElementById('list');list.classList.remove('loading-skeleton');list.innerHTML=Array.from({length:30},(_,i)=>'<article class="lc-link-card item">Link '+i+'</article>').join('');
    },rootId);
    await page.addScriptTag({content:read('ui-mobile-sidebar.js')});
    await page.addScriptTag({content:read('right-site-panel.js')});
    await page.addScriptTag({content:read('sidebar-resize.js')});
    if(width===1024)await page.evaluate(()=>{document.documentElement.dataset.lbDisplay='luxury';document.body.classList.add('lb-glass-active');});
    const toolbar=await page.evaluate(id=>{const root=document.getElementById(id),s=root.querySelector('.toolbar-search').getBoundingClientRect(),b=root.querySelector('#lbRightSiteReload').getBoundingClientRect(),t=root.querySelector('.finder-toolbar').getBoundingClientRect();return {sRight:s.right,bLeft:b.left,bRight:b.right,sTop:s.top,bTop:b.top,sBottom:s.bottom,bBottom:b.bottom,tRight:t.right,width:s.width};},rootId);
    assert.ok(toolbar.width>0&&toolbar.bLeft>=toolbar.sRight-1&&toolbar.bLeft-toolbar.sRight<=12&&toolbar.bRight<=toolbar.tRight+1&&toolbar.bTop<toolbar.sBottom&&toolbar.bBottom>toolbar.sTop,'reload sits immediately right of search: '+JSON.stringify(toolbar));
    const size=()=>page.evaluate(()=>{
     const layout=document.getElementById('lbFinderLayout'),side=layout.querySelector('.sidebar'),main=layout.querySelector('.finder-content'),right=document.getElementById('lbRightSitePanel');
     const rect=e=>e.getBoundingClientRect();
     return {layout:layout.clientWidth,left:rect(side).width,main:rect(main).width,right:rect(right).width,mainX:rect(main).left,frame:!!right.querySelector('iframe'),tracks:getComputedStyle(layout).gridTemplateColumns,top:rect(right).top,height:rect(right).height};
    });
    if(width>760){
     const fill=await page.evaluate(id=>{
      const finder=document.getElementById(id),footer=document.querySelector(id==='linksPanel'?'.visitor-site-footer':'.site-footer');
      const r=finder.getBoundingClientRect(),f=footer?.getBoundingClientRect()??{top:innerHeight,bottom:innerHeight,height:0};
      return {gap:f.top-r.bottom,bottom:innerHeight-f.bottom,height:r.height,footerHeight:f.height};
     },rootId);
     assert.ok(Math.abs(fill.gap)<=3,'no reserved gap between finder and footer: '+JSON.stringify(fill));
     assert.ok(Math.abs(fill.bottom)<=3,'footer reaches viewport bottom: '+JSON.stringify(fill));
     assert.ok(fill.height>0,'finder remains visible');
     const before=await size();
     await page.locator('#lbRightSiteToggle').click({force:true});
     const both=await size();
     near(both.right,Math.min(220,Math.max(176,width*.23))*4/3,'right width follows viewport default');
     near(before.main-both.main,both.right,'right opening reduces only central width');
     await page.evaluate(()=>{window.__originalFrame=document.querySelector('#lbRightSiteFrameHost iframe')});
     await page.locator('#lbLeftSidebarToggle').click({force:true});
     const closed=await size();
     near(closed.left,0,'left hidden');near(closed.main-both.main,parseFloat(both.tracks),'main takes released left width');near(closed.right,both.right,'right width stays unchanged');
     assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'iframe not recreated');
     await page.evaluate(()=>{document.querySelector('#lbFinderLayout>.finder-content').scrollTop=1000});
     const scrolled=await size();near(scrolled.top,closed.top,'right scroll position independent');near(scrolled.height,closed.height,'right height independent');
     await page.locator('#lbRightSiteToggle').click({force:true});
     const clear=await size();near(clear.main-closed.main,closed.right,'main takes released right width');
     assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'close keeps iframe mounted');
     assert.equal(await page.evaluate(()=>{const p=document.getElementById('lbRightSitePanel');return p.inert&&getComputedStyle(p).opacity==='0'&&getComputedStyle(p).display!=='none'}),true,'background iframe is rendered but cannot be interacted with');
     await page.locator('#lbLeftSidebarToggle').click({force:true});
     near((await size()).main,before.main,'left reopen restores original main width');
     await page.locator('#lbRightSiteToggle').click({force:true});
     const start=await size();
     assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'reopen keeps original iframe');
     const drag=async(id,delta)=>{const rect=await page.locator(id).boundingBox();const x=rect.x+rect.width/2,y=rect.y+Math.min(45,rect.height/4);await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+delta,y,{steps:6});await page.mouse.up();};
     await drag('#lbLeftSidebarResize',30);
     const smaller=await size();near(smaller.left,start.left+30,'left drag changes width');near(smaller.main,start.main-30,'main yields left width');near(smaller.right,start.right,'right width unchanged');
     await page.evaluate(()=>{window.__originalFrame=document.querySelector('#lbRightSiteFrameHost iframe')});
     await drag('#lbRightSidebarResize',30);
     const changed=await size();near(changed.right,smaller.right-30,'right drag changes width');near(changed.main,smaller.main+30,'main gains right width');near(changed.left,smaller.left,'left width unchanged');
     assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'drag keeps iframe alive');
     assert.equal(await page.locator('#lbRightSitePanel .lb-right-site-header').count(),0,'right site has no extra toolbar');
     const top=await page.evaluate(()=>{const p=document.getElementById('lbRightSitePanel'),f=p.querySelector('iframe');return f.getBoundingClientRect().top-p.getBoundingClientRect().top;});assert.ok(top<=2,'iframe starts at the top of the pane');
    }else{
     const initial=await size();near(initial.main,initial.layout,'phone has no phantom left grid track');
     await page.locator('.mobile-menu-toggle').click();
     await page.waitForFunction(()=>document.body.classList.contains('mobile-menu-open'));
     near((await size()).main,initial.main,'phone drawer overlays main without reserving space');
     // A forced click does not wait for the drawer's transform transition.
     await page.locator('.mobile-menu-close').click();
     await page.waitForFunction(()=>!document.body.classList.contains('mobile-menu-open'));
     near((await size()).main,initial.main,'phone close retains full width');
     await page.locator('#lbRightSiteToggle').click({force:true});
     await page.evaluate(()=>{window.__originalFrame=document.querySelector('#lbRightSiteFrameHost iframe')});
     await page.locator('#lbRightSiteToggle').click({force:true});
     near((await size()).main,initial.main,'phone background frame does not reserve space');
     assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'phone close retains frame');
     await page.locator('#lbRightSiteToggle').click({force:true});
     assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'phone reopen retains frame');
    }
    // Music now opens the existing right-side iframe, not the retired BGM panel.
    const music=page.locator(rootId==='linksPanel'?'#visitorMusicTab':'#sidebarMusicFolder');
    if(width<=760){
      await page.locator('.mobile-menu-toggle').click();
      await page.waitForFunction(()=>document.body.classList.contains('mobile-menu-open'));
    }else if(await page.locator('#lbLeftSidebarToggle').getAttribute('aria-expanded')==='false'){
      await page.locator('#lbLeftSidebarToggle').click();
    }
    // Close the right panel first, including on a narrow screen, then open from music.
    if(await page.locator('#lbRightSiteToggle').getAttribute('aria-expanded')==='true'){
      await page.locator('#lbRightSiteToggle').evaluate(e=>e.click());
    }
    if(rootId==="finderWindow"&&!await page.locator("#sidebarOperationsFolder").evaluate(el=>el.open)){
     await page.locator("#sidebarOperationsFolder > summary").click();
    }
    await music.click();
    await page.waitForFunction(()=>document.getElementById('lbRightSiteToggle').getAttribute('aria-expanded')==='true');
    assert.equal(await page.locator('#lbRightSiteFrameHost iframe').count(),1,'music opens exactly one embedded player');
    assert.equal(await page.evaluate(()=>window.__originalFrame===document.querySelector('#lbRightSiteFrameHost iframe')),true,'music reuses the loaded iframe');
    // Exercise actual chat markup with both sidebars and a narrow center pane.
    await page.evaluate(id=>{
     const main=document.querySelector('#lbFinderLayout>.finder-content');
     main.querySelector('.workspace').hidden=true;
     const chat=document.getElementById('chatOverlay');
     if(chat.parentElement!==main)main.append(chat);
     chat.classList.add('open');
     chat.hidden=false;
     if(id==='finderWindow')document.getElementById('officialPanel').classList.remove('active');
    },rootId);
    const verifyWidth=async(selector,parent,description)=>{
     const d=await page.evaluate(([selector,parent])=>{
      const target=document.querySelector(selector),p=document.querySelector(parent);
      const t=target.getBoundingClientRect(),r=p.getBoundingClientRect(),s=getComputedStyle(p);
      return {width:t.width,inner:p.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),left:t.left-r.left,right:r.right-t.right};
     },[selector,parent]);
     assert.ok(d.width>0&&Math.abs(d.width-d.inner)<=3,description+': '+JSON.stringify(d));
    };
    await verifyWidth('#chatOverlay','#lbFinderLayout>.finder-content','chat uses full center content width');
    if(rootId==='finderWindow'){
     await verifyWidth('#visitorChatRoom','#chatOverlay','visitor chat room no longer capped');
     await page.evaluate(()=>{
      const chat=document.getElementById('chatOverlay');chat.classList.remove('open');
      const staff=document.getElementById('staffChatOverlay');staff.classList.add('open');
      document.getElementById('staffTalkList').hidden=true;
      document.getElementById('staffTalkRoom').hidden=false;
     });
     await verifyWidth('#staffTalkRoom','#staffChatOverlay','staff talk room no longer capped');
     await page.evaluate(()=>{
      document.getElementById('staffChatOverlay').classList.remove('open');
      const panel=document.createElement('section');panel.className='admin-settings-page';panel.id='widthTestSettings';
      panel.innerHTML='<form><input aria-label="Test input"></form>';
      document.querySelector('#lbFinderLayout>.finder-content').append(panel);
     });
     await verifyWidth('#widthTestSettings','#lbFinderLayout>.finder-content','settings panel uses available width');
     await verifyWidth('#widthTestSettings form','#widthTestSettings','settings form uses available width');
    }
    await page.close();
   }
  }
  console.log('PASS: real browser desktop and tablet sidebar widths, independent frame, and full-width phone layout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
