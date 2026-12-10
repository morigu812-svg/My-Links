// Owner-run final setup. The operator pastes server-generated configuration into
// the private ORACLE_SETUP_JSON script property, then runs this in the editor.
// Never call from frontend code and never log the configuration or API records.
function finishOracleSetup() {
  const owner = Session.getEffectiveUser().getEmail();
  if (!owner || Session.getActiveUser().getEmail() !== owner) throw Error('所有者のエディターから実行してください。');
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty('ORACLE_SETUP_JSON');
  if (!raw) throw Error('サーバーで生成したJSONをORACLE_SETUP_JSONへ登録してください。');
  const setup = JSON.parse(raw), config = setup.properties;
  const allowed = ['ORACLE_CORE_ENABLED','ORACLE_CORE_ENGAGEMENT_ENABLED','ORACLE_CORE_API_ORIGIN',
    'ORACLE_CORE_DATASET_ID','ORACLE_CORE_ISSUER','ORACLE_CORE_SHARED_KEY'];
  if (!config || Object.keys(config).length !== allowed.length || !allowed.every(k=>typeof config[k]==='string') ||
      config.ORACLE_CORE_API_ORIGIN !== 'https://linkbase.freemyip.com' ||
      config.ORACLE_CORE_ENABLED !== '1' || config.ORACLE_CORE_ENGAGEMENT_ENABLED !== '1' ||
      !/^[a-f0-9]{64}$/.test(config.ORACLE_CORE_SHARED_KEY) || !/^[a-f0-9]{32}$/.test(config.ORACLE_CORE_DATASET_ID) ||
      !/^linkbase-core-[a-f0-9]{24}$/.test(config.ORACLE_CORE_ISSUER)) throw Error('Oracle設定JSONが不正です。');
  // Preserve real authentication and chat identity rather than defaulting to a
  // different password, backend or attachment folder for the new GAS project.
  const required = ['LINK_CORE_ADMIN_PASSWORD','LINK_CORE_VISITOR_PASSWORD','LINK_CORE_SUPER_ADMIN_PASSWORD',
    'LINK_CORE_MEMO_PASSWORD','LINK_CORE_SUPABASE_URL','LINK_CORE_SUPABASE_SERVER_KEY',
    'LINK_CORE_SUPABASE_PUBLISHABLE_KEY','LINK_CORE_SUPABASE_JWT_SECRET'];
  const missing = required.filter(k=>!props.getProperty(k));
  if (props.getProperty('LINK_CORE_CHAT_BACKEND') !== 'supabase') missing.push('LINK_CORE_CHAT_BACKEND=supabase');
  if (missing.length) throw Error('元のGASから認証・通信設定を移してください（値をログやチャットへ送らないでください）: '+missing.join(', '));
  if (!setup.source || setup.source.spreadsheetId !== props.getProperty('DAILY_CORE_SPREADSHEET_ID'))
    throw Error('元データのスプレッドシートが一致しません。');
  const ss = SpreadsheetApp.openById(setup.source.spreadsheetId);
  function digest(value) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(value),Utilities.Charset.UTF_8)
      .map(v=>(v&255).toString(16).padStart(2,'0')).join('');
  }
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value==='object') return Object.keys(value).sort().reduce((r,k)=>{r[k]=stable(value[k]);return r;},{});
    return value;
  }
  function checkSource() {
    for (const name of ['Links','OfficialLinks','Trash','Memos','VisitorFavorites']) {
      const spec = setup.source.tables[name], sheet = ss.getSheetByName(name);
      if (!spec || !sheet || sheet.getLastRow()>100001) throw Error('移行元のシートを確認してください: '+name);
      const range = sheet.getDataRange(), values = range.getValues(), formulas=range.getFormulas();
      const pos = spec.headers.map(h=>values[0].indexOf(h));
      if (pos.some(i=>i<0)) throw Error('移行元の列が変更されています: '+name);
      const rows = values.map((row,i)=>pos.map((j,k)=>{
        if (formulas[i][j]) throw Error('数式セルの確認が必要です: '+name);
        const value=row[j];
        if (value instanceof Date) {
          if (!['作成日時','更新日時','削除日時'].includes(spec.headers[k])) throw Error('日時の列を確認してください。');
          return value.toISOString();
        }
        return value;
      })).filter((row,i)=>i===0||row.some(v=>v!==''));
      if (digest(rows)!==spec.sha256) throw Error('取得後に元データが変更されています。新しい移行データが必要です: '+name);
    }
  }
  checkSource();
  const previous = allowed.reduce((r,k)=>{r[k]=props.getProperty(k);return r;},{});
  const lock = LockService.getScriptLock();lock.waitLock(10000);
  try {
    props.setProperty('ORACLE_SETUP_IN_PROGRESS','1');
    props.setProperties(config,false);
    for (const op of ['links.get','official.get','trash.get','memos.get','views.status']) {
      const actual = oracleCoreRpc_(op,{});
      if (digest(stable(actual)) !== setup.expected[op]) throw Error('Oracleの全レコード照合に失敗しました: '+op);
    }
    // The old main remains live. Reconcile clicks since the exported snapshot
    // using durable event IDs, then compare against current aggregate counts.
    // Retrying setup cannot count an already-reconciled event twice.
    const cutoff=Date.parse(oracleCoreRpc_('views.status',{}).capturedAt);
    const log=ss.getSheetByName('ClickLogs');
    if(log&&log.getLastRow()>1){
      const header=log.getRange(1,1,1,5).getDisplayValues()[0];
      if(header[0]!=='ID'||header[1]!=='リンクID'||header[4]!=='クリック日時') throw Error('クリック履歴の列を確認してください。');
      for(let start=2;start<=log.getLastRow();start+=1000){
        const rows=log.getRange(start,1,Math.min(1000,log.getLastRow()-start+1),5).getValues();
        const events=rows.filter(r=>r[4] instanceof Date&&r[4].getTime()>cutoff)
          .map(r=>({eventId:String(r[0]),id:String(r[1]),recordedAt:r[4].toISOString()}));
        for(let i=0;i<events.length;i+=200) oracleCoreRpc_('views.record',{events:events.slice(i,i+200)});
      }
    }
    const viewSheet=ss.getSheetByName('LinkViewCounts');
    if(!viewSheet) throw Error('閲覧数の元シートがありません。');
    const viewRows=viewSheet.getDataRange().getValues();
    if(JSON.stringify(viewRows[0].slice(0,3))!==JSON.stringify(['リンクID','閲覧数','公開'])) throw Error('閲覧数の列を確認してください。');
    const sourceViews=viewRows.slice(1).filter(r=>r[0]!==''||r[1]!==''||r[2]!=='')
      .map(r=>({id:String(r[0]),count:Math.max(0,Number(r[1])||0),public:r[2]!==false&&String(r[2]).toLowerCase()!=='false'}))
      .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    if(digest(stable({entries:sourceViews}))!==digest(stable(oracleCoreRpc_('views.get',{}))))
      throw Error('閲覧数の差分照合が一致しません。設定は有効化されません。');
    checkSource();
    props.deleteProperty('ORACLE_SETUP_JSON');
    console.log('GAS ORACLE READY: HTTPS、署名、主要データ6種類の移行、元データとの一致を確認しました。');
  } catch (error) {
    for (const key of allowed) {
      if (previous[key]===null) props.deleteProperty(key);
      else props.setProperty(key,previous[key]);
    }
    throw error;
  } finally {props.deleteProperty('ORACLE_SETUP_IN_PROGRESS');lock.releaseLock();}
}
