/* Regression: profile shortcut must not consume the room list width. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const css=fs.readFileSync(path.join(__dirname,'../../visitor-direct-chat.css'),'utf8');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  for(const width of [280,360,768,1050]){
   await page.setViewportSize({width:width+20,height:1000});
   await page.setContent('<style>'+css+'</style><dialog open class="visitor-dm visitor-dm-main open" style="width:'+width+'px;max-width:100%;padding:0;min-height:0"><div class="visitor-dm-list"><div class="visitor-dm-room-row"><button class="visitor-dm-room-open"><strong>2f98504f-7c78-45cf-bae6-59ed56516fa7とのトーク</strong><span>直近のメッセージ</span></button><button class="btn visitor-profile-shortcut">プロフィール</button></div></div></dialog>');
   const d=await page.locator('.visitor-dm-room-row').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,name:e.children[0].offsetWidth,profile:e.children[1].offsetWidth,height:e.offsetHeight}));
   assert.ok(d.name>=d.width*.45,'room name must retain useful width at '+width);
   assert.ok(d.profile<160,'shortcut must be content sized');
   assert.ok(d.scroll<=d.width+1&&d.height<200,'no overflowing or vertically crushed row');
  }
  console.log('PASS: responsive personal-chat profile shortcut widths');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
