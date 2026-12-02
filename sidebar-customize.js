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
      else if (draft.some((item, i) => item.id !== current.original[i]?.id)) status.textContent = '並び順を変更しました。保存で反映します。';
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
    window.addEventListener('blur', () => finishDrag(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) finishDrag(true); });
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
          checkbox.addEventListener('change', () => { item.hidden = !checkbox.checked; status.textContent = '変更はまだ保存されていません。保存で反映します。'; });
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
            const preferred = focusButtons?.[offset === -1 ? 0 : 1];
            const fallback = Array.from(focusButtons || []).find(button => !button.disabled);
            (preferred && !preferred.disabled ? preferred : fallback)?.focus();
            status.textContent = name + 'を' + (target + 1) + '番目に移動しました。保存で反映します。';
          });
          row.append(button);
        }
        list.append(row);
      });
    }
    close.addEventListener('click', () => dialog.close());
    reset.addEventListener('click', () => { edit(getDefaults()); status.textContent = '初期設定の並び順に戻しました。保存で反映します。'; });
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
    const settings = role === 'visitor' ? sidebar.querySelector('#displayModeSettings')?.closest('details') : null;
    const fixedSettings = settings?.parentElement === sidebar ? settings : null;
    const settingsItems = fixedSettings?.querySelector('.sidebar-section-items');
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
      settingsItems.append(trigger);
    } else {
      trigger.innerHTML = '<span class="lb-side-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="2" fill="currentColor" stroke="none"/></svg></span><span class="lb-side-title">サイドバーをカスタマイズ</span>';
      if (account) sidebar.insertBefore(trigger, account);
      else sidebar.append(trigger);
    }
    trigger.setAttribute('aria-haspopup', 'dialog');
    const anchor = settingsItems ? fixedSettings : trigger;
    let activeKey = null, saved = [], editingKey = null;
    function key() {
      const identity = getIdentity();
      return identity ? 'linkBaseSidebarV1:' + role + ':' + identity : null;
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
    const withLabels = items => items.map(item => ({...item, label: entries.find(entry => entry.id === item.id).label}));
    const editor = window.createLinkBaseOrderDialog({
      id: 'sidebarCustomizeTitle',
      title: 'サイドバーをカスタマイズ',
      hint: '左側の取っ手をドラッグするか、上下ボタンで並び替えられます。チェックを外すと非表示になります。設定はこのブラウザの利用者ごとに保存されます。',
      canHide: true,
      getDefaults: () => withLabels(defaults),
      onSave(draft) {
        if (key() !== editingKey) { sync(true); return; }
        if (!activeKey) throw Error('利用者情報を確認できません。ログイン後にもう一度お試しください。');
        const next = normalize(draft);
        try { localStorage.setItem(activeKey, JSON.stringify(next)); }
        catch { throw Error('保存できませんでした。ブラウザの保存設定を確認してください。'); }
        saved = next;
        apply();
      }
    });
    trigger.addEventListener('click', () => {
      sync();
      editingKey = activeKey;
      editor.open(withLabels(saved));
    });
    window.addEventListener('storage', event => {
      if (event.key === activeKey || event.key === null) sync(true);
    });
    window.addEventListener('pageshow', () => sync(true));
    // The existing visitor identity can be updated without a navigation.
    sync();
    window.setInterval(() => sync(), 1000);
  };
})();
