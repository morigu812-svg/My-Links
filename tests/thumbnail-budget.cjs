const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'../assets/site-thumbnails');
const files=fs.readdirSync(root).filter(name=>name.endsWith('.webp'));
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../site-thumbnails.js'),'utf8');
const base='https://example.org/My-Links/assets/site-thumbnails/';
const cardUrl=vm.runInNewContext(source.slice(source.indexOf('const cardVariants='),source.indexOf('function customUrl'))+';cardUrl',{URL,assetBase:new URL(base)});
let bytes=0,pixels=0;
for(const name of files){
 const served=cardUrl(base+name);
 assert.ok(served===base+name||served===base+'cards/'+name);
 const data=fs.readFileSync(path.join(root,served.slice(base.length)));
 assert.equal(data.toString('ascii',0,4),'RIFF',name);
 assert.equal(data.toString('ascii',8,16),'WEBPVP8 ',name);
 const width=data.readUInt16LE(26)&0x3fff,height=data.readUInt16LE(28)&0x3fff;
 assert.ok(width<=720&&height<=720,name+' is larger than the card image budget');
 bytes+=data.length;pixels+=width*height;
}
assert.ok(files.length>=70,'the existing artwork remains present');
assert.ok(bytes<6*1024*1024,'artwork transfer exceeds the 6 MiB budget');
assert.ok(pixels*4<180*1024*1024,'decoded artwork exceeds the memory budget');
assert.match(source,/image\.loading='lazy';image\.decoding='async'/);
assert.match(source,/\?v=lite720/);
console.log('PASS thumbnail size budget:',files.length,'images,',Math.round(bytes/1024/1024*10)/10,'MiB');
