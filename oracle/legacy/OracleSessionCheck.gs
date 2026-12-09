// OPTIONAL: install only in a separately authorized test copy of the existing GAS backend.
// Do not deploy over the current application. No new login or privilege escalation.
// Uses the original Code.gs session, publication and data access gates unchanged.
function oracleCheckMigrationSession(token) {
  var props=PropertiesService.getScriptProperties();
  if(props.getProperty('ORACLE_MIGRATION_CHECK_ENABLED')!=='1')throw Error('移行確認は無効です。');
  var origin=String(props.getProperty('ORACLE_MIGRATION_API_ORIGIN')||'');
  var issuer=String(props.getProperty('ORACLE_MIGRATION_ISSUER')||'');
  var key=String(props.getProperty('ORACLE_MIGRATION_SHARED_KEY')||'');
  if(!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/.test(origin)||
     !/^[A-Za-z0-9_-]{8,80}$/.test(issuer)||!/^[a-f0-9]{64}$/.test(key))throw Error('移行確認の設定を確認してください。');
  if(typeof token!=='string'||!/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){2}$/i.test(token))throw Error('ログインが必要です。');
  // Never trust a role, identity or authorization decision from the caller.
  var role=isSessionValid_('ADMIN',token)?'ADMIN':isSessionValid_('VISITOR',token)?'VISITOR':'';
  if(!role)throw Error('ログインが必要です。');
  // Preserve the current terms/profile/reply gates; never ask for a bootstrap or parallel-login path.
  var data=getLinks(token);
  if(!data||!Array.isArray(data.links)||!Array.isArray(data.categories))throw Error('既存データの確認に失敗しました。');
  var gate=data.termsRequired?'terms':data.profileRequired?'profile':data.replyRequired?'reply':'ready';
  if((role==='ADMIN'&&gate!=='ready')||(gate!=='ready'&&(data.links.length||data.categories.length)))throw Error('既存データの公開条件を確認できません。');
  if(!isSessionValid_(role,token))throw Error('ログインの有効期限が切れました。');
  var expiresAt=cachedSessionDeadline_(role,token);
  var proof={v:1,aud:'linkbase-oracle-migration-check-v1',iss:issuer,iat:Date.now(),
    nonce:Utilities.getUuid().replace(/-/g,'').toLowerCase(),role:role.toLowerCase(),
    expiresAt:expiresAt,gate:gate,linkCount:data.links.length,categoryCount:data.categories.length};
  // The original token, credentials, profile, URLs and individual records never leave GAS.
  var payload=JSON.stringify(proof);
  var signature=Utilities.computeHmacSha256Signature(payload,key,Utilities.Charset.UTF_8)
    .map(function(b){return (b&255).toString(16).padStart(2,'0');}).join('');
  var response;
  try{
    response=UrlFetchApp.fetch(origin+'/api/v1/linkbase/migration/check',{
      method:'post',contentType:'application/json',payload:JSON.stringify({payload:payload,signature:signature}),
      followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true,timeoutSeconds:15
    });
  }catch(_){throw Error('Oracle移行確認に接続できませんでした。');}
  if(response.getResponseCode()!==200)throw Error('Oracle移行確認に失敗しました。');
  var result;
  try{result=JSON.parse(response.getContentText());}catch(_){throw Error('Oracle応答が不正です。');}
  if(!result||result.ok!==true||result.service!=='linkbase'||result.migrationCheck!==true||
     result.role!==proof.role||result.expiresAt!==proof.expiresAt||result.gate!==proof.gate||
     result.linkCount!==proof.linkCount||result.categoryCount!==proof.categoryCount)throw Error('Oracle応答が不正です。');
  return {ok:true,migrationCheck:true,role:proof.role,expiresAt:proof.expiresAt,gate:proof.gate,
    linkCount:proof.linkCount,categoryCount:proof.categoryCount};
}
