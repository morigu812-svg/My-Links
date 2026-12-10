// Optional editor-only preflight for the existing-data deployment mode.
// Add only to an authorized project containing the original application Code.gs.
// This is not a web endpoint, does not run at startup, reads only sheet headers,
// and never writes data/properties, sends credentials, or contacts Oracle.
function checkExistingDataConfiguration_() {
  const result={mode:'existing-data',ok:false,storageReady:false,flagsReady:false,sheets:[],liveApplicationVerified:false};
  const props=PropertiesService.getScriptProperties();
  const flags=['ORACLE_CORE_ENABLED','ORACLE_CORE_ENGAGEMENT_ENABLED','ORACLE_MIGRATION_CHECK_ENABLED'];
  result.flagsReady=flags.every(name=>{
    const value=props.getProperty(name);
    return value===null||value===''||value==='0';
  });
  const id=props.getProperty(SPREADSHEET_PROPERTY);
  if(!result.flagsReady||!id)return result;
  try{
    const ss=SpreadsheetApp.openById(id);
    const specs=[
      [SHEET_NAME,HEADERS,false],
      [OFFICIAL_SHEET_NAME,OFFICIAL_HEADERS,false],
      [TRASH_SHEET_NAME,TRASH_HEADERS,false],
      [MEMOS_SHEET_NAME,MEMOS_HEADERS,false],
      [VISITOR_FAVORITES_SHEET,['利用者','リンクID'],true],
      ['LinkViewCounts',['リンクID','閲覧数','公開'],true]
    ];
    for(const [name,headers,ordered] of specs){
      const sheet=ss.getSheetByName(name);
      const width=sheet?sheet.getLastColumn():0;
      // Reject unexpectedly wide schemas; do not expose extra header values.
      const values=width>0&&width<=128?sheet.getRange(1,1,1,width).getDisplayValues()[0].map(String):[];
      const matching=headers.filter(h=>values.filter(v=>v===h).length===1).length;
      const orderOk=!ordered||headers.every((h,i)=>values[i]===h);
      result.sheets.push({name,exists:!!sheet,required:headers.length,matching,ok:!!sheet&&matching===headers.length&&orderOk});
    }
    result.storageReady=result.sheets.length===specs.length&&result.sheets.every(s=>s.ok);
    result.ok=result.flagsReady&&result.storageReady;
  }catch(_){
    // Do not include the provider error, spreadsheet ID, or any cell values.
    result.storageReady=false;
    result.ok=false;
  }
  return result;
}
