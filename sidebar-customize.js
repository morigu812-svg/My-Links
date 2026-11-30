/* Personal navigation preferences, scoped to the existing browser identity. */
(() => {
  'use strict';
  window.setupLinkBaseSidebarPreferences = (role, getIdentity) => {
    const sidebar = document.querySelector('.finder-window .sidebar');
    if (!sidebar) return;
    const entries = Array.from(sidebar.children).filter(node =>
      node.matches('button.side-item,a.side-item,details')
    ).map(node => ({
      node,
      id: node.id || node.dataset.view || node.querySelector('button[id]')?.id || node.textContent.trim(),
      label: (node.querySelector('summary') || node).textContent.trim().replace(/\s+/g, ' ')
    }));
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'side-item sidebar-customize-trigger';
    trigger.textContent = 'サイドバーをカスタマイズ';
    trigger.setAttribute('aria-haspopup', 'dialog');
    sidebar.append(trigger);
    const dialog = document.createElement('dialog');
    dialog.className = 'sidebar-customize-dialog';
    dialog.setAttribute('aria-labelledby', 'sidebarCustomizeTitle');
    dialog.innerHTML = '<h2 id="sidebarCustomizeTitle">サイドバーをカスタマイズ</h2><p>表示する項目と並び順を選んでください。このブラウザに利用者別・画面別で保存します。</p><div class="sidebar-customize-list"></div><p role="status"></p><div class="sidebar-customize-actions"><button type="button" data-action="reset">初期設定に戻す</button><button type="button" data-action="save">保存</button><button type="button" data-action="close">閉じる</button></div>';
    document.body.append(dialog);
    const list = dialog.querySelector('.sidebar-customize-list');
    const status = dialog.querySelector('[role="status"]');
    let activeKey = '', saved = [], draft = [], editingKey = '';
    function key() {
      const identity = getIdentity();
      return identity ? 'linkBaseSidebarV1:' + role + ':' + identity : '';
    }
    function normalize(value) {
      const result = [], seen = new Set();
      if (Array.isArray(value)) for (const item of value) {
        if (!item || seen.has(item.id) || !entries.some(entry => entry.id === item.id)) continue;
        seen.add(item.id);
        result.push({id: item.id, hidden: item.hidden === true});
      }
      for (const entry of entries) if (!seen.has(entry.id)) result.push({id: entry.id, hidden: false});
      return result;
    }
    function apply() {
      for (const item of saved) {
        const entry = entries.find(entry => entry.id === item.id);
        entry.node.classList.toggle('sidebar-personal-hidden', item.hidden);
        sidebar.insertBefore(entry.node, trigger);
      }
      const account = sidebar.querySelector('.sidebar-account');
      if (account) sidebar.append(account);
    }
    function sync() {
      const next = key();
      if (next === activeKey) return;
      activeKey = next;
      let value;
      try { value = JSON.parse(localStorage.getItem(activeKey)); } catch (_) {}
      saved = normalize(value);
      apply();
      if (dialog.open) dialog.close();
    }
    function paint() {
      list.replaceChildren();
      draft.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'sidebar-customize-row';
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = !item.hidden;
        checkbox.addEventListener('change', () => { item.hidden = !checkbox.checked; });
        const name = entries.find(entry => entry.id === item.id).label;
        label.append(checkbox, document.createTextNode(name));
        row.append(label);
        for (const [text, offset] of [['上へ', -1], ['下へ', 1]]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = text;
          button.setAttribute('aria-label', name + 'を' + text);
          button.disabled = index + offset < 0 || index + offset >= draft.length;
          button.addEventListener('click', () => {
            const target = index + offset;
            [draft[index], draft[target]] = [draft[target], draft[index]];
            paint();
            list.children[target].querySelectorAll('button')[offset === -1 ? 0 : 1].focus();
          });
          row.append(button);
        }
        list.append(row);
      });
    }
    trigger.addEventListener('click', () => {
      sync();
      editingKey = activeKey;
      draft = saved.map(item => ({...item}));
      status.textContent = '';
      paint();
      dialog.showModal();
    });
    dialog.querySelector('[data-action="close"]').onclick = () => dialog.close();
    dialog.querySelector('[data-action="reset"]').onclick = () => { draft = normalize([]); paint(); };
    dialog.querySelector('[data-action="save"]').onclick = () => {
      if (key() !== editingKey) { sync(); return; }
      saved = normalize(draft);
      apply();
      try {
        if (!activeKey) throw Error('Missing identity');
        localStorage.setItem(activeKey, JSON.stringify(saved));
        status.textContent = '保存しました。';
      } catch (_) { status.textContent = '表示を変更しました。保存できないため、このページを閉じるまでの適用です。'; }
    };
    window.addEventListener('storage', event => {
      if (event.key === activeKey || event.key === null) { activeKey = ''; sync(); }
    });
    window.addEventListener('pageshow', () => { activeKey = ''; sync(); });
    sync();
    // Login can replace the browser identity without navigating away.
    window.setInterval(sync, 1000);
  };
})();
