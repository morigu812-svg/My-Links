// Give parsing and syntax highlighting a separate, disposable execution context.
// Documents are data and are never evaluated or imported as scripts.
self.onmessage=({data:{mode,text,language}})=>{
  if(mode==='markdown'){
    importScripts('markdown.js?v=1');
    return self.postMessage({html:self.markdown.parse(text)});
  }
  importScripts('syntax0.js?v=1');
  const group=self.index[language];
  if(Number.isInteger(group)&&group>0)importScripts('syntax'+group+'.js?v=1');
  const lang=self.hljs.getLanguage(language);
  const html=lang&&text.length<=400000?self.hljs.highlight(text,{language,ignoreIllegals:true}).value:null;
  self.postMessage({html,name:lang?.name});
};
