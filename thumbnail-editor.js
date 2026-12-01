/* Thumbnail selection shared by add/edit. Upload only on Save. */
(()=>{'use strict';
window.createLinkBaseThumbnailEditor=function(upload){
 const byId=id=>document.getElementById(id),url=byId('fThumbnailUrl'),file=byId('fThumbnailFile'),preview=byId('fThumbnailPreview'),status=byId('thumbnailStatus'),remove=byId('removeThumbnail');
 let available=false,fallback='',pending=null,uploaded='',selectionError='',generation=0,previewUrl='';
 function clearPreviewUrl(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}}
 function valid(value){if(!value)return '';if(/^\.\/assets\/site-thumbnails\/[\w-]+\.(webp|png|jpe?g)$/.test(value))return value;const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPSの画像URLを入力してください。');return u.href;}
 function show(src){preview.hidden=!src;preview.removeAttribute('src');if(src)preview.src=src;}
 preview.addEventListener('error',()=>{preview.hidden=true;status.textContent='画像を表示できません。画像URLや公開設定を確認してください。';});
 url.addEventListener('input',()=>{generation++;pending=null;uploaded='';selectionError='';file.value='';clearPreviewUrl();try{show(valid(url.value.trim())||fallback);status.textContent='';url.setCustomValidity('');}catch(error){show('');status.textContent=error.message;url.setCustomValidity(error.message);}});
 file.addEventListener('change',()=>{generation++;pending=file.files[0]||null;uploaded='';selectionError='';clearPreviewUrl();url.setCustomValidity('');if(!pending){show(url.value.trim()||fallback);return;}if(!/^image\/(jpeg|png|webp)$/.test(pending.type)||!pending.size||pending.size>12*1024*1024){pending=null;file.value='';selectionError='12 MiB以下の空でないJPEG・PNG・WebP画像を選択してください。';status.textContent=selectionError;show(url.value.trim()||fallback);return;}url.value='';previewUrl=URL.createObjectURL(pending);show(previewUrl);status.textContent='保存すると画像を公開します。画像は表示用に縮小されます。';});
 remove.addEventListener('click',()=>{generation++;pending=null;uploaded='';selectionError='';url.value='';file.value='';clearPreviewUrl();url.setCustomValidity('');show(fallback);status.textContent=fallback?'既存のサムネイルに戻します。保存すると変更されます。':'保存するとサムネイルを解除します。';});
 async function encode(source){
  const objectUrl=URL.createObjectURL(source);
  try{const image=new Image();image.src=objectUrl;await image.decode();if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>64000000)throw Error('画像の解像度が大きすぎます。縮小してから選択してください。');
   const scale=Math.min(1,1280/image.naturalWidth,1280/image.naturalHeight),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',0.85).split(',')[1];
  }finally{URL.revokeObjectURL(objectUrl);}
 }
 return {
  open(link,ready){generation++;available=ready;fallback=window.LinkBaseThumbnails?.defaultUrl(link?.id)||'';pending=null;uploaded='';selectionError='';clearPreviewUrl();url.value=link?.thumbnailUrl||'';file.value='';url.setCustomValidity('');url.disabled=file.disabled=remove.disabled=!ready;show(url.value||fallback);status.textContent=ready?'画像を選ぶか、HTTPSの画像URLを入力してください。':'サムネイルの保存にはGASの更新が必要です。';},
  async prepare(){if(!available)return undefined;if(selectionError)throw Error(selectionError);if(!pending)return valid(url.value.trim());if(uploaded)return uploaded;const selected=pending,version=generation;status.textContent='画像を保存中…';const data=await encode(selected);if(version!==generation)throw Error('画像の選択が変わりました。もう一度保存してください。');const result=await upload(data);if(version!==generation)throw Error('画像の選択が変わりました。もう一度保存してください。');if(!result?.url)throw Error('画像の保存先を確認できませんでした。');uploaded=valid(result.url);return uploaded;},
  sync(){url.disabled=file.disabled=remove.disabled=!available;},
  close(){generation++;clearPreviewUrl();}
 };
};
})();