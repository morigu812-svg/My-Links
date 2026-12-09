// Optional read-only schema inventory for a separately authorized legacy TEST copy.
// No data rows, URLs, browser identifiers, credentials, or unknown header text are returned.
// No ensureSheet_ calls, cache changes, exports, writes, network fetches or new privileges.

function oracleMigrationSchemaSpecs_() {
  return [
    {name:'Links',required:['ID','タイトル','URL','カテゴリ','メモ','お気に入り','作成日時','更新日時','利用者に公開','開き方','NEWラベル'],
      optional:['非公開フィルター','サムネイルURL'],demoMapped:['ID','タイトル','カテゴリ']},
    {name:'Trash',required:['ID','タイトル','URL','カテゴリ','メモ','お気に入り','作成日時','更新日時','利用者に公開','開き方','NEWラベル','削除日時','非公開フィルター','サムネイルURL'],
      optional:[],demoMapped:[]},
    {name:'OfficialLinks',required:['ID','サイト名','URL','説明','アイコン','種別','作成日時','更新日時'],optional:[],demoMapped:[]},
    {name:'Memos',required:['ID','タイトル','本文','作成日時','更新日時'],optional:[],demoMapped:[]},
    {name:'ChatMessages',required:['ID','投稿者','メッセージ','送信日時'],optional:['画像データ1','画像データ2','画像データ3'],demoMapped:[]},
    {name:'ClickLogs',required:['ID','リンクID','リンク名','URL','クリック日時','ブラウザID','推定閲覧秒数','戻った日時'],optional:[],demoMapped:[]},
    {name:'NoticeReads',required:['お知らせID','ブラウザID','既読日時'],optional:[],demoMapped:[]},
    {name:'LinkViewCounts',required:['リンクID','閲覧数','公開'],optional:[],demoMapped:[]}
  ];
}

function oracleAuditHeaders_(spec,headers,rowCount) {
  if(!Array.isArray(headers)||headers.length>512||!Number.isSafeInteger(rowCount)||rowCount<0)throw Error('Invalid schema metadata');
  var expected=spec.required.concat(spec.optional);
  var counts=Object.create(null),unknown=0,blank=0,duplicateUnknown=0;
  var unknownSeen=new Set();
  headers.forEach(function(value){
    if(typeof value!=='string')throw Error('Invalid header metadata');
    if(!value.trim()){blank++;return;}
    if(expected.indexOf(value)===-1){
      unknown++;
      if(unknownSeen.has(value))duplicateUnknown++;
      unknownSeen.add(value);return;
    }
    counts[value]=(counts[value]||0)+1;
  });
  var missingRequired=spec.required.filter(function(h){return !counts[h];});
  var missingOptional=spec.optional.filter(function(h){return !counts[h];});
  var duplicateKnown=expected.filter(function(h){return counts[h]>1;});
  var unmapped=expected.filter(function(h){return spec.demoMapped.indexOf(h)===-1;});
  var warnings=[];
  if(missingRequired.length)warnings.push('missing_required');
  if(missingOptional.length)warnings.push('missing_optional_review');
  if(duplicateKnown.length||duplicateUnknown)warnings.push('duplicate_headers');
  if(unknown)warnings.push('unknown_headers');
  if(blank)warnings.push('blank_headers');
  if(spec.name==='Links'&&rowCount>20)warnings.push('demo_capacity_exceeded');
  // Demo fields are metadata comparisons, not an authorization-compatible mapping.
  // In particular Links cannot be imported without implementing its publication rules.
  return {name:spec.name,present:true,physicalDataRows:rowCount,columnCount:headers.length,
    missingRequired:missingRequired,missingOptional:missingOptional,duplicateKnown:duplicateKnown,
    unknownHeaderCount:unknown,duplicateUnknownCount:duplicateUnknown,blankHeaderCount:blank,
    demoComparableFields:spec.demoMapped.slice(),unmappedFields:unmapped,
    schemaStatus:warnings.length?'review':'headers_match',
    migrationStatus:'blocked',warnings:warnings};
}

function oracleAuditMigrationSchema(adminToken) {
  var props=PropertiesService.getScriptProperties();
  if(props.getProperty('ORACLE_SCHEMA_AUDIT_ENABLED')!=='1')throw Error('移行診断は無効です。');
  if(typeof adminToken!=='string'||!/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){2}$/i.test(adminToken)||
     !isSessionValid_('ADMIN',adminToken))throw Error('管理者認証が必要です。');
  var configured=String(props.getProperty('ORACLE_SCHEMA_AUDIT_TEST_SHEET_ID')||'');
  // The operator must explicitly select the dedicated fictional test spreadsheet.
  // Matching IDs does not establish that a deployment is a test copy.
  if(!/^[A-Za-z0-9_-]{20,160}$/.test(configured)||configured!==String(props.getProperty(SPREADSHEET_PROPERTY)||''))throw Error('検証専用スプレッドシートの設定を確認してください。');
  var ss=SpreadsheetApp.openById(configured);
  var sheets=oracleMigrationSchemaSpecs_().map(function(spec){
    var sheet=ss.getSheetByName(spec.name);
    if(!sheet)return {name:spec.name,present:false,schemaStatus:'missing',migrationStatus:'blocked'};
    var rows=sheet.getLastRow(),columns=sheet.getLastColumn();
    if(!Number.isSafeInteger(rows)||rows<0||!Number.isSafeInteger(columns)||columns<0||columns>512)
      return {name:spec.name,present:true,schemaStatus:'unsupported_dimensions',migrationStatus:'blocked'};
    var headers=columns&&rows?sheet.getRange(1,1,1,columns).getDisplayValues()[0]:[];
    return oracleAuditHeaders_(spec,headers,Math.max(0,rows-1));
  });
  if(!isSessionValid_('ADMIN',adminToken))throw Error('管理者認証の有効期限が切れました。');
  return {ok:true,format:1,mode:'header_only_test_inventory',migrationReady:false,
    sheets:sheets,unverifiedDomains:['notice_content','survey_content','account_identity','private_chat','favorites','game_records','media','approval_workflows']};
}
