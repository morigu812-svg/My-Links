// Offline only. No production record loading and no server management privileges.
import {createRehearsalSet,inspectRehearsalSet,backupRehearsalSet,restoreRehearsalSet} from './rehearsal-set.mjs';
import {makeRehearsalFixture} from './rehearsal-fixture.mjs';
const [command,...args]=process.argv.slice(2);
try{
  let result;
  if(command==='create'&&args.length===1)result=createRehearsalSet(args[0],makeRehearsalFixture());
  else if(command==='inspect'&&args.length===1)result=inspectRehearsalSet(args[0]);
  else if(command==='backup'&&args.length===2)result=backupRehearsalSet(...args);
  else if(command==='restore'&&args.length===2)result=restoreRehearsalSet(...args);
  else throw Error('Usage: node rehearsal-cli.mjs create|inspect DIRECTORY or backup|restore SOURCE NEW_DESTINATION (absolute paths; offline only)');
  console.log(JSON.stringify(result,null,2));
}catch(error){
  // Error messages contain only schema-level details, not fixture rows.
  console.error('Offline rehearsal failed: '+error.message);
  process.exitCode=1;
}
