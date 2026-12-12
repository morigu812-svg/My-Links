/* Run standalone regressions separately; retain a nonzero exit code for failures. */
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browser=process.argv.includes('--browser');
const dirs=browser?['tests/browser']:['tests','regression-tests','virtual/arcade/games/board-games'];
const files=dirs.flatMap(dir=>fs.readdirSync(path.join(root,dir),{withFileTypes:true}).filter(e=>e.isFile()&&/\.(?:cjs|mjs)$/.test(e.name)).map(e=>dir+'/'+e.name)).filter(p=>p!=='tests/recent-regressions.cjs').sort();
if(!files.length)throw Error('No tests found');
if(browser)require.resolve('playwright');
const failed=[];
for(const file of files){
 console.log('\n=== '+file+' ===');
 const r=spawnSync(process.execPath,[file],{cwd:root,stdio:'inherit',timeout:browser?600000:180000});
 if(r.status!==0){if(r.error)console.error(r.error.message);failed.push(file);}
}
console.log('\n'+(files.length-failed.length)+'/'+files.length+' passed');
if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}
