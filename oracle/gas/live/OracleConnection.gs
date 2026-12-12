function diagnoseOracleConnection() {
  for (const url of ['https://dns.google/resolve?name=linkbase.freemyip.com&type=A','http://linkbase.freemyip.com/health','https://linkbase.freemyip.com/health']) {
    try {
      const r=UrlFetchApp.fetch(url,{muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
      console.log(url+' HTTP '+r.getResponseCode());
      if(url.indexOf('dns.google')>=0) console.log(JSON.stringify(JSON.parse(r.getContentText()).Answer));
    } catch(e) { console.log(url+' '+String(e.message||e).slice(0,500)); }
  }
}
