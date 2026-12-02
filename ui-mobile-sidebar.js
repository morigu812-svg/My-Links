
(() => {
  const sidebar = document.querySelector('.sidebar');
  const panel = sidebar?.closest('.finder-window');
  if (!sidebar || !panel) return;
  sidebar.id ||= 'mobileSidebar';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'mobile-menu-toggle';
  toggle.textContent = '☰';
  toggle.setAttribute('aria-label', 'メニューを開く');
  toggle.setAttribute('aria-controls', sidebar.id);
  toggle.setAttribute('aria-expanded', 'false');
  const backdrop = document.createElement('div');
  backdrop.className = 'mobile-menu-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mobile-menu-close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'メニューを閉じる');
  sidebar.prepend(close);
  document.body.append(toggle, backdrop);
  const mobile = matchMedia('(max-width:760px)');
  let open = false;
  let background = [];
  const originalRole = sidebar.getAttribute('role');
  function isolate(value) {
    if (!value) {
      for (const [node, inert] of background) node.inert = inert;
      background = [];
      if (originalRole) sidebar.setAttribute('role', originalRole);
      else sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      return;
    }
    for (let branch = sidebar; branch.parentElement && branch !== document.body; branch = branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (sibling === branch || sibling.matches('script,style,link')) continue;
        background.push([sibling, sibling.inert]); sibling.inert = true;
      }
    }
    sidebar.setAttribute('role', 'dialog');
    sidebar.setAttribute('aria-modal', 'true');
  }
  function setOpen(value, restoreFocus = false) {
    const changed = open !== value;
    open = value;
    if (changed) isolate(value);
    if (document.body.classList.contains('mobile-menu-open') !== value) document.body.classList.toggle('mobile-menu-open', value);
    toggle.setAttribute('aria-expanded', String(value));
    if (mobile.matches) sidebar.inert = !value;
    if (value) requestAnimationFrame(() => { if (open && mobile.matches) close.focus(); });
    else if (restoreFocus) toggle.focus();
  }
  function sync() {
    const available = mobile.matches && !panel.classList.contains('hidden') &&
      !document.body.classList.contains('auth-locked');
    toggle.hidden = !available;
    toggle.style.display = available ? '' : 'none';
    if (document.body.classList.contains('mobile-menu-available') !== available) document.body.classList.toggle('mobile-menu-available', available);
    if (!available) setOpen(false);
    sidebar.inert = mobile.matches && !open;
  }
  window.addEventListener('linkbase-close-mobile-menu', () => setOpen(false));
  toggle.addEventListener('click', () => setOpen(!open, true));
  close.addEventListener('click', () => setOpen(false, true));
  backdrop.addEventListener('click', () => setOpen(false, true));
  sidebar.addEventListener('click', event => {
    if (!mobile.matches) return;
    // Folder summaries expand in place. Navigation buttons close the drawer.
    const trigger = event.target.closest('button.side-item,a.side-item');
    if (trigger) {
      const modal = document.querySelector('dialog:modal');
      setOpen(false);
      if (modal) modal.addEventListener('close', () => {
        if (!document.querySelector('dialog:modal')) (mobile.matches ? toggle : trigger).focus();
      }, {once:true});
      else if (!document.querySelector('.is-open[aria-hidden=false]')) {
        // The selected item is now inert in the closed drawer. Continue at its content.
        const content = panel.querySelector('.finder-content');
        if (content) { content.tabIndex = -1; content.focus({preventScroll:true}); }
      }
    }
  });
  document.addEventListener('keydown', event => {
    if (!open) return;
    if (event.key === 'Escape' && !document.querySelector('dialog:modal')) { event.preventDefault(); setOpen(false, true); }
    if (event.key === 'Tab') {
      const items = Array.from(sidebar.querySelectorAll('button,a[href],summary,input,select,textarea,[tabindex="0"]'))
        .filter(item => !item.disabled && item.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (!sidebar.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  mobile.addEventListener('change', sync);
  const observer = new MutationObserver(sync);
  observer.observe(panel, {attributes:true, attributeFilter:['class']});
  observer.observe(document.body, {attributes:true, attributeFilter:['class']});
  sync();
})();
