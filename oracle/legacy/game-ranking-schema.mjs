// Offline rehearsal of the legacy GAS common ranking, not a score submission API.
// No production identity, bot credentials, network access, game saves or score authorization.
export const GAS_RANKING_BOARDS=Object.freeze([
  '2048','block-blast:classic','block-blast:gems','chess','othello','shogi',
  'suika:normal','suika:slippery','garden-gnome','pacman','floppy2048:easy',
  'floppy2048:normal','floppy2048:hard','floppy2048:extreme','floppy-bird',
  'tetris:normal','tetris:sand',
]);
export const GAS_RANKING_HEADERS=Object.freeze(['送信ID','ニックネーム（JSON）','記録','受付日時']);
const appId=1279411277,limit=50,maxRecords=10000,maxBytes=4*1024*1024;
const fields=['board','id','name','score','createdAt'];
const boards=new Set(GAS_RANKING_BOARDS),cpuBoards=new Set(['chess','othello','shogi']);
const validId=v=>typeof v==='string'&&/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(v);
const validName=v=>typeof v==='string'&&v.isWellFormed()&&v.length<=80&&v===v.trim()&&
  Array.from(v).length>=1&&Array.from(v).length<=24&&!/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&
  Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function valid(record){
  return record&&typeof record==='object'&&!Array.isArray(record)&&Object.keys(record).length===fields.length&&
    fields.every(k=>Object.hasOwn(record,k))&&boards.has(record.board)&&validId(record.id)&&validName(record.name)&&
    Number.isSafeInteger(record.score)&&record.score>=0&&
    (!cpuBoards.has(record.board)||(record.score>=1&&record.score<=20))&&validDate(record.createdAt);
}
function validate(records){
  if(!Array.isArray(records)||records.length>maxRecords)throw Error('Unsupported ranking record count');
  const seen=new Set();let bytes=0;
  for(let i=0;i<records.length;i++){
    const r=records[i];
    if(!valid(r))throw Error('Invalid normalized ranking record at row '+(i+1));
    const key=r.board+'/'+r.id;
    if(seen.has(key))throw Error('Duplicate ranking submission at row '+(i+1));
    seen.add(key);bytes+=Buffer.byteLength(JSON.stringify(r));
    if(bytes>maxBytes)throw Error('Ranking fixture exceeds size limit');
  }
}
const boardCheck=GAS_RANKING_BOARDS.map(v=>"'"+v+"'").join(',');
const ddl="CREATE TABLE legacy_gas_ranking (position INTEGER PRIMARY KEY CHECK(position>=0), board TEXT NOT NULL CHECK(board IN ("+boardCheck+")), submission_id TEXT NOT NULL, name TEXT NOT NULL CHECK(length(name)>0), score INTEGER NOT NULL CHECK(score>=0 AND score<=9007199254740991), created_at TEXT NOT NULL, UNIQUE(board,submission_id), CHECK(board NOT IN ('chess','othello','shogi') OR score BETWEEN 1 AND 20)) STRICT";
const indexDDL='CREATE INDEX legacy_gas_rank_order ON legacy_gas_ranking(board,score DESC,created_at,position)';
function version(db){
  return [db.prepare('PRAGMA application_id').get().application_id,db.prepare('PRAGMA user_version').get().user_version];
}
function requireSchema(db){
  const [id,v]=version(db);
  if(id!==appId||v!==1)throw Error('Unexpected ranking database version');
  const schema=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  if(schema.length!==2||!schema.some(r=>r.type==='table'&&r.name==='legacy_gas_ranking'&&r.sql===ddl)||
     !schema.some(r=>r.type==='index'&&r.name==='legacy_gas_rank_order'&&r.sql===indexDDL))throw Error('Unexpected ranking database schema');
}
export function initializeGasRankingSchema(db){
  db.exec('BEGIN IMMEDIATE');
  try{
    const [id,v]=version(db);
    if(id!==0||v!==0||db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n!==0)throw Error('Rehearsal requires a new empty database');
    db.exec(ddl+'; '+indexDDL+'; PRAGMA application_id='+appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function read(db){
  const rows=db.prepare('SELECT position,board,submission_id,name,score,created_at FROM legacy_gas_ranking ORDER BY position LIMIT '+(maxRecords+1)).all();
  const records=rows.map((r,i)=>{
    if(r.position!==i)throw Error('Unexpected ranking record order');
    return {board:r.board,id:r.submission_id,name:r.name,score:r.score,createdAt:r.created_at};
  });
  validate(records);return records;
}
export function readGasRankingSchema(db){
  requireSchema(db);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Ranking integrity check failed');
  return read(db);
}
export function insertGasRankingFixture(db,records){
  requireSchema(db);validate(records);
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT count(*) AS n FROM legacy_gas_ranking').get().n!==0)throw Error('Rehearsal table must be empty');
    const insert=db.prepare('INSERT INTO legacy_gas_ranking VALUES (?,?,?,?,?,?)');
    records.forEach((r,i)=>insert.run(i,r.board,r.id,r.name,r.score,r.createdAt));
    const restored=read(db);
    const expected=records.map(r=>Object.fromEntries(fields.map(k=>[k,r[k]])));
    if(JSON.stringify(restored)!==JSON.stringify(expected))throw Error('Ranking round-trip mismatch');
    db.exec('COMMIT');
    return {records:restored.length,divisions:boards.size};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
// Fixture projection reproduces the old list response, without submission identifiers.
// Never use as an authorization or proof of an actual player's result.
export function fixtureGasRanking(db,board){
  if(!boards.has(board))throw Error('Unknown ranking division');
  const records=readGasRankingSchema(db);
  return records.filter(r=>r.board===board)
    .sort((a,b)=>b.score-a.score||a.createdAt.localeCompare(b.createdAt))
    .slice(0,limit)
    .map((r,i)=>({rank:i+1,name:r.name,score:r.score,createdAt:r.createdAt}));
}
