/* Opt-in static build. Keep server source and internal operational files out of dist. */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'), marker='.linkbase-build';
function isPublic(file){
 if(typeof file!=='string'||file.includes('\\')||file.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')))return false;
 if(file==='assets/link-base-reader.zip')return true;
 if(!file.includes('/'))return /^(?:[^/]+\.(?:html|css|js|mjs|svg|png|jpe?g|webp|ico|webmanifest)|robots\.txt|sitemap\.xml|site-thumbnails-manifest\.json)$/i.test(file)&&!/\.(?:test|spec)\.[^.]+$/i.test(file);
 if(file==='assets/site-thumbnails/prompts.json')return false;
 return /^(?:assets|audio|virtual)\//.test(file)&&/\.(?:html|css|js|mjs|svg|png|jpe?g|webp|gif|ico|json|mp3|wav|ogg|m4a|woff2?|wasm|webmanifest|txt)$/i.test(file)&&!/(?:^|\/)(?:tests?|regression-tests|docs|node_modules)\//i.test(file)&&!/\.(?:test|spec)\.[^.]+$/i.test(file);
}
const required=['index.html','admin.html','admin-audit.html','bridge.html','memos.html','sw.js','manifest.webmanifest','index-page.js','admin-page.js','ui-qrcode-loader.js','ui-qrcode.js','audio/bgm/playlist.json','virtual/index.html','virtual/arcade/index.html'];
function requiredAssets(files){const selected=new Set(files.filter(isPublic));for(const name of required)if(!selected.has(name))throw Error('Missing runtime file: '+name);return [...selected].sort();}
function adminRedirect(host,file){
 if(!host.endsWith('.onrender.com')||host==='link-base2.onrender.com')return null;
 const url='https://link-base2.onrender.com/'+file;
 return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url='+url+'"><title>LINK BASE</title></head><body><a href="'+url+'">管理者画面へ移動</a></body></html>';
}
function build(){
 const files=requiredAssets(execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean));
 const target=path.join(root,'dist');
 if(fs.existsSync(target)&&(!fs.lstatSync(target).isDirectory()||!fs.existsSync(path.join(target,marker))))throw Error('Refusing to replace unmanaged dist');
 const staging=fs.mkdtempSync(path.join(root,'.dist-stage-'));
 try{
  for(const file of files){const source=path.join(root,file),dest=path.join(staging,file);if(!fs.lstatSync(source).isFile())throw Error('Nonregular file: '+file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);}
  const host=process.env.RENDER_EXTERNAL_HOSTNAME||(process.env.RENDER_EXTERNAL_URL?new URL(process.env.RENDER_EXTERNAL_URL).hostname:'');
  for(const file of ['admin.html','admin-audit.html']){
   const redirect=adminRedirect(host,file);
   if(redirect)fs.writeFileSync(path.join(staging,file),redirect);
  }
  if(process.env.LINK_BASE_PRODUCTION_ROUTING==='1'){
   const index=path.join(staging,'index.html');
   const html=fs.readFileSync(index,'utf8');
   if(!html.includes('const productionRouting=false;'))throw Error('Missing routing switch');
   fs.writeFileSync(index,html.replace('const productionRouting=false;','const productionRouting=true;'));
  }
  // Public API origin only; the private Render API key must never enter dist.
  if(process.env.ROUTER_PUBLIC_ORIGIN){
   const u=new URL(process.env.ROUTER_PUBLIC_ORIGIN);
   if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('ROUTER_PUBLIC_ORIGIN must be an HTTPS origin');
   fs.writeFileSync(path.join(staging,'routing-config.js'),'window.LINK_BASE_ROUTER_ORIGIN='+JSON.stringify(u.origin)+';\n');
  }
  fs.writeFileSync(path.join(staging,marker),'Generated build\n');
  if(fs.existsSync(target))fs.rmSync(target,{recursive:true,force:true});
  fs.renameSync(staging,target);console.log('Built dist: '+files.length+' runtime files');
 }finally{if(fs.existsSync(staging))fs.rmSync(staging,{recursive:true,force:true});}
}
module.exports={adminRedirect,isPublic,requiredAssets,required};if(require.main===module)build();
