const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const source = read('emoji-broadcast.js');
const definitions = source.match(/ const chatTargets = [^\n]+\n const broadcastTargetAllowed = [^\n]+/)[0];
const screen = source.slice(source.indexOf(' function chatScreen()'),source.indexOf(' function syncLayer()'));
const layerSource = source.slice(source.indexOf(' function syncLayer()'),source.indexOf(' function readBroadcast()'));
const pattern = source.match(/ const emojiPattern = [^\n]+/)[0];
const active = new Set();
const classes = {toggle(key,value){if(value)active.add(key);else active.delete(key)},add(key){active.add(key)},remove(key){active.delete(key)}};
function node(id='') {
 return {id,dataset:{},classList:classes,children:[],parentNode:null,parentElement:null,style:{setProperty(){}},
  toggleAttribute(){},setAttribute(){},append(el){this.children.push(el)},prepend(el){this.children.unshift(el);el.parentNode=el.parentElement=this},
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=this.parentElement=null}};
}
const body = node(), publicChat = node('chatOverlay'), staff = node('staffChatOverlay'), dm = node();
let host = null;
const document = {body,hidden:false,querySelector(selector){if(selector.startsWith('.visitor-dm'))return host===dm?host:null;return host===publicChat||host===staff?host:null},createElement(){return node()}};
const api = new Function('document','getComputedStyle','reducedMotion', definitions+'\n'+pattern+'\nlet current=null,layer=null;\n'+screen+'\n'+layerSource+'\nreturn {allowed:broadcastTargetAllowed,show(row){current=row;syncLayer()}};')(document,()=>({position:'relative'}),{matches:false});
function show(target,emoji='🎉'){api.show({enabled:true,emoji,target})}
assert.equal(api.allowed('public-chat'),false);
assert.equal(api.allowed('visitor-direct'),true);
assert.equal(api.allowed('non-chat'),true);
host=publicChat;
show('public-chat');
assert.equal(publicChat.children.length,0,'legacy celebration must not render in public chat');
show('public-chat','❄️');
assert.equal(publicChat.children.length,0,'all broadcast particles are disabled in public chat');
host=null;show('non-chat');
assert.equal(body.children.length,1,'ordinary screens retain emoji broadcast');
host=publicChat;show('non-chat');
assert.equal(body.children.length,0,'previous overlay is removed when public chat opens');
assert.equal(publicChat.children.length,0);
host=dm;show('visitor-direct');
assert.equal(dm.children.length,1,'visitor direct chat remains supported');
host=staff;staff.dataset.emojiChat='staff-group';show('staff-group');
assert.equal(staff.children.length,1,'staff chat remains supported');
staff.dataset.emojiChat='staff-direct';show('staff-direct');
assert.equal(staff.children.length,1);
assert.doesNotMatch(read('admin.html'),/emoji-broadcast\.js/);
assert.doesNotMatch(read('admin.html'),/<option value="public-chat">/);
for(const name of ['index.html','sw.js'])assert.match(read(name),/emoji-broadcast\.js\?v=public-chat-off1/);
assert.match(source,/chatSelected = current\.target === 'public-chat'/,'old settings remain stoppable');
console.log('PASS: public-chat emoji broadcast disabled, other destinations retained, cache versions aligned');
