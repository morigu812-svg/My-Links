(() => {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new WeakMap();
  const expand = 'cubic-bezier(.2,.82,.24,1)';
  const collapse = 'cubic-bezier(.4,0,.7,.55)';

  // Set the origin before the first painted frame, including near screen edges.
  document.addEventListener('beforetoggle', event => {
    const panel = event.target;
    if (event.newState !== 'open' || !panel.matches?.('#staffPresencePanel,#visitorPresencePanel')) return;
    const trigger = document.querySelector('[popovertarget="'+panel.id+'"]');
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const left = Math.max(8,Math.min(rect.left,innerWidth-278));
    panel.style.left = left+'px';
    panel.style.top = rect.bottom+8+'px';
    panel.style.setProperty('--menu-anchor',rect.left+rect.width/2-left+'px');
  },true);

  // Preserve the native summary control and leave the contents mounted until
  // collapse finishes. Measuring the actual box also handles nested folders.
  document.addEventListener('click', event => {
    const summary = event.target.closest?.('summary');
    const box = summary?.parentElement;
    if (!box?.matches('details') || !box.animate || event.defaultPrevented ||
        reduced.matches || event.button !== 0 || !event.cancelable ||
        event.target.closest('button,a,input,select,textarea,[contenteditable=true]') ||
        box.closest('.lb-sidebar-editing,[inert]')) return;
    event.preventDefault();
    const previous = running.get(box);
    const opening = previous ? !previous.opening : !box.open;
    const start = box.getBoundingClientRect().height;
    previous?.animation.cancel();
    box.open = true;
    const full = box.getBoundingClientRect().height;
    const folded = box.matches('.lb-track-menu,.visitor-dm-actions') ? 0 : summary.offsetHeight;
    const end = opening ? full : folded;
    if (!full || Math.abs(start - end) < 1) {
      running.delete(box);
      box.open = opening;
      return;
    }
    const animation = box.animate([
      {height:start+'px', overflow:'hidden', boxSizing:'border-box', minHeight:'0'},
      {height:end+'px', overflow:'hidden', boxSizing:'border-box', minHeight:'0'}
    ], {duration:opening ? 245 : 175, easing:opening ? expand : collapse});
    running.set(box,{opening,animation});
    animation.onfinish = () => {
      if (running.get(box)?.animation !== animation) return;
      running.delete(box);
      if (!opening) box.open = false;
    };
  });

  // These floating actions are removed from the DOM when dismissed.
  // Retain the same element on a fast reopen and ignore stale finishes.
  window.animateMessageMenu = (menu, show, anchor) => {
    const previous = running.get(menu);
    const style = previous && getComputedStyle(menu);
    const start = style && {opacity:style.opacity, transform:style.transform};
    previous?.animation.cancel();
    running.delete(menu);
    menu.inert = !show;
    if (!menu.animate || reduced.matches) {
      if (!show) menu.remove();
      return;
    }
    const rect = menu.getBoundingClientRect();
    if (show) menu.style.transformOrigin =
      Math.max(0,Math.min(rect.width,anchor.left+anchor.width/2-rect.left))+'px '+
      (rect.top < anchor.top ? 'bottom' : 'top');
    const small = {opacity:0, transform:'scale(.9,.55)'};
    const full = {opacity:1, transform:'scale(1)'};
    const animation = menu.animate([start || (show ? small : full),show ? full : small],
      {duration:show ? 220 : 150, easing:show ? expand : collapse});
    running.set(menu,{animation});
    animation.onfinish = () => {
      if (running.get(menu)?.animation !== animation) return;
      running.delete(menu);
      if (!show) menu.remove();
    };
  };
})();
