/* Site-specific artwork. Unknown/unverified links keep their original card layout. */
(()=>{'use strict';
const files={"f290b219-4132-45ab-9639-e2bde221d2ea":"f290b219-4132-45ab-9639-e2bde221d2ea.webp","5db47efa-5244-4702-a733-c041b27129ac":"5db47efa-5244-4702-a733-c041b27129ac.webp","ddfae4b6-3665-4e57-8d3c-2acb074c6d98":"ddfae4b6-3665-4e57-8d3c-2acb074c6d98.webp","0af393db-ef99-4e48-a2b0-361068d62c56":"0af393db-ef99-4e48-a2b0-361068d62c56.webp","12868e7f-195e-435e-b56c-60bec8ebd2e9":"12868e7f-195e-435e-b56c-60bec8ebd2e9.webp","de9ab41c-9f36-4427-8210-3f55dd818259":"de9ab41c-9f36-4427-8210-3f55dd818259.webp","8642cdf0-4eeb-44e3-80a4-8d871f3c3db6":"8642cdf0-4eeb-44e3-80a4-8d871f3c3db6.webp","bfd8707c-c7c5-425f-8a6f-5ec01ee9f37c":"bfd8707c-c7c5-425f-8a6f-5ec01ee9f37c.webp","9eae6b99-7138-44a6-b842-cf5335c5a4b7":"9eae6b99-7138-44a6-b842-cf5335c5a4b7.webp","9c5e5594-5e71-4148-9b27-8cdf2b38037a":"9c5e5594-5e71-4148-9b27-8cdf2b38037a.webp","7ab728ee-c541-45aa-a30d-8a28b8e24df4":"7ab728ee-c541-45aa-a30d-8a28b8e24df4.webp","b1381811-0895-4ec6-bb9d-a97f1b5784b0":"b1381811-0895-4ec6-bb9d-a97f1b5784b0.webp","a41f0fda-2dd0-424a-b63e-4a5c52d04616":"a41f0fda-2dd0-424a-b63e-4a5c52d04616.webp","4fe2c275-de41-4c95-84c2-045027fd7b4a":"4fe2c275-de41-4c95-84c2-045027fd7b4a.webp","5da142eb-eaff-4076-b7e1-a9c939e3b1a0":"5da142eb-eaff-4076-b7e1-a9c939e3b1a0.webp","cbe57c5e-b855-4a34-8b1b-45d1b5cc8570":"cbe57c5e-b855-4a34-8b1b-45d1b5cc8570.webp","e77968dc-0162-4a19-b495-126f0c289b08":"e77968dc-0162-4a19-b495-126f0c289b08.webp","a668fc9a-673d-4f63-9aa6-2833a29b992e":"a668fc9a-673d-4f63-9aa6-2833a29b992e.webp","d65ba00c-c8b5-4f0e-98e4-c7a6b7626c9f":"d65ba00c-c8b5-4f0e-98e4-c7a6b7626c9f.webp","ad573cb5-2b39-4b58-a45b-f9b50f1f98d7":"ad573cb5-2b39-4b58-a45b-f9b50f1f98d7.webp","9860b93e-86cd-44ac-9bd4-8e1c9e4c72b5":"9860b93e-86cd-44ac-9bd4-8e1c9e4c72b5.webp","689c7f45-74b7-4bfe-9de1-0b444ffc8bf8":"689c7f45-74b7-4bfe-9de1-0b444ffc8bf8.webp","527de10b-51ad-4035-8b2b-61c60a1f1044":"527de10b-51ad-4035-8b2b-61c60a1f1044.webp","2790e62e-de75-40e0-bc06-5dff4a2981c5":"2790e62e-de75-40e0-bc06-5dff4a2981c5.webp","9e49f1a6-dfa9-4a2b-a0a1-b9b7bb3f0f5e":"9e49f1a6-dfa9-4a2b-a0a1-b9b7bb3f0f5e.webp","9fe5a681-7fe3-4a25-89ff-c4318a4bd1a2":"9fe5a681-7fe3-4a25-89ff-c4318a4bd1a2.webp","d582739a-1f2d-45b0-8d3b-d1a63dada879":"d582739a-1f2d-45b0-8d3b-d1a63dada879.webp","51ade31b-0620-41e7-8f5d-96e60eb5addb":"51ade31b-0620-41e7-8f5d-96e60eb5addb.webp","560dc742-5cdb-4c28-8915-18274b875a98":"560dc742-5cdb-4c28-8915-18274b875a98.webp","6cd6a791-9b7a-4f2c-b994-519cbfc58acb":"6cd6a791-9b7a-4f2c-b994-519cbfc58acb.webp","19bcfb05-8ba8-4495-81ea-a464c07318ba":"19bcfb05-8ba8-4495-81ea-a464c07318ba.webp","d31cccea-5a6a-47a2-9cce-d0a2ef2179c0":"d31cccea-5a6a-47a2-9cce-d0a2ef2179c0.webp","03d2c464-8218-43fa-b591-c641dc230452":"03d2c464-8218-43fa-b591-c641dc230452.webp","f341efb2-35a3-4986-92c0-b3271e3ca785":"f341efb2-35a3-4986-92c0-b3271e3ca785.webp","3a7eb39b-c50f-4d06-9ab9-2a8020c0d9e8":"3a7eb39b-c50f-4d06-9ab9-2a8020c0d9e8.webp","3ad9196c-61c3-472c-9651-6eac167dd5be":"3ad9196c-61c3-472c-9651-6eac167dd5be.webp","fe61a908-a626-415c-b3ea-5b9db6e7b059":"fe61a908-a626-415c-b3ea-5b9db6e7b059.webp","a738ae6e-5910-4f16-b13a-2ef663378d05":"a738ae6e-5910-4f16-b13a-2ef663378d05.webp","0fffd4af-5c84-4c36-8157-75af440e242d":"0fffd4af-5c84-4c36-8157-75af440e242d.webp","89a75f77-bc20-453b-bac8-76b0e0d01ad7":"89a75f77-bc20-453b-bac8-76b0e0d01ad7.webp","ee6206c1-1558-4d74-b848-2ae00b51403d":"ee6206c1-1558-4d74-b848-2ae00b51403d.webp","ec877b3d-ad0b-4571-aabe-f751d55ccb78":"ec877b3d-ad0b-4571-aabe-f751d55ccb78.webp","567ca1fa-f47c-4713-bc48-c6dc1864e864":"567ca1fa-f47c-4713-bc48-c6dc1864e864.webp","d5115b45-8b61-4428-91d2-0fc36031b969":"d5115b45-8b61-4428-91d2-0fc36031b969.webp","94611ef3-63f2-4147-b452-e30babec96ea":"94611ef3-63f2-4147-b452-e30babec96ea.webp","c857b982-2b0d-4b30-9a50-12223dc93b80":"c857b982-2b0d-4b30-9a50-12223dc93b80.webp","ca13af0d-89ac-4a5a-b4ea-078292c0073e":"ca13af0d-89ac-4a5a-b4ea-078292c0073e.webp","90238e97-4f9e-4fd3-8a08-5394b462655e":"90238e97-4f9e-4fd3-8a08-5394b462655e.webp","39b386ba-6756-4f36-8500-4746172bf9c3":"39b386ba-6756-4f36-8500-4746172bf9c3.webp","9a887be2-dc08-4cd9-b0f8-56a4831bbb73":"9a887be2-dc08-4cd9-b0f8-56a4831bbb73.webp","9fa37451-719b-47ef-9d41-b791bc4fea79":"9fa37451-719b-47ef-9d41-b791bc4fea79.webp","930b3183-81f7-44aa-8002-99cd04565e4e":"930b3183-81f7-44aa-8002-99cd04565e4e.webp","3cff20e6-ba74-4ef8-aafc-35e3ed0873b1":"3cff20e6-ba74-4ef8-aafc-35e3ed0873b1.webp","102e9b0b-d6c9-4cfd-bb0d-9a8501687b1b":"102e9b0b-d6c9-4cfd-bb0d-9a8501687b1b.webp","539bf3a0-7765-479e-a68f-619b5893a54c":"539bf3a0-7765-479e-a68f-619b5893a54c.webp","a41be251-7ffd-4349-bab8-bd70c6db85fc":"a41be251-7ffd-4349-bab8-bd70c6db85fc.webp","7fe52f06-6d7b-4925-907d-207e01e1cde5":"7fe52f06-6d7b-4925-907d-207e01e1cde5.webp","48141363-1695-48e1-8792-312e779a621f":"48141363-1695-48e1-8792-312e779a621f.webp","8feaf124-60f4-4564-aecb-33debaa4fe40":"8feaf124-60f4-4564-aecb-33debaa4fe40.webp","4c5642c2-3bb5-4d6f-b8f5-dd58b0cc1687":"5db47efa-5244-4702-a733-c041b27129ac.webp","974ec347-9b04-4b7e-92f8-d704826f25a7":"5db47efa-5244-4702-a733-c041b27129ac.webp","3d614269-dc1f-402a-854e-cdc2ab648c8b":"5db47efa-5244-4702-a733-c041b27129ac.webp","71472b46-296f-4ed5-994d-149207ac4226":"5db47efa-5244-4702-a733-c041b27129ac.webp","0761b7f2-b0af-4cb7-8948-8fbfd192511b":"5db47efa-5244-4702-a733-c041b27129ac.webp","a3a3f8a0-3e40-4ba8-ab7e-3c8c701d05cd":"5db47efa-5244-4702-a733-c041b27129ac.webp","d6958f38-57ac-41f0-9bc5-868f7962946e":"5db47efa-5244-4702-a733-c041b27129ac.webp","099b1ba2-9bf1-4e7e-b44f-276f61babb42":"5db47efa-5244-4702-a733-c041b27129ac.webp","a9bdaf58-0a11-4ec5-848d-be53193b9e19":"5db47efa-5244-4702-a733-c041b27129ac.webp","ddee58bb-9a59-4d2e-bfbd-889c1b68cbdd":"5db47efa-5244-4702-a733-c041b27129ac.webp","9dde493e-b835-405d-95b7-e886ab85a59c":"5db47efa-5244-4702-a733-c041b27129ac.webp","32f93179-1a13-44c0-9db3-70a3cbdd017e":"32f93179-1a13-44c0-9db3-70a3cbdd017e.webp","1ac5263d-84cc-4559-899a-cf53b53142f9":"1ac5263d-84cc-4559-899a-cf53b53142f9.webp","0427e29c-32db-4bc7-aab4-59552a5a20a5":"0427e29c-32db-4bc7-aab4-59552a5a20a5.webp"};
const assetBase=new URL('./assets/site-thumbnails/',document.currentScript.src);
const defaultUrl=id=>files[id]?new URL(files[id],assetBase).href+'?v=lite720':'';
window.LinkBaseThumbnails={defaultUrl};
const cardVariants=new Set([
  "upload-624e2d74cca416191df811140d41efab9fe6a808af90f3125f0ede3d484277ab.webp",
  "upload-7c138e05d455640175650860acd286f29cc4cdb15c4c5ca01de4eb590168ae0f.webp",
  "upload-3b83c8e1d86498740c12f61c282b40e5631eb8af36391c15943c9425afe2dea2.webp",
  "upload-796efcad598e8faaad82c499f351ea221143e68007096c720c413d91df21c8e8.webp",
  "upload-9bd369e881ad391acea47ed5c4b74dc026e46180b1106bd3abb05704510e4182.webp",
  "upload-ff5fec237d65bb54850d1a26d577199a9f3455c7fd117b5dc8f48643bddeea6f.webp"
]);
function cardUrl(src){
 if(!src||!src.startsWith(assetBase.href))return src;
 const name=src.slice(assetBase.href.length);
 return cardVariants.has(name)?new URL('cards/'+name,assetBase).href:src;
}
function customUrl(value){if(!value)return '';try{const url=new URL(value,document.baseURI);if(url.protocol!=='https:'||url.username||url.password)return '';return url.href;}catch{return '';}}
Object.assign(files,{"c7b8ff15-2719-43d3-8f4e-59d5bdb700df":"c7b8ff15-2719-43d3-8f4e-59d5bdb700df.webp","12db7093-cdd0-4607-8e4b-b70b437d2741":"12db7093-cdd0-4607-8e4b-b70b437d2741.webp","60f839c4-c377-42a1-9cc5-d54b68ab242b":"60f839c4-c377-42a1-9cc5-d54b68ab242b.webp","d26dc956-192b-410f-a6b7-0aa14a08c412":"d26dc956-192b-410f-a6b7-0aa14a08c412.webp","daa2cf45-5ed8-40fd-94b9-2a447b489bd7":"daa2cf45-5ed8-40fd-94b9-2a447b489bd7.webp","7475ce08-4303-42ce-9a99-1235f05fa274":"7475ce08-4303-42ce-9a99-1235f05fa274.webp","7e27acd5-7214-47c0-9509-998486b09a53":"7e27acd5-7214-47c0-9509-998486b09a53.webp","fcc07425-67c9-4ac7-ad2e-a91451d38c2a":"fcc07425-67c9-4ac7-ad2e-a91451d38c2a.webp","dad8ed12-7632-4fa0-a0ca-9b25abb4f0f3":"dad8ed12-7632-4fa0-a0ca-9b25abb4f0f3.webp","90910cd6-3242-4fbd-a2df-dc7ecb94710c":"90910cd6-3242-4fbd-a2df-dc7ecb94710c.webp"});
const root=document.getElementById('list');
if(!root)return;
let measureFrame=0;
let pendingSections=new Set(),measureAll=false;
function measureDescriptions(sections=root.querySelectorAll('.lc-card-description')){
 measureFrame=0;
 // Read dimensions before writing visibility, avoiding repeated layouts.
 const updates=[];
 sections.forEach(section=>{
  const memo=section.querySelector('.memo'),button=section.querySelector('[data-description-toggle]');
  if(!memo||!button)return;
  updates.push([button,!section.classList.contains('is-expanded')&&memo.scrollHeight<=memo.clientHeight+1]);
 });
 for(const [button,hidden] of updates)if(button.hidden!==hidden)button.hidden=hidden;
}
function flushMeasure(){
 const sections=measureAll?root.querySelectorAll('.lc-card-description'):[...pendingSections].filter(section=>section.isConnected);
 pendingSections.clear();measureAll=false;measureDescriptions(sections);
}
function scheduleMeasure(section){
 if(section?.classList?.contains('lc-card-description'))pendingSections.add(section);
 else measureAll=true;
 if(!measureFrame)measureFrame=requestAnimationFrame(flushMeasure);
}
function decorate(card){
 const id=card.dataset.linkId||card.dataset.id,src=customUrl(card.dataset.thumbnailUrl)||defaultUrl(id);
 if(src&&!card.querySelector('.site-thumbnail')){
  const image=document.createElement('img');
  image.className='site-thumbnail';image.alt='';image.width=1672;image.height=941;
  image.loading='lazy';image.decoding='async';
  image.addEventListener('error',()=>{image.remove();card.classList.remove('has-site-thumbnail')},{once:true});
  image.referrerPolicy='no-referrer';
  const variant=cardUrl(src);
  if(variant!==src)image.addEventListener('error',function retryOriginal(event){
   event.stopImmediatePropagation();
   image.src=src;
  },{capture:true,once:true});
  image.src=variant;
  const media=card.querySelector('.lc-card-media');
  card.classList.add('has-site-thumbnail');
  if(media)media.prepend(image);else card.prepend(image);
 }
 const section=card.querySelector('.lc-card-description');if(section)scheduleMeasure(section);
}
root.addEventListener('click',event=>{
 const button=event.target.closest('[data-description-toggle]');
 if(!button||!root.contains(button))return;
 event.preventDefault();event.stopPropagation();
 const section=button.closest('.lc-card-description');
 const expanded=section.classList.toggle('is-expanded');
 button.setAttribute('aria-expanded',String(expanded));
 button.textContent=expanded?'閉じる':'もっと見る';
 scheduleMeasure(section);
});
let lastWidth=root.clientWidth,widthTimer=0;
function measureOnWidthChange(){
 const width=root.clientWidth;
 if(width===lastWidth)return;
 lastWidth=width;
 clearTimeout(widthTimer);
 widthTimer=setTimeout(()=>{widthTimer=0;scheduleMeasure();},120);
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(measureOnWidthChange).observe(root);
else addEventListener('resize',measureOnWidthChange,{passive:true});
function scan(node){
 if(node.nodeType!==1)return;
 if(node.matches('.lc-link-card'))decorate(node);
 node.querySelectorAll('.lc-link-card').forEach(decorate);
}
root.querySelectorAll('.lc-link-card').forEach(decorate);
new MutationObserver(records=>{
 const removed=new Set();
 for(const record of records)for(const node of record.removedNodes||[])removed.add(node);
 const added=new Set();
 for(const record of records)for(const node of record.addedNodes){
  if(!removed.has(node)&&!added.has(node)){added.add(node);scan(node);}
 }
}).observe(root,{childList:true,subtree:true});
})();

