function doGet(e) {
  const base = 'https://raw.githubusercontent.com/morigu812-svg/My-Links/' +
    encodeURIComponent('オラクル') + '/oracle/gas/web/';
  const diagnostics = !!(e && e.parameter && e.parameter.view === 'diagnostics');
  const page = diagnostics ? 'Diagnostics.html' : 'Index.html';
  try {
    const response = UrlFetchApp.fetch(base + page, {
      muteHttpExceptions: true,
      followRedirects: false
    });
    if (response.getResponseCode() !== 200) {
      throw new Error('GitHub HTTP ' + response.getResponseCode());
    }
    const html = response.getContentText('UTF-8');
    if (html.indexOf('<!-- LINK BASE Cloud test UI -->') === -1 ||
        html.indexOf('</html>') === -1) {
      throw new Error('Invalid page');
    }
    return HtmlService.createHtmlOutput(html)
      .setTitle(diagnostics ? 'LINK BASE Cloud - 接続テスト' : 'LINK BASE Cloud - 試験版')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (err) {
    console.error('LINK BASE page load failed: ' + String(err));
    return HtmlService.createHtmlOutput(
      '<h2>LINK BASE Cloud</h2><p>画面の取得に失敗しました。再読み込みしてください。</p>'
    ).setTitle('LINK BASE Cloud - 読み込みエラー');
  }
}
