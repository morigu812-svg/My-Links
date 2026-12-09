// Offline, synthetic-only rehearsal of the three world-game score tables.
// No live player IDs, secret hashes, runs, credentials or score submission API.
// The original ranking service remains the authority for player and run verification.
export const WORLD_GAMES=Object.freeze(['neon-race','quarry','flow-foundry']);
const games=new Set(WORLD_GAMES);
const appId=1279411278,limit=50,maxPlayers=1000,maxScores=3000,maxBytes=4*1024*1024;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const nickname=v=>typeof v==='string'&&v.isWellFormed()&&v.trim()===v&&Array.from(v).length>=1&&Array.from(v).length<=20&&!/[\x00-\x1f\x7f-\x9f]|https?:\/\//.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function validWorldScore(game,score){
  if(!games.has(game)||!Number.isSafeInteger(score)||score<=0||score>1000000000)return false;
  if(game==='neon-race')return score<=999999000;
  if(game==='flow-foundry')return score%100>=1&&score%100<=51;
  return true;
}
const tables=Object.freeze({
  fixture_world_players:'CREATE TABLE fixture_world_players (position INTEGER PRIMARY KEY CHECK(position>=0), id TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL CHECK(length(nickname) BETWEEN 1 AND 20)) STRICT',
  fixture_world_scores:"CREATE TABLE fixture_world_scores (position INTEGER PRIMARY KEY CHECK(position>=0), player_id TEXT NOT NULL REFERENCES fixture_world_players(id), game TEXT NOT NULL CHECK(game IN ('neon-race','quarry','flow-foundry')), mode TEXT NOT NULL CHECK(mode='normal'), score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 1000000000), updated_at TEXT NOT NULL, UNIQUE(player_id,game,mode), CHECK(game<>'neon-race' OR score<=999999000), CHECK(game<>'flow-foundry' OR score%100 BETWEEN 1 AND 51)) STRICT",
});
const indexDDL='CREATE INDEX fixture_world_rank_order ON fixture_world_scores(game,mode,score DESC,updated_at,player_id)';
function version(db){
  return [db.prepare('PRAGMA application_id').get().application_id,db.prepare('PRAGMA user_version').get().user_version];
}
function requireSchema(db){
  const [id,v]=version(db);
  if(id!==appId||v!==1)throw Error('Unexpected world ranking database version');
  const schema=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(schema.length!==3||!schema.some(r=>r.type==='index'&&r.name==='fixture_world_rank_order'&&r.sql===indexDDL)||
     !Object.entries(tables).every(([name,sql])=>schema.some(r=>r.type==='table'&&r.name===name&&r.sql===sql)))
    throw Error('Unexpected world ranking database schema');
}
function validate(snapshot){
  if(!exact(snapshot,['players','scores'])||!Array.isArray(snapshot.players)||snapshot.players.length>maxPlayers||
     !Array.isArray(snapshot.scores)||snapshot.scores.length>maxScores)throw Error('Unsupported world ranking fixture');
  const ids=new Set(),scores=new Set();
  for(const p of snapshot.players){
    if(!exact(p,['id','nickname'])||!uuid(p.id)||!nickname(p.nickname)||ids.has(p.id))throw Error('Invalid or duplicate fixture player');
    ids.add(p.id);
  }
  for(let i=0;i<snapshot.scores.length;i++){
    const s=snapshot.scores[i];
    if(!exact(s,['playerId','game','mode','score','updatedAt'])||!ids.has(s.playerId)||s.mode!=='normal'||
       !validWorldScore(s.game,s.score)||!date(s.updatedAt))throw Error('Invalid or unresolved world score at row '+(i+1));
    const key=s.playerId+'/'+s.game+'/'+s.mode;
    if(scores.has(key))throw Error('Duplicate world score at row '+(i+1));
    scores.add(key);
  }
  if(Buffer.byteLength(JSON.stringify(snapshot))>maxBytes)throw Error('World ranking fixture exceeds size limit');
}
export function initializeWorldRankingSchema(db){
  db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
  try{
    const [id,v]=version(db);
    if(id!==0||v!==0||db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n!==0)throw Error('Rehearsal requires a new empty database');
    db.exec(Object.values(tables).join(';')+'; '+indexDDL+'; PRAGMA application_id='+appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function read(db){
  const select=(table,columns,max)=>db.prepare('SELECT position,'+columns+' FROM '+table+' ORDER BY position LIMIT '+(max+1)).all().map((r,i)=>{
    if(r.position!==i)throw Error('Unexpected world ranking record order');
    return r;
  });
  const snapshot={
    players:select('fixture_world_players','id,nickname',maxPlayers).map(r=>({id:r.id,nickname:r.nickname})),
    scores:select('fixture_world_scores','player_id,game,mode,score,updated_at',maxScores).map(r=>({playerId:r.player_id,game:r.game,mode:r.mode,score:r.score,updatedAt:r.updated_at})),
  };
  validate(snapshot);return snapshot;
}
export function readWorldRankingSchema(db){
  requireSchema(db);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok'||db.prepare('PRAGMA foreign_key_check').all().length)throw Error('World ranking integrity check failed');
  return read(db);
}
export function insertWorldRankingFixture(db,snapshot){
  requireSchema(db);validate(snapshot);
  db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
  try{
    if(Object.keys(tables).some(t=>db.prepare('SELECT count(*) AS n FROM '+t).get().n!==0))throw Error('Rehearsal tables must be empty');
    const p=db.prepare('INSERT INTO fixture_world_players VALUES (?,?,?)');
    const s=db.prepare('INSERT INTO fixture_world_scores VALUES (?,?,?,?,?,?)');
    snapshot.players.forEach((r,i)=>p.run(i,r.id,r.nickname));
    snapshot.scores.forEach((r,i)=>s.run(i,r.playerId,r.game,r.mode,r.score,r.updatedAt));
    const restored=read(db);
    const expected={players:snapshot.players.map(r=>({id:r.id,nickname:r.nickname})),
      scores:snapshot.scores.map(r=>({playerId:r.playerId,game:r.game,mode:r.mode,score:r.score,updatedAt:r.updatedAt}))};
    if(JSON.stringify(restored)!==JSON.stringify(expected))throw Error('World ranking round-trip mismatch');
    db.exec('COMMIT');return {players:restored.players.length,scores:restored.scores.length,games:games.size};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
// Local comparison against the existing ranking SQL; no player IDs in the projection.
export function fixtureWorldRanking(db,game,mode='normal'){
  if(!games.has(game)||mode!=='normal')throw Error('Unknown world ranking division');
  readWorldRankingSchema(db);
  return db.prepare('SELECT dense_rank() OVER (ORDER BY s.score DESC) AS rank,p.nickname,s.score,s.updated_at FROM fixture_world_scores s JOIN fixture_world_players p ON p.id=s.player_id WHERE s.game=? AND s.mode=? ORDER BY s.score DESC,s.updated_at,p.id LIMIT '+limit).all(game,mode)
    .map(r=>({rank:r.rank,nickname:r.nickname,score:r.score,updated_at:r.updated_at}));
}
