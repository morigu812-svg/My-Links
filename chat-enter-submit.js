/* Chat composers share the same desktop keyboard behavior. */
(() => {
  'use strict';
  let composing = false;
  let compositionEndedAt = -Infinity;
  document.addEventListener('compositionstart', event => {
    if (event.target instanceof HTMLTextAreaElement) composing = true;
  });
  document.addEventListener('compositionend', event => {
    if (event.target instanceof HTMLTextAreaElement) {
      composing = false;
      compositionEndedAt = performance.now();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.key !== 'Enter' || event.shiftKey ||
        event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        event.keyCode === 229 || composing || performance.now() - compositionEndedAt < 50) return;
    const input = event.target;
    if (!(input instanceof HTMLTextAreaElement)) return;
    const form = input.closest('#chatForm, #staffChatForm, .visitor-dm form[data-form]');
    if (!form || form.hidden) return;
    const submit = form.querySelector('button[type="submit"]');
    event.preventDefault();
    if (!event.repeat && submit && !submit.disabled) form.requestSubmit(submit);
  });
})();
