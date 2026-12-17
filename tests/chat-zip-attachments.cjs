const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('Code.gs');
function extract(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
const constants=extract('const STAFF_ATTACHMENT_INLINE_MAX_BYTES =','function staffAttachmentFolder_()');
const validators=extract('function validateStaffAttachmentMeta_(payload)','/** 投稿とファイルを1回');
const signature=extract('function validateAttachmentSignature_(bytes, ext)','// Staff chat never falls back');
const zero=(n)=>Array(n).fill(0);
const normal=[80,75,3,4,...zero(26)];
const empty=[80,75,5,6,...zero(18)];
const files={normal,empty,invalid:[80,75,0,0,...zero(26)],short:[80,75,3,4],signed:[80,75,3,4,-1,...zero(25)]};
const encoded={normal:'UEsDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',empty:'UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==',invalid:'UEsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',short:'UEsDBA==',signed:'UEsDBP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'};
const mockBytes=Object.fromEntries(Object.entries(encoded).map(([name,value])=>[value,files[name]]));
const api=new Function('Utilities',constants+validators+signature+';return {validateStaffAttachmentMeta_,validateStaffAttachment_,validateAttachmentSignature_};')({base64Decode:value=>mockBytes[value]});
const max=40*1024*1024;
for(const name of ['test.zip','資料.ZIP']){
 for(const mime of ['application/zip','application/x-zip-compressed','application/x-zip','application/octet-stream','']){
  const meta=api.validateStaffAttachmentMeta_({name,mime,size:max});
  assert.equal(meta.mime,'application/zip');assert.equal(meta.ext,'zip');assert.equal(meta.size,max);
 }
}
const reject=(fn,pattern)=>assert.throws(fn,pattern);
reject(()=>api.validateStaffAttachmentMeta_({name:'x.zip',mime:'image/png',size:22}),/一致しません/);
reject(()=>api.validateStaffAttachmentMeta_({name:'x.zip',mime:'application/zip',size:max+1}),/40 MiB/);
reject(()=>api.validateStaffAttachmentMeta_({name:'x.zip',size:0}),/40 MiB/);
reject(()=>api.validateStaffAttachmentMeta_({name:'x.exe',mime:'application/zip',size:30}),/添付できません/);
reject(()=>api.validateStaffAttachmentMeta_({name:'x.rar',mime:'application/zip',size:30}),/添付できません/);
for(const name of ['normal','empty','signed']){
 const data=api.validateStaffAttachment_({name:'archive.zip',mime:'application/zip',size:files[name].length,base64:encoded[name]});
 assert.equal(data.mime,'application/zip');assert.equal(data.bytes,files[name]);assert.equal(data.size,files[name].length);
}
for(const name of ['invalid','short'])reject(()=>api.validateStaffAttachment_({name:'archive.zip',size:files[name].length,base64:encoded[name]}),/ZIPファイル/);
reject(()=>api.validateStaffAttachment_({name:'archive.zip',size:normal.length+1,base64:encoded.normal}),/ファイルサイズ/);
reject(()=>api.validateStaffAttachment_({name:'archive.zip',size:2*1024*1024+1,base64:encoded.normal}),/分割アップロード/);
api.validateAttachmentSignature_([80,75,3,4,...zero(1024*1024-4)],'zip');
assert.equal(api.validateStaffAttachmentMeta_({name:'file.pdf',mime:'application/pdf',size:20}).mime,'application/pdf');
assert.equal(api.validateStaffAttachmentMeta_({name:'file.docx',size:30}).ext,'docx');
// The two existing resumable upload routes share the ZIP metadata and first-chunk checks.
const staffStart=extract('function startStaffChatLargeUpload(','function appendStaffChatLargeUploadChunk(');
const staffChunk=extract('function appendStaffChatLargeUploadChunk(','function finishStaffChatLargeUpload(');
const visitorUpload=extract('function visitorDmUpload_(','/* Filter access reports');
for(const s of [staffStart,visitorUpload])assert.ok(s.includes('validateStaffAttachmentMeta_('));
for(const s of [staffChunk,visitorUpload])assert.ok(s.includes('if (offset === 0) validateAttachmentSignature_('));
assert.ok(extract('function sendStaffChatAttachment(','function staffLargeUploadKey_(').includes('validateStaffAttachment_(payload)'));
assert.ok(read('admin-page.js').match(/staffAllowedExtensions = new Set\(\[[^\]]*'zip'/));
assert.ok(read('admin.html').match(/id="staffAttachmentInput"[^>]*\.zip/));
assert.ok(read('visitor-direct-chat.js').match(/fileInput\.accept = '[^']*\.zip/));
assert.ok(read('admin-page.js').includes('anchor.download = result.name'));
assert.ok(read('visitor-direct-chat.js').includes('download.download = item.attachment.name'));
const html=read('admin.html'),index=read('index.html'),sw=read('sw.js');
const versioned=(source,filename)=>{const match=source.match(new RegExp(filename.replace('.', '\\.')) .source+'\\?v=[a-zA-Z0-9_.-]+');assert.ok(match,filename);return match[0]};
const adminAsset=versioned(html,'admin-page.js'),directAsset=versioned(html,'visitor-direct-chat.js');assert.equal(versioned(index,'visitor-direct-chat.js'),directAsset);assert.ok(sw.includes(adminAsset)&&sw.includes(directAsset));
console.log('PASS: ZIP metadata aliases, size caps, signature, inline transfer, first-chunk guard, both chat routes, existing download and version wiring');
