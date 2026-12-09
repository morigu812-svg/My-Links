// Build the actual existing LINK BASE application, not the synthetic Finder demo.
// This command packages code only. It never modifies a live server, GAS deployment,
// firewall, database, credentials, external storage, or the active release symlink.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,lstatSync,readdirSync,realpathSync,copyFileSync,openSync,readSync,closeSync,rmSync} from 'node:fs';
import {dirname,resolve,join,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(import.meta.url);
const {isPublic,requiredAssets,required}=require('../../scripts/build-public.cjs');
const manifestName='release.json';
const apiFiles=[
  'server.mjs','demo-auth.mjs','demo-sheets.mjs','demo-communications.mjs','demo-surveys.mjs','demo-entertainment.mjs',
  'migration-check.mjs','demo-persistence.mjs','demo-backup.mjs','rehearsal-status.mjs','core-store.mjs','core-rpc.mjs',
  'core-backup.mjs','core-recovery.mjs','legacy/rehearsal-set.mjs','legacy/link-schema.mjs','legacy/auxiliary-schema.mjs',
  'legacy/engagement-schema.mjs','legacy/game-ranking-schema.mjs','legacy/world-ranking-schema.mjs',
  'legacy/game-save-archive.mjs','legacy/world-save-archive.mjs','legacy/core-import.mjs','legacy/core-engagement.mjs',
  'Dockerfile','.dockerignore',
];
const gasFiles=['Code.gs','bridge.html'];
const fixed=[...apiFiles.map(p=>'api/'+p),...gasFiles.map(p=>'gas/'+p)].sort();
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024}).trim();
function cleanCommit(){
  if(git(['status','--porcelain','--untracked-files=no']))throw Error('Commit or reconcile tracked modifications before packaging');
  const commit=git(['rev-parse','HEAD']);if(!/^[0-9a-f]{40}$/.test(commit))throw Error('Invalid Git commit');
  return commit;
}
function pathCheck(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||dirname(path)===path)throw Error('Use a canonical absolute destination');
}
function privateDirectory(path){
  pathCheck(path);const s=lstatSync(path);
  if(!s.isDirectory()||realpathSync(path)!==path||(s.mode&0o077)!==0||(process.getuid&&s.uid!==process.getuid()))
    throw Error('Use a private operator-owned directory');
}
function regular(path){
  const s=lstatSync(path);
  if(!s.isFile()||s.nlink!==1||realpathSync(path)!==path)throw Error('Non-regular or linked release file');
  return s;
}
function hash(path){
  const s=regular(path),fd=openSync(path,'r'),buf=Buffer.allocUnsafe(1024*1024),h=createHash('sha256');
  let total=0;
  try{for(;;){const n=readSync(fd,buf,0,buf.length,null);if(!n)break;total+=n;h.update(buf.subarray(0,n));}}
  finally{closeSync(fd);}
  if(total!==s.size||regular(path).size!==s.size)throw Error('File changed while packaging');
  return {size:total,sha256:h.digest('hex')};
}
function walk(directory,base=directory){
  const result=[];
  for(const name of readdirSync(directory)){
    const p=join(directory,name),s=lstatSync(p);
    if(s.isDirectory()&&realpathSync(p)===p)result.push(...walk(p,base));
    else{regular(p);result.push(relative(base,p).split(sep).join('/'));}
  }
  return result.sort();
}
function allowed(path){
  return fixed.includes(path)||path.startsWith('public/')&&isPublic(path.slice(7));
}
function copy(source,destination){
  regular(source);mkdirSync(dirname(destination),{recursive:true,mode:0o700});copyFileSync(source,destination);
}
function bridgeTrustsOrigin(source,origin){
  if(!origin)return null;
  const list=source.match(/const ALLOWED_ORIGINS\s*=\s*\[([\s\S]*?)\];/);
  if(!list)throw Error('Original bridge allowlist not found');
  const origins=[...list[1].matchAll(/['"](https:\/\/[^'"]+)['"]/g)].map(x=>x[1]);
  return origins.includes(origin);
}
function validOrigin(origin){
  if(origin===null)return;
  try{const url=new URL(origin);if(url.protocol==='https:'&&url.origin===origin&&url.username===''&&url.password==='')return;}catch{}
  throw Error('Use an exact HTTPS origin, without path or credentials');
}
export function verifyRelease(directory){
  privateDirectory(directory);
  const mp=join(directory,manifestName),stat=regular(mp);
  if(stat.size<1||stat.size>16*1024*1024)throw Error('Invalid release manifest size');
  const m=JSON.parse(readFileSync(mp,'utf8'));
  if(!exact(m,['format','version','commit','origin','bridgeSourceAllowsOrigin','files'])||m.format!=='link-base-release'||m.version!==1||
    typeof m.commit!=='string'||!/^[a-f0-9]{40}$/.test(m.commit)||!Array.isArray(m.files)||m.files.length<1||m.files.length>100000)
    throw Error('Invalid release manifest');
  validOrigin(m.origin);
  if(m.bridgeSourceAllowsOrigin!==bridgeTrustsOrigin(readFileSync(join(directory,'gas','bridge.html'),'utf8'),m.origin))
    throw Error('Bridge origin report mismatch');
  const paths=m.files.map(f=>f?.path);
  if(new Set(paths).size!==paths.length||paths.some(p=>typeof p!=='string'||!allowed(p))||
    !fixed.every(p=>paths.includes(p))||!required.every(p=>paths.includes('public/'+p)))
    throw Error('Release file allowlist mismatch');
  if(JSON.stringify(walk(directory))!==JSON.stringify([...paths,manifestName].sort()))throw Error('Missing or unexpected release contents');
  for(const f of m.files){
    if(!exact(f,['path','size','sha256'])||!Number.isSafeInteger(f.size)||f.size<0||
       typeof f.sha256!=='string'||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('Invalid release file metadata');
    const actual=hash(join(directory,f.path));
    if(actual.size!==f.size||actual.sha256!==f.sha256)throw Error('Release checksum mismatch: '+f.path);
  }
  return {commit:m.commit,publicFiles:paths.filter(p=>p.startsWith('public/')).length,apiFiles:apiFiles.length,
    gasFiles:gasFiles.length,origin:m.origin,bridgeSourceAllowsOrigin:m.bridgeSourceAllowsOrigin,activated:false};
}
export function prepareRelease(destination,origin=null){
  pathCheck(destination);privateDirectory(dirname(destination));validOrigin(origin);
  const commit=cleanCommit();
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024}).split('\0').filter(Boolean);
  const publicFiles=requiredAssets(tracked);
  const trackedSet=new Set(tracked);
  for(const path of [...apiFiles.map(p=>'oracle/'+p),...gasFiles])if(!trackedSet.has(path))throw Error('Required deployment source is not tracked');
  // The original production build maintains the application's public allowlist.
  execFileSync(process.execPath,['scripts/build-public.cjs'],{cwd:root,stdio:'inherit'});
  if(cleanCommit()!==commit)throw Error('Source commit changed during build');
  const dist=join(root,'dist');
  if(JSON.stringify(walk(dist))!==JSON.stringify([...publicFiles,'.linkbase-build'].sort()))throw Error('Unexpected public build output');
  mkdirSync(destination,{mode:0o700});
  try{
    for(const path of publicFiles)copy(join(dist,path),join(destination,'public',path));
    for(const path of apiFiles)copy(join(root,'oracle',path),join(destination,'api',path));
    for(const path of gasFiles)copy(join(root,path),join(destination,'gas',path));
    const files=walk(destination).map(path=>({path,...hash(join(destination,path))}));
    const bridgeSourceAllowsOrigin=bridgeTrustsOrigin(readFileSync(join(destination,'gas','bridge.html'),'utf8'),origin);
    writeFileSync(join(destination,manifestName),JSON.stringify({format:'link-base-release',version:1,commit,origin,bridgeSourceAllowsOrigin,files},null,2)+'\n',{mode:0o600,flag:'wx'});
    if(cleanCommit()!==commit)throw Error('Source commit changed during packaging');
    return verifyRelease(destination);
  }catch(error){rmSync(destination,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [command,...args]=process.argv.slice(2);
  try{
    if(command==='prepare'&&(args.length===1||args.length===2))console.log(JSON.stringify(prepareRelease(args[0],args[1]||null),null,2));
    else if(command==='verify'&&args.length===1)console.log(JSON.stringify(verifyRelease(args[0]),null,2));
    else throw Error('Usage: release.mjs prepare NEW_PRIVATE_DIR [HTTPS_ORIGIN] | verify PRIVATE_RELEASE_DIR');
  }catch(error){console.error('Release preparation stopped: '+error.message);process.exitCode=1;}
}
