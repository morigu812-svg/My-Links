// Preserve actual legacy favorites and aggregate counts. No browser IDs, raw
// secrets, clicked URLs or raw historical click logs enter this module.
export const engagementDefs=Object.freeze({
  core_engagement_meta:"CREATE TABLE core_engagement_meta (slot INTEGER PRIMARY KEY CHECK(slot=1), ready INTEGER NOT NULL CHECK(ready IN (0,1)), favorites_present INTEGER NOT NULL CHECK(favorites_present IN (0,1)), views_source TEXT NOT NULL CHECK(views_source IN ('LinkViewCounts','ClickLogs','none','unmigrated'))) STRICT",
  core_favorites:"CREATE TABLE core_favorites (position INTEGER PRIMARY KEY, profile TEXT NOT NULL, link_id TEXT NOT NULL, UNIQUE(profile,link_id)) STRICT",
  core_views:"CREATE TABLE core_views (link_id TEXT PRIMARY KEY, count INTEGER NOT NULL CHECK(count>=0), public INTEGER NOT NULL CHECK(public IN (0,1))) STRICT",
  core_view_events:"CREATE TABLE core_view_events (event_id TEXT PRIMARY KEY, link_id TEXT NOT NULL, recorded_at TEXT NOT NULL) STRICT",
});
const maxFavorites=100000,maxViews=10000,maxEvents=2000000;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=v=>typeof v==='string'&&v.length<=200&&v.trim().length>0&&v.isWellFormed()&&!v.includes('\0');
const profile=v=>typeof v==='string'&&/^visitor-[0-9a-f]{64}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const eventId=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
const sourceTypes=['LinkViewCounts','ClickLogs','none'];
const err=()=>{throw Error('Invalid or duplicate engagement data');};
function validate(data){
  if(!exact(data,['favorites','views','favoritesPresent','viewsSource'])||typeof data.favoritesPresent!=='boolean'||
      !sourceTypes.includes(data.viewsSource)||!Array.isArray(data.favorites)||data.favorites.length>maxFavorites||
      !Array.isArray(data.views)||data.views.length>maxViews||!data.favoritesPresent&&data.favorites.length||
      data.viewsSource==='none'&&data.views.length)err();
  const favs=new Set(),views=new Set();
  for(const r of data.favorites){
    if(!exact(r,['profile','linkId'])||!profile(r.profile)||!id(r.linkId))err();
    const k=r.profile+'\0'+r.linkId;if(favs.has(k))err();favs.add(k);
  }
  for(const r of data.views){
    if(!exact(r,['id','count','public'])||!id(r.id)||!count(r.count)||typeof r.public!=='boolean'||views.has(r.id))err();
    views.add(r.id);
  }
  return data;
}
export function validateEngagement(data){return validate(data);}
function table(input,headers,max,convert){
  if(!Array.isArray(input)||input.length<1||input.length>max+1||
    !Array.isArray(input[0])||JSON.stringify(input[0])!==JSON.stringify(headers))err();
  const records=[];
  for(const row of input.slice(1)){
    if(!Array.isArray(row)||row.length!==headers.length)err();
    if(row.every(v=>v===''))continue;
    records.push(convert(row));
  }
  return records;
}
export function normalizeEngagement(raw){
  if(!exact(raw,['favorites','views','viewsSource'])||!sourceTypes.includes(raw.viewsSource))err();
  const favorites=raw.favorites===null?[]:table(raw.favorites,['利用者','リンクID'],maxFavorites,row=>{
    return {profile:row[0],linkId:row[1]};
  });
  const views=table(raw.views,['リンクID','閲覧数','公開'],maxViews,row=>{
    const n=row[1]===''?0:typeof row[1]==='number'||typeof row[1]==='string'&&/^\d+$/.test(row[1])?Number(row[1]):NaN;
    const p=row[2];
    if(!count(n)||p!==''&&p!==true&&p!==false&&(typeof p!=='string'||!['true','false'].includes(p.toLowerCase())))err();
    return {id:row[0],count:n,public:p!==false&&String(p).toLowerCase()!=='false'};
  });
  return validate({favorites,views,favoritesPresent:raw.favorites!==null,viewsSource:raw.viewsSource});
}
export function seedEngagement(db,data){
  db.prepare('INSERT INTO core_engagement_meta VALUES (1,?,?,?)').run(data?1:0,data?.favoritesPresent?1:0,data?.viewsSource||'unmigrated');
  if(!data)return;
  validate(data);
  const f=db.prepare('INSERT INTO core_favorites VALUES (?,?,?)'),v=db.prepare('INSERT INTO core_views VALUES (?,?,?)');
  data.favorites.forEach((row,i)=>f.run(i,row.profile,row.linkId));
  data.views.forEach(row=>v.run(row.id,row.count,row.public?1:0));
}
function meta(db){
  const rows=db.prepare('SELECT ready,favorites_present,views_source FROM core_engagement_meta').all();
  if(rows.length!==1)err();
  const m=rows[0];
  if(![0,1].includes(m.ready)||![0,1].includes(m.favorites_present)||
      (m.ready?!sourceTypes.includes(m.views_source):m.views_source!=='unmigrated'||m.favorites_present!==0))err();
  return m;
}
export function readEngagement(db){
  const m=meta(db);
  const favorites=db.prepare('SELECT profile,link_id FROM core_favorites ORDER BY position LIMIT ?').all(maxFavorites+1)
    .map(r=>({profile:r.profile,linkId:r.link_id}));
  const views=db.prepare('SELECT link_id,count,public FROM core_views ORDER BY link_id LIMIT ?').all(maxViews+1).map(r=>{
    if(r.public!==0&&r.public!==1)err();return {id:r.link_id,count:r.count,public:r.public===1};
  });
  if(!m.ready&&(favorites.length||views.length))err();
  // Source presence is provenance, not a prohibition on later creating data.
  validate({favorites,views,favoritesPresent:true,viewsSource:'LinkViewCounts'});
  return {ready:m.ready===1,favoritesPresent:m.favorites_present===1,viewsSource:m.views_source,favorites,views};
}
export function engagementStatus(db){
  const data=readEngagement(db),events=db.prepare('SELECT count(*) AS n FROM core_view_events').get().n;
  if(!count(events)||events>maxEvents||!data.ready&&events)err();
  return {ready:data.ready,favoritesPresent:data.favoritesPresent,viewsSource:data.viewsSource,
    favoriteCount:data.favorites.length,viewCount:data.views.length,clickEvents:events};
}
const readOps=new Set(['favorites.get','views.get','views.status']);
const writeOps=new Set(['favorites.set','views.visibility','views.record']);
export const isEngagementRead=op=>readOps.has(op);
export const isEngagementOperation=op=>readOps.has(op)||writeOps.has(op);
// Called exclusively inside the primary store's existing signed RPC transaction.
export function engagementOperation(db,op,args,time,CoreError){
  const bad=()=>{throw new CoreError('invalid_input');};
  if(!meta(db).ready)throw new CoreError('engagement_not_ready');
  if(op==='favorites.get'){
    if(!exact(args,['profile'])||!profile(args.profile))bad();
    return {ids:db.prepare('SELECT link_id FROM core_favorites WHERE profile=? ORDER BY position').all(args.profile).map(r=>r.link_id)};
  }
  if(op==='views.status'){
    if(!exact(args,[]))bad();
    return {capturedAt:db.prepare('SELECT captured_at FROM core_identity').get().captured_at};
  }
  if(op==='views.get'){
    if(!exact(args,[]))bad();
    return {entries:db.prepare('SELECT link_id,count,public FROM core_views ORDER BY link_id').all().map(r=>({id:r.link_id,count:r.count,public:r.public===1}))};
  }
  if(op==='favorites.set'){
    if(!exact(args,['profile','id','favorite'])||!profile(args.profile)||!id(args.id)||typeof args.favorite!=='boolean')bad();
    if(args.favorite){
      const record=db.prepare("SELECT body FROM core_records WHERE collection='Links' AND id=?").get(args.id);
      if(!record)throw new CoreError('not_found');
      const link=JSON.parse(record.body);
      if(link.visibleToVisitors!==true||link.excludedFilters===null)throw new CoreError('not_found');
      if(!db.prepare('SELECT 1 FROM core_favorites WHERE profile=? AND link_id=?').get(args.profile,args.id)){
        if(db.prepare('SELECT count(*) AS n FROM core_favorites').get().n>=maxFavorites)throw new CoreError('request_capacity');
        db.prepare('INSERT INTO core_favorites(profile,link_id) VALUES (?,?)').run(args.profile,args.id);
      }
    }else db.prepare('DELETE FROM core_favorites WHERE profile=? AND link_id=?').run(args.profile,args.id);
    return {ok:true,favorite:args.favorite};
  }
  if(op==='views.visibility'){
    if(!exact(args,['id','visible'])||!id(args.id)||typeof args.visible!=='boolean')bad();
    if(!db.prepare("SELECT 1 FROM core_records WHERE collection='Links' AND id=?").get(args.id))throw new CoreError('not_found');
    if(!db.prepare('SELECT 1 FROM core_views WHERE link_id=?').get(args.id)&&db.prepare('SELECT count(*) AS n FROM core_views').get().n>=maxViews)
      throw new CoreError('request_capacity');
    db.prepare('INSERT INTO core_views VALUES (?,0,?) ON CONFLICT(link_id) DO UPDATE SET public=excluded.public').run(args.id,args.visible?1:0);
    return {ok:true,public:args.visible};
  }
  if(op==='views.record'){
    if(!exact(args,['events'])||!Array.isArray(args.events)||args.events.length<1||args.events.length>200)bad();
    const captured=Date.parse(db.prepare('SELECT captured_at FROM core_identity').get().captured_at);
    let counted=0,alreadyCounted=0,historical=0,eventTotal=null,viewTotal=null;
    const lookupEvent=db.prepare('SELECT link_id,recorded_at FROM core_view_events WHERE event_id=?');
    const lookupCount=db.prepare('SELECT count FROM core_views WHERE link_id=?');
    const insertEvent=db.prepare('INSERT INTO core_view_events VALUES (?,?,?)');
    const increment=db.prepare('INSERT INTO core_views VALUES (?,1,1) ON CONFLICT(link_id) DO UPDATE SET count=count+1');
    for(const event of args.events){
      if(!exact(event,['eventId','id','recordedAt'])||!eventId(event.eventId)||!id(event.id)||!iso(event.recordedAt)||Date.parse(event.recordedAt)>time+30000)bad();
      if(Date.parse(event.recordedAt)<=captured){historical++;continue;}
      const previous=lookupEvent.get(event.eventId);
      if(previous){
        if(previous.link_id!==event.id||previous.recorded_at!==event.recordedAt)throw new CoreError('event_conflict');
        alreadyCounted++;continue;
      }
      if(eventTotal===null)eventTotal=db.prepare('SELECT count(*) AS n FROM core_view_events').get().n;
      if(eventTotal>=maxEvents)throw new CoreError('request_capacity');
      const old=lookupCount.get(event.id);
      if(!old&&viewTotal===null)viewTotal=db.prepare('SELECT count(*) AS n FROM core_views').get().n;
      if(old&&!Number.isSafeInteger(old.count+1)||!old&&viewTotal>=maxViews)throw new CoreError('request_capacity');
      insertEvent.run(event.eventId,event.id,event.recordedAt);
      increment.run(event.id);
      eventTotal++;
      if(!old)viewTotal++;
      counted++;
    }
    return {ok:true,counted,alreadyCounted,historical};
  }
  bad();
}
