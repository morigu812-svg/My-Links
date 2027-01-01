const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/../admin-page.js','utf8'),start=html.indexOf('  function updatePasswordPrefixMode()'),end=html.indexOf("  authField.addEventListener('input'",start);assert(start>=0&&end>start);const code=html.slice(start,end);
function form(pilot){const nodes={authEmailGroup:{hidden:false},authEmail:{required:true}};const c={staffAuthPilot:pilot,authField:{value:''},authDescription:{textContent:'normal'},$:id=>nodes[id]};vm.createContext(c);vm.runInContext(code,c);return {c,nodes};}
test('K: prefix removes email validation in the Supabase login form without a mode button',()=>{const {c,nodes}=form(true);c.authField.value='K:secret';c.updatePasswordPrefixMode();assert(nodes.authEmailGroup.hidden);assert(!nodes.authEmail.required);assert(c.authDescription.textContent.includes('アクティビティ'))});
test('removing K: restores ordinary account validation',()=>{const {c,nodes}=form(true);c.authField.value='K:secret';c.updatePasswordPrefixMode();c.authField.value='ordinary';c.updatePasswordPrefixMode();assert(!nodes.authEmailGroup.hidden);assert(nodes.authEmail.required)});
test('lowercase k is not treated as the audit mode selector',()=>{const {c,nodes}=form(true);c.authField.value='k:secret';c.updatePasswordPrefixMode();assert(nodes.authEmail.required);assert(!nodes.authEmailGroup.hidden)});
test('password-only normal login does not gain an extra mode or email requirement',()=>{const {c,nodes}=form(false);nodes.authEmailGroup.hidden=true;nodes.authEmail.required=false;c.authField.value='K:secret';c.updatePasswordPrefixMode();assert(nodes.authEmailGroup.hidden);assert(!nodes.authEmail.required);assert.equal(c.authDescription.textContent,'normal')});


test('URL-shaped input leaves the login form in ordinary password mode',()=>{
 const {c,nodes}=form(true);
 c.authField.value='https://example.org/';c.updatePasswordPrefixMode();
 assert.equal(nodes.authEmailGroup.hidden,false);
 assert.equal(nodes.authEmail.required,true);
 assert.doesNotMatch(c.authDescription.textContent,/URL/);
});
