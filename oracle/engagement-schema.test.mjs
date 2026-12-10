import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {FAVORITE_HEADERS,VIEW_HEADERS,initializeEngagementSchema,insertEngagementFixture,readEngagementSchema,fixtureFavorites,fixtureViewRanking} from './legacy/engagement-schema.mjs';

const source=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const extract=(a,b)=>{
  const start=source.indexOf(a),end=source.indexOf(b,start+1);
  assert.ok(start>=0&&end>start,'Original source anchor missing');
  return source.slice(start,end);
};
const plain=v=>JSON.parse(JSON.stringify(v));
const secretA='a'.repeat(64),secretB='b'.repeat(64); // fictional, never actual browser secrets
const profile=secret=>'visitor-'+createHash('sha256').update('favorites:'+secret).digest('hex');
const A=profile(secretA),B=profile(secretB);
const linkIds=['fixture-a','fixture-b','fixture-c','fixture-d','fixture-private'];
const approved=['fixture-c','fixture-a','fixture-b','fixture-d'];
const favoriteRows=[[A,'fixture-a'],[B,'fixture-c'],[A,'fixture-private'],[A,'fixture-b']];
const viewRows=[
  ['fixture-a',5,true],['fixture-b',999,false],['fixture-c',5,'TRUE'],['fixture-private',100,true],
];
function fixtureSource(){
  const calls=[];
  const sheet=rows=>({getLastRow:()=>rows.length+1,getRange:(a,b,c,d)=>{
    assert.deepEqual([a,b,c,d],[2,1,rows.length,rows===favoriteRows?2:3]);
    return {getValues:()=>rows,getDisplayValues:()=>rows.map(r=>r.map(String))};
  }});
  const context={
    VISITOR_FAVORITES_SHEET:'VisitorFavorites',
    isSessionValid_:(role,t)=>role==='VISITOR'&&t==='fixture-visitor',
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,v)=>Array.from(createHash('sha256').update(v).digest())},
    twoColumnRecordsSheet_:(name,headers,create)=>{assert.equal(name,'VisitorFavorites');assert.equal(create,false);calls.push('favorite-read');return sheet(favoriteRows);},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},
    CacheService:{getScriptCache:()=>({})},readChunkedJsonCache_:()=>null,
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},linkViewsSheet_:()=>sheet(viewRows),
    writeChunkedJsonCache_:()=>{},
    requireLinkViewer_:token=>{assert.equal(token,'fixture-visitor');calls.push('viewer-gate');},
    getLinksForToken_:()=>({links:approved.map(id=>({id,title:id}))}),
  };
  const core=runInNewContext(
    extract('function visitorFavoritesProfile_(secret, token)','function setVisitorFavorite(linkId, favorite, secret, token)')+
    extract('function linkViewsSnapshot_()','function invalidateLinkViews_()')+
    extract('const LINK_SORT_MODES_ = ','function setLinkViewVisibility(linkId,visible,adminToken)')+
    '\n({visitorFavoritesProfile_,getVisitorFavorites,linkViewsSnapshot_,getLinkViewCounts});',context);
  const snapshot={linkIds:[...linkIds],favorites:favoriteRows.map(([p,id])=>({profile:p,linkId:id})),views:plain(core.linkViewsSnapshot_().entries)};
  return {core,snapshot,calls};
}
function withDb(run){
  const db=new DatabaseSync(':memory:');
  try{initializeEngagementSchema(db);return run(db);}finally{db.close();}
}
test('legacy favorite and view headers, normalized records and fixture profile format match source',()=>{
  const f=fixtureSource();
  assert.ok(source.includes("twoColumnRecordsSheet_(VISITOR_FAVORITES_SHEET, ['利用者', 'リンクID'], favorite)"));
  assert.ok(source.includes("appendRow(['リンクID','閲覧数','公開'])"));
  assert.deepEqual(FAVORITE_HEADERS,['利用者','リンクID']);
  assert.deepEqual(VIEW_HEADERS,['リンクID','閲覧数','公開']);
  assert.equal('visitor-'+f.core.visitorFavoritesProfile_(secretA,'fixture-visitor'),A);
  assert.throws(()=>f.core.visitorFavoritesProfile_(secretA,'invalid-token'));
  assert.deepEqual(f.snapshot.views,viewRows.map(([id,count,p])=>({id,count,public:p!==false})));
  assert.deepEqual(plain(f.core.getVisitorFavorites(secretA,'fixture-visitor').ids),['fixture-a','fixture-private','fixture-b']);
});
test('on-disk fixture preserves favorite ownership, view privacy, counts and source order',()=>{
  const f=fixtureSource(),dir=mkdtempSync(join(tmpdir(),'engagement-fixture-'));let db;
  try{
    const path=join(dir,'engagement.sqlite');
    db=new DatabaseSync(path);initializeEngagementSchema(db);
    assert.deepEqual(insertEngagementFixture(db,f.snapshot),{links:5,favorites:4,views:4});
    db.close();db=new DatabaseSync(path);
    assert.deepEqual(readEngagementSchema(db),f.snapshot);
    assert.deepEqual(fixtureFavorites(db,A,approved),['fixture-a','fixture-b']);
    assert.deepEqual(fixtureFavorites(db,B,approved),['fixture-c']);
    assert.deepEqual(fixtureFavorites(db,profile('c'.repeat(64)),approved),[]);
    const result=plain(f.core.getLinkViewCounts('fixture-visitor'));
    assert.equal(result.sortMode,'popular');
    const original=result.links;
    assert.deepEqual(original,[
      {id:'fixture-c',count:5},{id:'fixture-a',count:5},{id:'fixture-b'},{id:'fixture-d',count:0},
    ]);
    const expected=original.filter(r=>Object.hasOwn(r,'count')).sort((a,b)=>b.count-a.count).map((r,i)=>({...r,rank:i+1}));
    assert.deepEqual(fixtureViewRanking(db,approved),expected);
    assert.deepEqual(fixtureViewRanking(db,[]),[]);
    assert.throws(()=>fixtureViewRanking(db,['unknown']),/approved/);
    assert.throws(()=>fixtureViewRanking(db,['fixture-a','fixture-a']),/approved/);
    assert.throws(()=>fixtureViewRanking(db,Array(1)),/approved/);
    assert.throws(()=>fixtureFavorites(db,'arbitrary-profile',approved),/profile/);
    assert.throws(()=>insertEngagementFixture(db,f.snapshot),/empty/);
    assert.deepEqual(readEngagementSchema(db),f.snapshot);
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('duplicate, orphaned, oversized and malformed rows cannot partially seed the database',()=>withDb(db=>{
  const {snapshot:s}=fixtureSource();
  const invalid=[
    {...s,linkIds:[...s.linkIds,s.linkIds[0]]},
    {...s,linkIds:[...s.linkIds,,]},
    {...s,favorites:[...s.favorites,s.favorites[0]]},
    {...s,favorites:[...s.favorites,{profile:A,linkId:'unknown'}]},
    {...s,favorites:[...s.favorites,{profile:secretA,linkId:s.linkIds[0]}]},
    {...s,favorites:[...s.favorites,{profile:A,linkId:s.linkIds[0],secret:secretA}]},
    {...s,views:[...s.views,s.views[0]]},
    {...s,views:[...s.views,{id:'unknown',count:0,public:true}]},
    {...s,views:[{id:s.linkIds[0],count:-1,public:true}]},
    {...s,views:[{id:s.linkIds[0],count:1.5,public:true}]},
    {...s,views:[{id:s.linkIds[0],count:Number.MAX_SAFE_INTEGER+1,public:true}]},
    {...s,views:[{id:s.linkIds[0],count:1,public:'true'}]},
    {...s,views:Array(1001).fill(s.views[0])},
  ];
  for(const fixture of invalid){
    assert.throws(()=>insertEngagementFixture(db,fixture));
    assert.deepEqual(readEngagementSchema(db),{linkIds:[],favorites:[],views:[]});
  }
  assert.equal(insertEngagementFixture(db,s).links,5);
}));
test('foreign keys, count visibility constraints and schema drift fail closed',()=>withDb(db=>{
  const {snapshot}=fixtureSource();insertEngagementFixture(db,snapshot);
  assert.throws(()=>db.exec("INSERT INTO visitor_favorites VALUES(10,'fixture','absent')"));
  assert.throws(()=>db.exec('UPDATE link_view_counts SET public=2'));
  assert.throws(()=>db.exec('UPDATE link_view_counts SET count=-1'));
  db.exec('PRAGMA foreign_keys=OFF; DELETE FROM fixture_links WHERE position=0');
  assert.throws(()=>readEngagementSchema(db),/integrity/);
  db.exec('ALTER TABLE visitor_favorites ADD COLUMN unexpected TEXT');
  assert.throws(()=>readEngagementSchema(db),/schema/);
}));
test('engagement rehearsal never replaces unrelated databases',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES('keep');");
    assert.throws(()=>initializeEngagementSchema(db),/empty database/);
    assert.throws(()=>readEngagementSchema(db),/version/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'keep');
  }finally{db.close();}
});
