// Decode only the main document in a binary Safari WebArchive. No subresources,
// archived cookies, response headers or nested frames are restored.
const maxHTML=16*1024*1024;
const bytesToText=(bytes,encoding)=>{
  if(bytes.length>maxHTML)throw Error('HTMLは16MB以内のものを選んでください。');
  if(bytes[0]===255&&bytes[1]===254)encoding='utf-16le';
  else if(bytes[0]===254&&bytes[1]===255)encoding='utf-16be';
  else if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)encoding='utf-8';
  if(!encoding){
    const head=new TextDecoder().decode(bytes.subarray(0,1024));
    encoding=head.match(/<meta\b[^>]*?charset\s*=\s*["']?([\w.-]+)/i)?.[1];
  }
  let decoder;
  try{decoder=new TextDecoder(encoding||'utf-8');}catch{decoder=new TextDecoder();}
  const text=decoder.decode(bytes);
  if(text.includes('\0'))throw Error('バイナリファイルは表示できません。');
  return text;
};

function mainResource(bytes){
  const invalid=()=>{throw Error('SafariのWebアーカイブを読み取れません。保存したファイルを確認してください。');};
  const end=bytes.length-32;
  if(end<9||new TextDecoder().decode(bytes.subarray(0,8))!=='bplist00')invalid();
  function integer(pos,size){
    if(![1,2,4,8].includes(size)||pos<0||pos+size>bytes.length)invalid();
    let value=0;
    for(let i=0;i<size;i++)value=value*256+bytes[pos+i];
    if(!Number.isSafeInteger(value))invalid();
    return value;
  }
  const offsetSize=bytes[end+6],refSize=bytes[end+7];
  const count=integer(end+8,8),root=integer(end+16,8),table=integer(end+24,8);
  if(table<9||table+count*offsetSize>end||![1,2,4,8].includes(refSize))invalid();
  function object(ref){
    if(ref>=count)invalid();
    let pos=integer(table+ref*offsetSize,offsetSize);
    if(pos<8||pos>=table)invalid();
    const tag=bytes[pos++],kind=tag>>4;
    let size=tag&15;
    if(size===15){
      const marker=bytes[pos++];
      if(marker<16||marker>19)invalid();
      const width=2**(marker&15);
      size=integer(pos,width);
      pos+=width;
    }
    const length=size*(kind===13?2*refSize:kind===6?2:1);
    if(pos+length>table)invalid();
    return {kind,size,pos,data:bytes.subarray(pos,pos+length)};
  }
  function string(item){
    if(!item)return '';
    if(![5,6,7].includes(item.kind)||item.size>256)invalid();
    return new TextDecoder(item.kind===6?'utf-16be':'utf-8').decode(item.data);
  }
  function lookup(dict,name){
    if(!dict||dict.kind!==13||dict.size>128)invalid();
    for(let i=0;i<dict.size;i++){
      const key=object(integer(dict.pos+i*refSize,refSize));
      if(string(key)===name)return object(integer(dict.pos+(i+dict.size)*refSize,refSize));
    }
  }
  const main=lookup(object(root),'WebMainResource');
  const data=lookup(main,'WebResourceData');
  const mime=string(lookup(main,'WebResourceMIMEType'));
  if(!data||data.kind!==4)invalid();
  if(mime&&!/^(text\/html|application\/xhtml\+xml)\b/i.test(mime))throw Error('WebアーカイブのメインページがHTMLではありません。');
  return bytesToText(data.data,string(lookup(main,'WebResourceTextEncodingName')));
}

export async function readSourceFile(file){
  if(file.size>100*1024*1024)throw Error('Webアーカイブは100MB以内のものを選んでください。');
  const archive=/\.webarchive$/i.test(file.name)||await file.slice(0,8).text()==='bplist00';
  if(!archive&&file.size>maxHTML)throw Error('HTMLは16MB以内のものを選んでください。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(archive)return mainResource(bytes);
  return bytesToText(bytes);
}
