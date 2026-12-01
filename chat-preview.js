(() => {
  const allowedSource = /^data:image\/(?:jpeg|png|gif|webp);base64,/i;

  const imageMimes = new Set(['image/jpeg','image/png','image/gif','image/webp']);
  // Assemble the existing authenticated chunk responses without a giant data URL.
  window.readChatImageAttachment = async function(result, readChunk, isCurrent = () => true, maxBytes = 40 * 1024 * 1024) {
    if (!result || !imageMimes.has(result.mime)) throw new Error('対応していない画像形式です。');
    if (!Number.isSafeInteger(result.size) || result.size < 1 || result.size > maxBytes) throw new Error('画像の容量が不正です。');
    const chunks = [];
    let offset = 0;
    do {
      if (!isCurrent()) throw new Error('画像の取得を中止しました。');
      const part = result.chunked ? await readChunk(offset) : {base64:result.base64,offset:0,nextOffset:result.size,size:result.size,ok:true};
      if (!isCurrent()) throw new Error('画像の取得を中止しました。');
      if (!part?.ok || part.offset !== offset || part.size !== result.size || typeof part.base64 !== 'string' ||
          !Number.isSafeInteger(part.nextOffset) || part.nextOffset <= offset || part.nextOffset > result.size) throw new Error('画像の分割データを確認できません。');
      const binary = atob(part.base64);
      if (binary.length !== part.nextOffset - offset) throw new Error('画像の分割サイズが一致しません。');
      const bytes = new Uint8Array(binary.length);
      for (let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
      chunks.push(bytes);
      offset=part.nextOffset;
    } while (offset < result.size);
    return new Blob(chunks,{type:result.mime});
  };

  window.createChatImagePreviews = function () {
    const open = new Map();

    function discard(id) {
      const entry = open.get(id);
      open.delete(id);
      if (entry?.ownedUrl) URL.revokeObjectURL(entry.url);
    }

    function create(id, label, load) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn chat-image-preview-button';
      const image = document.createElement('img');
      image.className = 'chat-image-preview';
      image.alt = label;
      image.hidden = true;

      function reset(text = 'プレビュー') {
        image.hidden = true;
        image.removeAttribute('src');
        button.disabled = false;
        button.textContent = text;
        button.setAttribute('aria-expanded', 'false');
      }

      function show(url) {
        image.src = url;
        image.hidden = false;
        button.disabled = false;
        button.textContent = '画像を閉じる';
        button.setAttribute('aria-expanded', 'true');
      }

      function restore(entry) {
        if (entry.url) {
          show(entry.url);
          return;
        }
        button.disabled = true;
        button.textContent = '取得中…';
        entry.promise.then(url => {
          if (button.isConnected && open.get(id) === entry) show(url);
        }).catch(() => {
          if (!button.isConnected || open.get(id) !== entry) return;
          discard(id);
          reset('画像を再取得');
        });
      }

      image.addEventListener('error', () => {
        if (!image.isConnected || image.hidden) return;
        if (open.get(id)?.url === image.getAttribute('src')) discard(id);
        reset('画像を再取得');
      });
      button.addEventListener('click', () => {
        if (open.has(id)) {
          discard(id);
          reset();
          return;
        }
        const entry = {};
        entry.promise = Promise.resolve().then(() => load(() => open.get(id) === entry)).then(source => {
          if (open.get(id) !== entry) return null;
          let url;
          if (source instanceof Blob && imageMimes.has(source.type)) {
            url = URL.createObjectURL(source);
            entry.ownedUrl = true;
          } else if (typeof source === 'string' && allowedSource.test(source)) {
            url = source;
          } else throw new Error('画像を取得できませんでした。');
          entry.url = url;
          return url;
        });
        open.set(id, entry);
        restore(entry);
      });

      reset();
      const entry = open.get(id);
      if (entry) restore(entry);
      return {button, image};
    }

    return {
      create,
      keep(ids) {
        const keep = new Set(ids);
        for (const id of open.keys()) if (!keep.has(id)) discard(id);
      },
      clear() { for (const id of open.keys()) discard(id); }
    };
  };
})();
