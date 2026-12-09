// Deploy in a separate Apps Script project, not the production LINK BASE project.
function doGet(e) {
  var origin = String(PropertiesService.getScriptProperties().getProperty('ORACLE_API_ORIGIN') || '').trim();
  // Fixed, operator-configured HTTPS origin. No URL supplied by the caller.
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/.test(origin)) origin = '';
  var diagnostics = !!(e && e.parameter && e.parameter.view === 'diagnostics');
  var page = HtmlService.createTemplateFromFile(diagnostics ? 'Index' : 'Finder');
  page.apiOrigin = origin;
  return page.evaluate().setTitle(diagnostics ? 'LINK BASE Cloud - 接続テスト' : 'LINK BASE Cloud - Finder検証版')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
