const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const listeners = {}, window = {}, reduced = {matches:false};
vm.runInNewContext(fs.readFileSync('menu-motion.js','utf8'), {
  window, matchMedia:()=>reduced,
  getComputedStyle:()=>({opacity:'.5',transform:'scale(.95)'}),
  document:{addEventListener:(name,cb)=>listeners[name]=cb}
});
const animations = [];
function animate(frames,options) {
  const animation = {frames,options,cancel(){this.cancelled=true}};
  animations.push(animation);
  return animation;
}
const box = {open:false,matches:s=>s==='details',closest:()=>null,animate,
  getBoundingClientRect:()=>({height:box.open?180:36})};
const summary = {parentElement:box,offsetHeight:36,closest:s=>s==='summary'?summary:null};
function click() {
  let handled=false;
  listeners.click({target:summary,button:0,cancelable:true,preventDefault(){handled=true}});
  return handled;
}
assert(click());
animations.at(-1).onfinish();
assert(box.open);
click();
const close=animations.at(-1);
assert.equal(close.frames[1].height,'36px');
assert(box.open);
click();
assert(close.cancelled);
close.onfinish();
assert(box.open);
click();
animations.at(-1).onfinish();
assert(!box.open);
const menu = {animate,style:{},getBoundingClientRect:()=>({top:10,left:6,width:120}),
  remove(){this.removed=true}};
const anchor={top:140,left:16,width:30};
window.animateMessageMenu(menu,true,anchor);
assert.match(menu.style.transformOrigin,/bottom/);
window.animateMessageMenu(menu,false);
assert(menu.inert);
const exit=animations.at(-1);
window.animateMessageMenu(menu,true,anchor);
exit.onfinish();
assert(!menu.removed && !menu.inert);
reduced.matches=true;
assert(!click());
window.animateMessageMenu(menu,false);
assert(menu.removed);
console.log('PASS: collapse, interruption, upward menu, stale close and reduced motion');
