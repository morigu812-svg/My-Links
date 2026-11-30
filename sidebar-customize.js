/* Per-browser identity sidebar layout. UI-only: no changes to authentication or requests. */
(() => {
  'use strict';
  window.setupLinkBaseSidebarPreferences = (role, getIdentity) => {
    const root = role === 'visitor' ? document.getElementById('linksPanel') : document.getElementById('finderWindow');
    const sidebar = root?.querySelector('.sidebar');
    if (!sidebar || sidebar.dataset.personalizationReady === 'true') return;
    sidebar.dataset.personalizationReady = 'true';
    const original = Array.from(sidebar.children);
    const entries = original.filter(node => node.matches('button.side-item,a.side-item,details')).map((node, index) => ({
      node, id: node.id || node.dataset.view || 'folder-' + index,
      label: (node.querySelector(':scope > summary') || node).textContent.trim().replace(/\s+/g, ' ')
    }));
    const account = sidebar.querySelector('.sidebar-account');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'side-item sidebar-customize-trigger';
    trigger.textContent = 'サイドバーをカスタマイズ';
    trigger.setAttribute('aria-haspopup', 'dialog');
    if (account) sidebar.insertBefore(trigger, account);
    else sidebar.append(trigger);
    const dialog = document.createElement('dialog');
    dialog.className = 'sidebar-customize-dialog';
    const heading = document.createElement('h2');
    heading.textContent = 'サイドバーをカスタマイズ';
    const description = document.createElement('p');
    description.textContent = '項目の表示・非表示と並び順を変更できます。設定はこのブラウザの利用者ごとに保存されます。';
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
    let activeKey = null, saved = [], draft = [], editingKey = null;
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
      for (const entry of entries) if (!seen.has(entry.id)) result.push({id: entry.id, hidden: false});
      return result;
    }
    const defaults = normalize([]);
    function apply() {
      for (const item of saved) {
        const entry = entries.find(entry => entry.id === item.id);
        if (!entry) continue;
        entry.node.classList.toggle('sidebar-personal-hidden', item.hidden);
        sidebar.insertBefore(entry.node, trigger);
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
      if (dialog.open && next !== editingKey) dialog.close();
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
            const focusButtons = list.children[target]?.querySelectorAll('button');
            focusButtons?.[offset === -1 ? 0 : 1]?.focus();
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
    close.addEventListener('click', () => dialog.close());
    reset.addEventListener('click', () => { draft = defaults.map(item => ({...item})); paint(); });
    save.addEventListener('click', () => {
      if (key() !== editingKey) { sync(true); return; }
      const next = normalize(draft);
      if (!activeKey) {
        status.textContent = '利用者情報を確認できません。ログイン後にもう一度お試しください。';
        return;
      }
      try {
        localStorage.setItem(activeKey, JSON.stringify(next));
      } catch (_) {
        status.textContent = '保存できませんでした。ブラウザの保存設定を確認してください。';
        return;
      }
      saved = next;
      apply();
      status.textContent = '保存しました。';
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
