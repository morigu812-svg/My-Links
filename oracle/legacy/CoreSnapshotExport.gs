// Editor-only export from the operator's PRIVATE, frozen spreadsheet backup.
// Add to LINK BASE Data Inventory, not to an existing deployed web app.
// No UrlFetch, no application password/session export, no source writes.
function exportCoreMigrationBackup_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SOURCE_SPREADSHEET_ID');
  if (!id || props.getProperty('CORE_MIGRATION_EXPORT_ENABLED') !== '1')
    throw Error('Enable export only for an authorized private backup.');
  const ss = SpreadsheetApp.openById(id);
  if (ss.getName() !== 'LINK BASE Migration Backup')
    throw Error('Select the frozen migration backup, not the live spreadsheet.');
  const source = DriveApp.getFileById(id);
  function privateFile(file) {
    return file.getSharingAccess() === DriveApp.Access.PRIVATE &&
      file.getEditors().length === 0 && file.getViewers().length === 0;
  }
  if (!privateFile(source)) throw Error('The source backup must not be shared.');
  const names = ['Links','OfficialLinks','Trash','Memos'];
  const tables = {};
  for (const name of names) {
    const sheet = ss.getSheetByName(name);
    if (!sheet) {
      if (name === 'Links') throw Error('Links sheet missing.');
      tables[name] = null;
      continue;
    }
    const height = sheet.getLastRow(), width = sheet.getLastColumn();
    if (height > 1001 || width > 32 || height < 1 || width < 1)
      throw Error('Review sheet dimensions: ' + name);
    const range = sheet.getRange(1,1,height,width);
    const formulas = range.getFormulas();
    if (formulas.some(row => row.some(Boolean)))
      throw Error('Formula cells require explicit migration review: ' + name);
    const values = range.getValues();
    const dateHeaders = ['作成日時','更新日時','削除日時'];
    tables[name] = values.map((row,i) => row.map((value,j) => {
      if (value instanceof Date) {
        if (i === 0 || !dateHeaders.includes(values[0][j]) || !Number.isFinite(value.getTime()))
          throw Error('Unsupported date cell in ' + name);
        return value.toISOString();
      }
      if (typeof value === 'string' || typeof value === 'boolean' ||
          typeof value === 'number' && Number.isFinite(value)) return value;
      throw Error('Unsupported cell type in ' + name);
    }));
  }
  // Source remains frozen by the operator; this is not a cross-sheet transaction.
  const json = JSON.stringify({format:'link-base-core-backup',version:1,
    capturedAt:new Date().toISOString(),tables:tables});
  if (Utilities.newBlob(json).getBytes().length > 8*1024*1024)
    throw Error('Snapshot exceeds 8 MiB; stop and review.');
  // Check the new file's permissions BEFORE writing any records.
  const name = 'linkbase-core-' + Utilities.getUuid() + '.json';
  const file = DriveApp.createFile(name, '', MimeType.PLAIN_TEXT);
  try {
    if (!privateFile(file)) throw Error('Private export file required.');
    file.setContent(json);
  } catch (error) {
    file.setTrashed(true);
    throw Error('Core export failed; no usable export was created.');
  }
  props.setProperty('CORE_MIGRATION_EXPORT_ENABLED','0');
  console.log('CORE EXPORT COMPLETE: ' + name);
}
