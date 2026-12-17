
(() => {
  const sidebar = document.querySelector('.sidebar');
  const panel = sidebar?.closest('.finder-window');
  if (!sidebar || !panel) return;
  sidebar.id ||= 'mobileSidebar';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'mobile-menu-toggle lb-sidebar-edge lb-sidebar-edge-left';
  toggle.innerHTML = "<svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m15 6-6 6 6 6\"/></svg>";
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
  const desktopToggle = document.getElementById('lbLeftSidebarToggle');
  const layout = panel.querySelector('.finder-layout');
  let open = false, desktopOpen = true;
  function available() {
    return !panel.hidden && !panel.inert && !panel.classList.contains('hidden') &&
      !document.body.classList.contains('auth-locked');
  }
  function syncDesktop() {
    const active = !mobile.matches && available() && !!desktopToggle && !!layout;
    if (desktopToggle) {
      desktopToggle.hidden = !active;
      desktopToggle.setAttribute('aria-controls', sidebar.id);
      desktopToggle.setAttribute('aria-expanded', String(desktopOpen));
      const label = desktopOpen ? '左サイドバーを閉じる' : '左サイドバーを開く';
      desktopToggle.setAttribute('aria-label', label);
      desktopToggle.title = label;
    }
    if (layout) layout.classList.toggle('lb-left-sidebar-hidden', !mobile.matches && !!desktopToggle && !desktopOpen);
    if (!mobile.matches) sidebar.inert = !available() || (!!desktopToggle && !desktopOpen);
  }
  desktopToggle?.addEventListener('click', () => {
    if (mobile.matches || !available()) return;
    desktopOpen = !desktopOpen;
    syncDesktop();
    if (!desktopOpen && sidebar.contains(document.activeElement)) desktopToggle.focus({preventScroll:true});
  });
  function setOpen(value, restoreFocus = false) {
    if (value && (!mobile.matches || !available())) return;
    open = value;
    if (document.body.classList.contains('mobile-menu-open') !== value) document.body.classList.toggle('mobile-menu-open', value);
    toggle.setAttribute('aria-expanded', String(value));
    toggle.setAttribute('aria-label', value ? '左サイドバーを閉じる' : '左サイドバーを開く');
    if (mobile.matches) sidebar.inert = !value;
    if (value) close.focus({preventScroll:true});
    else if (restoreFocus) toggle.focus();
  }
  function sync() {
    const mobileAvailable = mobile.matches && available();
    toggle.hidden = !mobileAvailable;
    toggle.style.display = mobileAvailable ? '' : 'none';
    if (document.body.classList.contains('mobile-menu-available') !== mobileAvailable) document.body.classList.toggle('mobile-menu-available', mobileAvailable);
    if (!mobileAvailable) setOpen(false);
    if (mobile.matches) sidebar.inert = !open;
    syncDesktop();
  }
  toggle.addEventListener('click', () => setOpen(!open, true));
  close.addEventListener('click', () => setOpen(false, true));
  backdrop.addEventListener('click', () => setOpen(false, true));
  sidebar.addEventListener('click', event => {
    if (!mobile.matches) return;
    // Folder summaries expand in place. Navigation buttons close the drawer.
    if (event.target.closest('button.side-item,a.side-item')&&!event.target.closest('.sidebar-customize-trigger')) setOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (!open) return;
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false, true); }
    if (event.key === 'Tab') {
      const items = Array.from(sidebar.querySelectorAll('button,a[href],summary,input,select,textarea,[tabindex="0"]'))
        .filter(item => !item.disabled && item.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  mobile.addEventListener('change', sync);
  const observer = new MutationObserver(sync);
  observer.observe(panel, {attributes:true, attributeFilter:['class','hidden','inert']});
  observer.observe(document.body, {attributes:true, attributeFilter:['class']});
  sync();
})();
