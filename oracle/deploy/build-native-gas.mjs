// Produce one installable backend file. No credentials or remote mutations.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
const root=resolve(new URL('../../',import.meta.url).pathname);
const dest=process.argv[2];
if(!dest)throw Error('Usage: node oracle/deploy/build-native-gas.mjs NEW_OUTPUT_DIRECTORY');
let backend=readFileSync(join(root,'Code.gs'),'utf8');
const begin=backend.indexOf('function doGet(e) {'),end=backend.indexOf('\n/**',begin);
if(begin<0||end<0)throw Error('Original GAS entry point not found');
backend=backend.slice(0,begin)+'function doGet(e) { return oracleMainDoGet_(e); }\n'+backend.slice(end);
const ui=readFileSync(join(root,'oracle/gas/live/Ui.gs'),'utf8')+'\n'+readFileSync(join(root,'oracle/gas/live/FinishSetup.gs'),'utf8');
mkdirSync(resolve(dest),{mode:0o700});
writeFileSync(join(resolve(dest),'Code.gs'),backend+'\n'+ui,{mode:0o600,flag:'wx'});
console.log('Native GAS backend prepared. Deployment, matching private RPC settings and verified data activation are still required.');
