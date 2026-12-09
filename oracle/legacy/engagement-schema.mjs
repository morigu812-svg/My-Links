// Offline fixture-only model for VisitorFavorites and LinkViewCounts.
// No API, live spreadsheet import, identity verification, raw click logs or user ranking.
// The existing GAS session and link visibility decisions remain authoritative.
export const FAVORITE_HEADERS=Object.freeze(['利用者','リンクID']);
export const VIEW_HEADERS=Object.freeze(['リンクID','閲覧数','公開']);
const appId=1279411276;
const limit=10000,maxLinks=1000;
const isId=v=>typeof v==='string'&&v.length>0&&v.length<=200&&v.trim().length>0&&v.isWellFormed()&&!v.includes('\0');
const isProfile=v=>typeof v==='string'&&/^visitor-[0-9a-f]{64}$/.test(v);
const isCount=v=>Number.isSafeInteger(v)&&v>=0;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const tables=Object.freeze({
  fixture_links:'CREATE TABLE fixture_links (position INTEGER PRIMARY KEY CHECK(position>=0), id TEXT NOT NULL UNIQUE CHECK(length(id)>0)) STRICT',
  visitor_favorites:'CREATE TABLE visitor_favorites (position INTEGER PRIMARY KEY CHECK(position>=0), profile TEXT NOT NULL, link_id TEXT NOT NULL REFERENCES fixture_links(id), UNIQUE(profile,link_id)) STRICT',
  link_view_counts:'CREATE TABLE link_view_counts (position INTEGER PRIMARY KEY CHECK(position>=0), link_id TEXT NOT NULL UNIQUE REFERENCES fixture_links(id), count INTEGER NOT NULL CHECK(count>=0), public INTEGER NOT NULL CHECK(public IN (0,1))) STRICT',
});
function version(db){return [db.prepare('PRAGMA application_id').get().application_id,db.prepare('PRAGMA user_version').get().user_version];}
function requireSchema(db){
  const [id,v]=version(db);
  if(id!==appId||v!==1)throw Error('Unexpected engagement database version');
  const schema=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(schema.length!==Object.keys(tables).length||schema.some(t=>t.type!=='table'||!Object.hasOwn(tables,t.name)||tables[t.name]!==t.sql))
    throw Error('Unexpected engagement database schema');
}
function validate(snapshot){
  if(!exact(snapshot,['linkIds','favorites','views'])||!Array.isArray(snapshot.linkIds)||
    snapshot.linkIds.length>maxLinks||!Array.isArray(snapshot.favorites)||snapshot.favorites.length>limit||
    !Array.isArray(snapshot.views)||snapshot.views.length>maxLinks)throw Error('Unsupported engagement snapshot');
  const links=new Set();
  for(const id of snapshot.linkIds){
    if(!isId(id)||links.has(id))throw Error('Invalid or duplicate fixture link');
    links.add(id);
  }
  const favorites=new Map(),views=new Set();
  for(let i=0;i<snapshot.favorites.length;i++){
    const f=snapshot.favorites[i];
    if(!exact(f,['profile','linkId'])||!isProfile(f.profile)||!isId(f.linkId)||!links.has(f.linkId))
      throw Error('Invalid or unresolved favorite at row '+(i+1));
    const ids=favorites.get(f.profile)||new Set();
    if(ids.has(f.linkId))throw Error('Duplicate favorite at row '+(i+1));
    ids.add(f.linkId);favorites.set(f.profile,ids);
  }
  for(let i=0;i<snapshot.views.length;i++){
    const v=snapshot.views[i];
    if(!exact(v,['id','count','public'])||!isId(v.id)||!links.has(v.id)||!isCount(v.count)||typeof v.public!=='boolean'||views.has(v.id))
      throw Error('Invalid, duplicate or unresolved view count at row '+(i+1));
    views.add(v.id);
  }
  if(Buffer.byteLength(JSON.stringify(snapshot))>8*1024*1024)throw Error('Engagement fixture exceeds size limit');
}
export function initializeEngagementSchema(db){
  db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
  try{
    const [id,v]=version(db);
    if(id!==0||v!==0||db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n!==0)throw Error('Rehearsal requires a new empty database');
    db.exec(Object.values(tables).join(';')+'; PRAGMA application_id='+appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function read(db){
  const select=(name,columns,max)=>db.prepare('SELECT position,'+columns+' FROM '+name+' ORDER BY position LIMIT '+(max+1)).all().map((r,i)=>{
    if(r.position!==i)throw Error('Unexpected engagement record order');
    return r;
  });
  const snapshot={
    linkIds:select('fixture_links','id',maxLinks).map(r=>r.id),
    favorites:select('visitor_favorites','profile,link_id',limit).map(r=>({profile:r.profile,linkId:r.link_id})),
    views:select('link_view_counts','link_id,count,public',maxLinks).map(r=>{
      if(r.public!==0&&r.public!==1)throw Error('Invalid stored visibility');
      return {id:r.link_id,count:r.count,public:r.public===1};
    }),
  };
  validate(snapshot);
  return snapshot;
}
export function readEngagementSchema(db){
  requireSchema(db);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok'||db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Engagement integrity check failed');
  return read(db);
}
export function insertEngagementFixture(db,snapshot){
  requireSchema(db);validate(snapshot);
  db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
  try{
    if(Object.keys(tables).some(t=>db.prepare('SELECT count(*) AS n FROM '+t).get().n!==0))throw Error('Rehearsal tables must be empty');
    const l=db.prepare('INSERT INTO fixture_links(position,id) VALUES (?,?)');
    const f=db.prepare('INSERT INTO visitor_favorites(position,profile,link_id) VALUES (?,?,?)');
    const v=db.prepare('INSERT INTO link_view_counts(position,link_id,count,public) VALUES (?,?,?,?)');
    snapshot.linkIds.forEach((id,i)=>l.run(i,id));
    snapshot.favorites.forEach((record,i)=>f.run(i,record.profile,record.linkId));
    snapshot.views.forEach((record,i)=>v.run(i,record.id,record.count,record.public?1:0));
    const restored=read(db);
    const expected={linkIds:snapshot.linkIds,favorites:snapshot.favorites.map(r=>({profile:r.profile,linkId:r.linkId})),
      views:snapshot.views.map(r=>({id:r.id,count:r.count,public:r.public}))};
    if(JSON.stringify(restored)!==JSON.stringify(expected))throw Error('Engagement round-trip mismatch');
    db.exec('COMMIT');
    return {links:restored.linkIds.length,favorites:restored.favorites.length,views:restored.views.length};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}

// Local test projection only. The caller supplies fictional, already-approved link IDs.
// A profile hash is not authentication and this function must not be exposed to clients.
export function fixtureFavorites(db,profile,allowedIds){
  if(!isProfile(profile))throw Error('Invalid fixture profile');
  const snapshot=readEngagementSchema(db),allowed=approved(snapshot,allowedIds);
  return snapshot.favorites.filter(f=>f.profile===profile&&allowed.has(f.linkId)).map(f=>f.linkId);
}
function approved(snapshot,ids){
  if(!Array.isArray(ids)||ids.length>maxLinks||new Set(ids).size!==ids.length||
     ![...ids].every(id=>isId(id)&&snapshot.linkIds.includes(id)))throw Error('Invalid approved fixture link list');
  return new Set(ids);
}
export function fixtureViewRanking(db,allowedIds){
  const snapshot=readEngagementSchema(db),allowed=approved(snapshot,allowedIds);
  const views=new Map(snapshot.views.map(v=>[v.id,v]));
  // Match the existing viewer count projection: unavailable links and private counts
  // are excluded, absent counts default to zero. Ties retain supplied list order.
  return [...allowed].flatMap(id=>{
    const v=views.get(id);
    return v?.public===false?[]:[{id,count:v?.count??0}];
  }).sort((a,b)=>b.count-a.count).map((row,i)=>({...row,rank:i+1}));
}
