(() => {
 const entries=[];let active=null;
 window.closeLinkBaseVisitorPanels=()=>{for(const item of entries){item.panel.hidden=true;document.getElementById(item.sidebarId)?.classList.remove('selected');}active=null;};
 window.mountLinkBaseVisitorPanel=(panel,title,sidebarId)=>{
  const content=document.querySelector('#linksPanel .finder-content');if(!content)return;panel.classList.add('lb-visitor-main-panel');panel.dataset.lbHistoryRoute=sidebarId;panel.setAttribute('aria-label',title);panel.hidden=true;content.append(panel);entries.push({panel,sidebarId});Object.defineProperty(panel,'open',{get:()=>!panel.hidden});
  panel.showModal=()=>{window.closeLinkBaseVisitorPanels();document.querySelector('#linksPanel .workspace').hidden=true;document.getElementById('chatOverlay')?.classList.remove('open');const dm=document.querySelector('#linksPanel .visitor-dm-main');if(dm?.open){dm.classList.remove('open');dm.close();}document.querySelector('#linksPanel .workspace').hidden=true;panel.hidden=false;active=panel;document.querySelectorAll('#linksPanel .sidebar .side-item.selected').forEach(e=>e.classList.remove('selected'));document.getElementById(sidebarId)?.classList.add('selected');};
  panel.close=()=>{panel.hidden=true;document.getElementById(sidebarId)?.classList.remove('selected');if(active===panel){active=null;const workspace=document.querySelector('#linksPanel .workspace');if(workspace)workspace.hidden=false;}};
 };
 document.addEventListener('click',e=>{const nav=e.target.closest?.('#linksPanel .sidebar .side-item');if(!nav||entries.some(x=>x.sidebarId===nav.id))return;const hadActive=active;window.closeLinkBaseVisitorPanels();if(hadActive){const workspace=document.querySelector('#linksPanel .workspace');if(workspace)workspace.hidden=false;}},true);
})();
