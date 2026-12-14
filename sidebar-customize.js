/* Per-browser identity sidebar layout. UI-only: no changes to authentication or requests. */
(() => {
  'use strict';
  window.createLinkBaseOrderDialog = ({id, title, hint, canHide = false, getDefaults, onSave}) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'sidebar-customize-dialog';
    const heading = document.createElement('h2');
    heading.id = id;
    heading.textContent = title;
    dialog.setAttribute('aria-labelledby', heading.id);
    const description = document.createElement('p');
    description.textContent = hint;
    const list = document.createElement('div');
    list.className = 'sidebar-customize-list';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const actions = document.createElement('div');
    actions.className = 'sidebar-customize-actions';
    function action(name, label) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.action = name;
      button.textContent = label;
      actions.append(button);
      return button;
    }
    const reset = action('reset', '初期設定に戻す');
    const save = action('save', '保存');
    const close = action('close', '閉じる');
    dialog.append(heading, description, list, status, actions);
    document.body.append(dialog);
    let draft = [];
    function edit(items) {
      finishDrag(true);
      draft = items.map(item => ({...item}));
      status.textContent = '';
      paint();
    }
    let drag = null, scrollFrame = 0;
    function moveDraft(from, to) {
      if (from === to || from < 0 || to < 0 || from >= draft.length || to >= draft.length) return false;
      const [item] = draft.splice(from, 1);
      draft.splice(to, 0, item);
      return true;
    }
    function refreshMoveButtons() {
      Array.from(list.children).forEach((row, index) => {
        const [up, down] = row.querySelectorAll('button');
        up.disabled = index === 0;
        down.disabled = index === draft.length - 1;
      });
    }
    function updateDrag(y) {
      if (!drag) return;
      const rows = Array.from(list.children), from = rows.indexOf(drag.row);
      const others = rows.filter(row => row !== drag.row);
      const to = others.filter(row => { const rect = row.getBoundingClientRect(); return y > rect.top + rect.height / 2; }).length;
      if (moveDraft(from, to)) {
        list.insertBefore(drag.row, others[to] || null);
        refreshMoveButtons();
      }
    }
    function scrollDuringDrag() {
      scrollFrame = 0;
      if (!drag) return;
      const rect = list.getBoundingClientRect(), edge = 40;
      const speed = drag.y < rect.top + edge ? -Math.min(14, Math.ceil((rect.top + edge - drag.y) / 3)) : drag.y > rect.bottom - edge ? Math.min(14, Math.ceil((drag.y - rect.bottom + edge) / 3)) : 0;
      if (speed) {
        const before = list.scrollTop;
        list.scrollTop += speed;
        if (list.scrollTop !== before) updateDrag(drag.y);
      }
      scrollFrame = window.requestAnimationFrame(scrollDuringDrag);
    }
    function finishDrag(cancel = false) {
      if (!drag) return;
      const current = drag;
      drag = null;
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      current.row.classList.remove('is-dragging');
      list.classList.remove('is-dragging');
      if (list.hasPointerCapture(current.pointerId)) list.releasePointerCapture(current.pointerId);
      if (cancel) { draft = current.original; paint(); }
    }
    list.addEventListener('pointerdown', event => {
      const handle = event.target.closest('.sidebar-customize-handle');
      if (!handle || !list.contains(handle) || drag || event.button !== 0 || event.isPrimary === false) return;
      const row = handle.closest('.sidebar-customize-row');
      event.preventDefault();
      try { list.setPointerCapture(event.pointerId); } catch (_) { return; }
      drag = {row, pointerId: event.pointerId, y: event.clientY, original: draft.slice()};
      row.classList.add('is-dragging');
      list.classList.add('is-dragging');
      scrollFrame = window.requestAnimationFrame(scrollDuringDrag);
    });
    list.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag.y = event.clientY;
      updateDrag(drag.y);
    });
    list.addEventListener('pointerup', event => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      updateDrag(event.clientY);
      finishDrag();
    });
    for (const type of ['pointercancel', 'lostpointercapture']) list.addEventListener(type, event => {
      if (drag && event.pointerId === drag.pointerId) finishDrag(true);
    });
    dialog.addEventListener('close', () => finishDrag(true));
    function paint() {
      list.replaceChildren();
      draft.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'sidebar-customize-row';
        const handle = document.createElement('span');
        handle.className = 'sidebar-customize-handle';
        handle.setAttribute('aria-hidden', 'true');
        handle.textContent = '⠿';
        handle.title = 'ドラッグして並び替え';
        row.append(handle);
        const name = item.label;
        const label = document.createElement(canHide ? 'label' : 'span');
        label.className = 'order-item-label';
        if (canHide) {
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = !item.hidden;
          checkbox.addEventListener('change', () => { item.hidden = !checkbox.checked; });
          label.append(checkbox);
        }
        label.append(document.createTextNode(name));
        row.append(label);
        for (const [text, offset] of [['上へ', -1], ['下へ', 1]]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = text;
          button.setAttribute('aria-label', name + 'を' + text);
          button.disabled = index + offset < 0 || index + offset >= draft.length;
          button.addEventListener('click', () => {
            if (drag) return;
            const current = draft.indexOf(item), target = current + offset;
            if (!moveDraft(current, target)) return;
            paint();
            const focusButtons = list.children[target]?.querySelectorAll('button');
            focusButtons?.[offset === -1 ? 0 : 1]?.focus();
          });
          row.append(button);
        }
        list.append(row);
      });
    }
    close.addEventListener('click', () => dialog.close());
    reset.addEventListener('click', () => edit(getDefaults()));
    save.addEventListener('click', () => {
      finishDrag();
      try {
        onSave(draft);
        status.textContent = '保存しました。';
      } catch (error) {
        status.textContent = error.message || '保存できませんでした。';
      }
    });
    return {
      open(items) { edit(items); dialog.showModal(); },
      close() { if (dialog.open) dialog.close(); }
    };
  };

  window.setupLinkBaseSidebarPreferences = (role, getIdentity) => {
    const root = role === 'visitor' ? document.getElementById('linksPanel') : document.getElementById('finderWindow');
    const sidebar = root?.querySelector('.sidebar');
    if (!sidebar || sidebar.dataset.personalizationReady === 'true') return;
    sidebar.dataset.personalizationReady = 'true';
    const original = Array.from(sidebar.children);
    const adminSettingsPage = role === 'admin' ? root.querySelector('#adminSettingsPanel') : null;
    const customizePage = adminSettingsPage ? root.querySelector('#adminSidebarCustomizePage') : null;
    const settings = customizePage ? sidebar.querySelector('#sidebarSettingsFolder') : sidebar.querySelector('#displayModeSettings')?.closest('details');
    const fixedSettings = settings?.parentElement === sidebar ? settings : null;
    const settingsItems = customizePage ? adminSettingsPage.querySelector('#lbAdminCustomizeRows') : fixedSettings?.querySelector('.sidebar-section-items');
    const entries = original.filter(node => node.matches('button.side-item,a.side-item,details')).map((node, index) => ({
      node, id: node.id || node.dataset.view || 'folder-' + index,
      label: (node.querySelector(':scope > summary > .lb-side-title') || node.querySelector(':scope > .lb-side-title') || node.querySelector(':scope > summary') || node).textContent.trim().replace(/\s+/g, ' ')
    })).filter(entry => !settingsItems || entry.node !== fixedSettings);
    const account = sidebar.querySelector('.sidebar-account');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'side-item sidebar-customize-trigger';
    if (settingsItems) {
      trigger.innerHTML = '<span class="lb-side-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="2" fill="currentColor" stroke="none"/></svg></span><span class="lb-side-title">カスタマイズ</span>';
      if(customizePage){trigger.id='adminSidebarCustomize';trigger.className='lb-settings-row sidebar-customize-trigger';trigger.dataset.lbIconTone='neutral';trigger.setAttribute('aria-label','サイドバーのカスタマイズ');trigger.querySelector('.lb-side-title').textContent='サイドバーのカスタマイズ';}
      settingsItems.append(trigger);
    } else {
      trigger.innerHTML = '<span class="lb-side-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="2" fill="currentColor" stroke="none"/></svg></span><span class="lb-side-title">サイドバーをカスタマイズ</span>';
      if (account) sidebar.insertBefore(trigger, account);
      else sidebar.append(trigger);
    }
    trigger.setAttribute('aria-expanded', 'false');
    const anchor = settingsItems ? fixedSettings : trigger;
    let activeKey = null, saved = [], editingKey = null;
    function key() {
      const identity = getIdentity();
      return identity ? (role === 'admin' ? 'linkBaseSidebarV2:admin:' + identity : 'linkBaseSidebarV1:' + role + ':' + identity) : null;
    }
    function normalize(value) {
      const result = [], seen = new Set();
      if (Array.isArray(value)) for (const item of value) {
        if (!item || typeof item.id !== 'string' || seen.has(item.id) || !entries.some(entry => entry.id === item.id)) continue;
        seen.add(item.id);
        result.push({id: item.id, hidden: item.hidden === true});
      }
      for (const entry of entries) {
        if (seen.has(entry.id)) continue;
        const item = {id: entry.id, hidden: false};
        const after = entry.node.dataset.defaultAfter;
        const previous = after ? result.findIndex(existing => existing.id === after) : -1;
        if (previous >= 0) result.splice(previous + 1, 0, item);
        else result.push(item);
      }
      return result;
    }
    const defaults = normalize([]);
    function apply() {
      for (const item of saved) {
        const entry = entries.find(entry => entry.id === item.id);
        if (!entry) continue;
        entry.node.classList.toggle('sidebar-personal-hidden', item.hidden);
        sidebar.insertBefore(entry.node, anchor);
      }
      if (account) sidebar.append(account);
    }
    function sync(force = false) {
      const next = key();
      if (!force && next === activeKey) return;
      activeKey = next;
      let value = null;
      if (next) {
        try { value = JSON.parse(localStorage.getItem(next)); } catch (_) {}
      }
      saved = normalize(value);
      apply();
      if (next !== editingKey) editor.close();
    }
    // Edit in the actual sidebar. The old shared order dialog is retained for
    // unrelated features; it is no longer used for sidebar customization.
    let draft=[], drag=null, scrollFrame=0, oldScroll=0;
    const editHost=document.createElement('section');editHost.className='lb-sidebar-edit';editHost.hidden=true;
    editHost.setAttribute('aria-label','サイドバーの並べ替え');
    const editHead=document.createElement('div');editHead.className='lb-sidebar-edit-head';
    const heading=document.createElement('strong');heading.textContent='並べ替え';
    const actions=document.createElement('div');actions.className='lb-sidebar-edit-actions';
    const makeButton=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;};
    const done=makeButton('完了',saveEdit),cancel=makeButton('キャンセル',()=>editor.close()),reset=makeButton('初期設定',()=>{if(drag)finishDrag(true);draft=defaults.map(i=>({...i}));paintEdit();});
    done.className='lb-edit-done';actions.append(cancel,done);
    const hint=document.createElement('small');hint.textContent='項目をドラッグして移動。− で非表示、＋ で復元。';
    const status=document.createElement('p');status.className='lb-sidebar-edit-status';status.setAttribute('role','status');
    editHead.append(heading,actions,hint,status);
    const list=document.createElement('div');list.className='lb-sidebar-edit-list';list.setAttribute('role','list');
    reset.className='lb-sidebar-edit-reset';editHost.append(editHead,list,reset);(customizePage||sidebar).append(editHost);
    const scrollHost=customizePage?editHost:sidebar;
    const entryFor=id=>entries.find(e=>e.id===id);
    const rowFor=id=>Array.from(list.children).find(e=>e.dataset.entryId===id);
    function moveItem(id,to){
      const from=draft.findIndex(x=>x.id===id);
      if(from<0||from===to||to<0||to>=draft.length)return false;
      const [item]=draft.splice(from,1);draft.splice(to,0,item);return true;
    }
    function paintEdit(){
      list.replaceChildren();
      draft.forEach((item,index)=>{
        const entry=entryFor(item.id);if(!entry)return;
        const row=document.createElement('div');row.className='lb-sidebar-edit-row';row.dataset.entryId=item.id;row.setAttribute('role','listitem');
        const card=document.createElement('div');card.className='lb-sidebar-edit-card';
        card.style.setProperty('--lb-jiggle-delay',(-index%4)*.045+'s');
        const icon=entry.node.querySelector(':scope > .lb-side-icon, :scope > summary > .lb-side-icon');
        if(icon)card.append(icon.cloneNode(true));
        else{const fallback=document.createElement('span');fallback.className='lb-edit-fallback-icon';fallback.textContent=entry.node.tagName==='DETAILS'?'▱':'≡';fallback.setAttribute('aria-hidden','true');card.append(fallback);}
        const label=document.createElement('span');label.className='lb-sidebar-edit-label';label.textContent=entry.label;
        const handle=document.createElement('span');handle.className='lb-sidebar-edit-grip';handle.textContent='⠿';handle.setAttribute('aria-hidden','true');
        const toggle=makeButton(item.hidden?'＋':'−',()=>{if(drag)return;item.hidden=!item.hidden;row.classList.toggle('lb-edit-hidden',item.hidden);toggle.textContent=item.hidden?'＋':'−';toggle.setAttribute('aria-label',entry.label+(item.hidden?'を表示':'を非表示'));});
        toggle.className='lb-sidebar-edit-visibility';toggle.setAttribute('aria-label',entry.label+(item.hidden?'を表示':'を非表示'));
        row.classList.toggle('lb-edit-hidden',item.hidden);row.tabIndex=0;row.setAttribute('aria-label',entry.label+'、上下の矢印キーでも移動できます');
        row.addEventListener('keydown',e=>{if(e.target!==row||drag||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const from=draft.indexOf(item),to=from+(e.key==='ArrowUp'?-1:1);if(moveItem(item.id,to)){paintEdit();rowFor(item.id)?.focus({preventScroll:true});}});
        card.append(label,handle,toggle);row.append(card);list.append(row);
      });
    }
    function positionGhost(x,y){
      if(!drag)return;drag.x=x;drag.y=y;drag.ghost.style.transform='translate3d('+Math.round(x-drag.offsetX)+'px,'+Math.round(y-drag.offsetY)+'px,0)';
    }
    function updateDrag(x,y){
      if(!drag)return;positionGhost(x,y);
      const others=Array.from(list.children).filter(row=>row!==drag.row);
      const center=y-drag.offsetY+drag.height/2;
      const to=others.filter(row=>{const r=row.getBoundingClientRect();return center>r.top+r.height/2;}).length;
      if(moveItem(drag.row.dataset.entryId,to))list.insertBefore(drag.row,others[to]||null);
    }
    function scrollDrag(){
      scrollFrame=0;if(!drag)return;
      const r=scrollHost.getBoundingClientRect(),header=editHead.getBoundingClientRect(),top=Math.max(r.top,header.bottom),edge=44;
      const speed=drag.y<top+edge?-Math.min(18,Math.ceil((top+edge-drag.y)/3)):drag.y>r.bottom-edge?Math.min(18,Math.ceil((drag.y-r.bottom+edge)/3)):0;
      if(speed){const before=scrollHost.scrollTop;scrollHost.scrollTop+=speed;if(before!==scrollHost.scrollTop)updateDrag(drag.x,drag.y);}
      scrollFrame=requestAnimationFrame(scrollDrag);
    }
    function finishDrag(cancelled=false){
      if(!drag)return;const current=drag;drag=null;
      if(scrollFrame)cancelAnimationFrame(scrollFrame);scrollFrame=0;
      current.ghost.remove();current.row.classList.remove('lb-edit-placeholder');list.classList.remove('lb-edit-dragging');
      if(list.hasPointerCapture?.(current.pointerId))list.releasePointerCapture(current.pointerId);
      if(cancelled){draft=current.original;paintEdit();}
    }
    list.addEventListener('pointerdown',e=>{
      if(e.button!==0||e.isPrimary===false||drag||e.target.closest('button'))return;
      const row=e.target.closest('.lb-sidebar-edit-row');if(!row||!list.contains(row))return;
      const rect=row.getBoundingClientRect();e.preventDefault();
      try{list.setPointerCapture(e.pointerId);}catch{return;}
      const ghost=row.cloneNode(true);ghost.className='lb-sidebar-edit-ghost';ghost.inert=true;ghost.setAttribute('aria-hidden','true');
      ghost.style.width=rect.width+'px';ghost.style.height=rect.height+'px';document.body.append(ghost);
      drag={row,ghost,pointerId:e.pointerId,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top,height:rect.height,x:e.clientX,y:e.clientY,original:draft.map(i=>({...i}))};
      row.classList.add('lb-edit-placeholder');list.classList.add('lb-edit-dragging');
      positionGhost(e.clientX,e.clientY);scrollFrame=requestAnimationFrame(scrollDrag);
    });
    list.addEventListener('pointermove',e=>{if(!drag||drag.pointerId!==e.pointerId)return;e.preventDefault();updateDrag(e.clientX,e.clientY);});
    list.addEventListener('pointerup',e=>{if(!drag||drag.pointerId!==e.pointerId)return;updateDrag(e.clientX,e.clientY);finishDrag();});
    for(const type of ['pointercancel','lostpointercapture'])list.addEventListener(type,e=>{if(drag&&drag.pointerId===e.pointerId)finishDrag(true);});
    window.addEventListener('pagehide',()=>finishDrag(true));
    function saveEdit(){
      if(drag)finishDrag();
      if(key()!==editingKey||!activeKey){status.textContent='利用者情報を確認できません。';return;}
      const next=normalize(draft);
      try{localStorage.setItem(activeKey,JSON.stringify(next));}
      catch{status.textContent='保存できませんでした。';return;}
      saved=next;editor.close();apply();
    }
    const editor={
      open(items){if(!editHost.hidden&&(!customizePage||!customizePage.hidden))return;if(customizePage)customizePage.showModal();oldScroll=scrollHost.scrollTop;draft=items.map(i=>({...i}));status.textContent='';paintEdit();if(!customizePage)sidebar.classList.add('lb-sidebar-editing');editHost.hidden=false;trigger.setAttribute('aria-expanded','true');scrollHost.scrollTop=0;},
      close(returnToSettings=true){finishDrag(true);if(editHost.hidden)return;editHost.hidden=true;if(!customizePage)sidebar.classList.remove('lb-sidebar-editing');trigger.setAttribute('aria-expanded','false');scrollHost.scrollTop=oldScroll;editingKey=null;if(customizePage&&returnToSettings&&!customizePage.hidden)adminSettingsPage.showModal();}
    };
    if(customizePage){const observer=new MutationObserver(()=>{if(customizePage.hidden)editor.close(false);});observer.observe(customizePage,{attributes:true,attributeFilter:['hidden']});}
    trigger.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();sync();editingKey=activeKey;
      if(!activeKey)return;
      editor.open(saved);
    });
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!editHost.hidden&&(customizePage||sidebar).contains(document.activeElement)){e.preventDefault();e.stopPropagation();editor.close();}},true);
    window.addEventListener('storage', event => {
      if (event.key === activeKey || event.key === null) sync(true);
    });
    window.addEventListener('pageshow', () => sync(true));
    // Admin groups work as an accordion. Keep the active group's submenu reachable
    // when in-app navigation restores a selected item, without forcing a user-opened group closed.
    if(role==='admin'){
      const groups=()=>Array.from(sidebar.children).filter(n=>n.matches('details'));
      sidebar.addEventListener('toggle',event=>{const group=event.target;if(group.parentElement!==sidebar||!group.matches('details')||!group.open)return;for(const other of groups())if(other!==group&&other.open)other.open=false;},true);
      const observer=new MutationObserver(records=>{for(const record of records){const node=record.target;if(!node.matches?.('button.side-item.selected')||record.oldValue?.split(/\s+/).includes('selected'))continue;const group=groups().find(d=>d.contains(node));if(group&&!group.open)group.open=true;}});
      observer.observe(sidebar,{subtree:true,attributes:true,attributeFilter:['class'],attributeOldValue:true});
    }
    // The existing visitor identity can be updated without a navigation.
    sync();
    window.setInterval(() => sync(), 1000);
  };
})();
