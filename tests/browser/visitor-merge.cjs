const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:768,height:1024},hasTouch:true});
  page.setDefaultTimeout(3000);
  page.on('pageerror',e=>console.error(e));
  await page.setContent('<main></main>');
  await page.addStyleTag({path:'visitor-direct-chat.css'});
  await page.addScriptTag({path:'visitor-direct-chat.js'});
  await page.evaluate(()=>{
    let rooms=Array.from({length:6},(_,i)=>({browserId:'browser'+i,lastMessage:'テスト'+i}));
    window.chat=createVisitorDirectChat(async p=>{
      if(p.operation==='split'){
        window.splitIds=p.members;
        rooms=[...p.members.map(browserId=>({browserId,lastMessage:'復元'})),rooms[1]];
        return {ok:true};
      }
      if(p.operation==='merge'){
        window.groups=p.groups;
        rooms=[{...rooms[0],members:p.groups.flat()},rooms[5]];
        return {ok:true};
      }
      return {rooms,canMerge:true};
    },true,{main:true,container:document.querySelector('main'),onOpen:p=>p.classList.add('open'),
      createProfileShortcut:()=>Object.assign(document.createElement('button'),{className:'visitor-profile-shortcut'})});
    chat.open();
  });
  const apply=page.locator('[data-merge]'),rows=page.locator('[data-room-id]');
  await apply.tap();
  await rows.first().tap();
  assert.ok(await apply.isDisabled());
  assert.equal(await rows.first().evaluate(b=>getComputedStyle(b).animationName),'dm-wiggle');
  await page.locator('[data-cancel]').tap();
  await apply.tap();
  for(let i=0;i<5;i++)await rows.nth(i).tap();
  assert.ok(await rows.last().isDisabled());
  let notice;
  page.once('dialog',d=>{notice=d.message();return d.dismiss();});
  await apply.tap();
  assert.equal(await page.evaluate(()=>window.groups),undefined);
  assert.deepEqual(notice.split('\n').slice(0,10),[
    '同じ人のブラウザとして結合します。',
    '違う人同士のブラウザを結合させるのは利用者に迷惑です。','',
    '以下の利用者5名を結合させます。','利用者ID',
    'browser0（代表）','browser1','browser2','browser3','browser4'
  ]);
  page.once('dialog',d=>d.accept());
  await apply.tap();
  await page.getByText(/5件結合/).waitFor();
  assert.equal(await rows.count(),2);
  assert.equal(await page.evaluate(()=>window.groups.length),5);
  const split=page.getByRole('button',{name:'結合を解除'});
  assert.equal(await split.count(),1);
  page.once('dialog',d=>{notice=d.message();return d.dismiss();});
  await split.tap();
  assert.match(notice,/5件すべて/);
  assert.ok(notice.includes('browser4')&&!notice.includes('browser5'));
  assert.equal(await page.evaluate(()=>window.splitIds),undefined);
  page.once('dialog',d=>d.accept());
  await split.tap();
  await rows.nth(5).waitFor();
  assert.equal(await split.count(),0);
  assert.equal(await page.evaluate(()=>window.splitIds.length),5);
  console.log('PASS 5-way merge and split touch UI');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
