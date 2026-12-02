/* One anchored action surface for touch, existing ellipsis controls and keyboards. */
(() => {
  let active = null;
  const motion = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const paths = {
    返信: "m10 7-5 5 5 5M5 12h9a5 5 0 0 1 5 5",
    コピー: "M9 8h11v12H9zM15 8V4H4v12h5",
    保存: "M6 3h12v18l-6-4-6 4z",
    アナウンス: "m4 10 13-5v14L4 14zM7 15v6",
    転送: "m14 5 6 7-6 7M20 12H4",
    非表示: "M3 3l18 18M10 5c5-1 9 4 11 7l-3 4M6 6l-5 6c3 5 8 8 13 6",
    取り消: "m8 4-5 5 5 5M3 9h10a7 7 0 0 1 0 14",
    削除: "M3 6h18M8 6V3h8v3M6 6l1 15h10l1-15",
    編集: "m4 16 12-12 4 4L8 20H4z",
    リアクション:
      "M9 9h.01M15 9h.01M8 14q4 5 8 0M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
  };
  function icon(label) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("lb-context-icon");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute(
      "d",
      Object.entries(paths).find(([key]) => label.includes(key))?.[1] ||
        "M5 5h14v14H5zM8 9h8M8 13h6",
    );
    svg.append(path);
    return svg;
  }
  window.bindLinkBaseTalkMenu = (card, menu, openOriginal, options = {}) => {
    if (card.dataset.contextBound) return;
    card.dataset.contextBound = "1";
    const anchor =
      options.anchor ||
      card
        .querySelector(".staff-message-bubble,.visitor-dm-body,.talk-body")
        ?.closest(".staff-message-bubble,.visitor-dm-body,.talk-message") ||
      card;
    const trigger = options.trigger || menu.querySelector(":scope>summary");
    let holdTimer, pressTimer, start;
    const cancel = () => {
      clearTimeout(holdTimer);
      clearTimeout(pressTimer);
      start = null;
      anchor.classList.remove("lb-message-pressing");
      window.removeEventListener("blur", cancel);
    };
    const eligible = (target) =>
      !target.closest(
        "a,button,input,textarea,select,summary,details,audio,video",
      );
    function open(inputMethod = "pointer") {
      cancel();
      if (
        !card.isConnected ||
        document.hidden ||
        !anchor.getClientRects().length
      )
        return;
      if (active) {
        if (active.card === card) {
          active.close();
          return;
        }
        active.close(true);
      }
      // Original custom menus and details keep their actual controls and handlers.
      const source = menu.matches("details")
        ? menu.querySelector(":scope>.talk-actions")
        : menu;
      const controls = [...(source?.querySelectorAll("button") || [])];
      if (!controls.length) {
        openOriginal?.();
        return;
      }
      let origin = anchor.getBoundingClientRect();
      const dialog = document.createElement("dialog");
      dialog.id = "lbMessageContext";
      dialog.className =
        "lb-message-context talk-context-dialog chat-tools-dialog";
      dialog.setAttribute("aria-labelledby", "lbContextTitle");
      dialog.dataset.keyboard = String(inputMethod === "keyboard");
      dialog.addEventListener("keydown", (e) => {
        if (e.key === "Tab") dialog.dataset.keyboard = "true";
      });
      const heading = document.createElement("h2");
      heading.id = "lbContextTitle";
      heading.className = "lb-context-sr";
      heading.textContent = "メッセージの操作";
      const preview = anchor.cloneNode(true);
      preview.classList.add("lb-context-preview");
      preview.setAttribute("aria-hidden", "true");
      preview.inert = true;
      for (const n of [preview, ...preview.querySelectorAll("*")]) {
        n.removeAttribute("id");
        n.removeAttribute("name");
        n.removeAttribute("for");
        n.removeAttribute("tabindex");
      }
      for (const n of preview.querySelectorAll(
        "button,input,textarea,select,details,.talk-reactions,.chat-tools-status,iframe,audio,video",
      ))
        n.remove();
      const panel = document.createElement("div");
      panel.className = "lb-context-panel";
      const actions = document.createElement("div");
      actions.className = "lb-context-actions";
      const restore = [];
      for (const control of controls) {
        const marker = document.createComment("context-action");
        control.before(marker);
        const fullLabel = control.textContent.trim(),
          oldNodes = [...control.childNodes],
          oldAria = control.getAttribute("aria-label");
        const glyph = icon(fullLabel),
          label = document.createElement("span");
        label.className = "lb-context-label";
        label.textContent =
          {
            このブラウザで非表示: "非表示",
            自分用に保存: "保存",
            このブラウザに保存: "保存",
            アナウンスに固定: "アナウンス",
            アナウンスを解除: "固定解除",
            本文を転送: "転送",
            本文をコピー: "コピー",
            全員への送信を取り消す: "送信取消",
            ノートを編集: "編集",
          }[fullLabel] || fullLabel;
        control.replaceChildren(glyph, label);
        control.setAttribute("aria-label", oldAria || fullLabel);
        control.classList.add("lb-context-action");
        actions.append(control);
        restore.push({ control, marker, glyph, oldNodes, oldAria });
      }
      const quick = document.createElement("div");
      quick.className = "lb-context-reactions";
      quick.setAttribute("aria-label", "リアクションを選択");
      const error = document.createElement("p");
      error.className = "lb-context-error";
      error.setAttribute("role", "status");
      if (options.onReact)
        for (const emoji of ["👍", "❤️", "😂", "😮", "😢", "🙏"]) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "lb-context-emoji";
          b.textContent = emoji;
          b.setAttribute("aria-label", emoji + "でリアクション");
          b.onclick = async () => {
            if (b.disabled) return;
            b.disabled = true;
            try {
              await options.onReact(emoji);
              close();
            } catch (e) {
              error.textContent = e.message;
              b.disabled = false;
            }
          };
          quick.append(b);
        }
      const dismiss = document.createElement("button");
      dismiss.className = "lb-context-dismiss";
      dismiss.type = "button";
      dismiss.textContent = "閉じる";
      dismiss.onclick = () => close();
      panel.append(actions, quick, error, dismiss);
      dialog.append(heading, preview, panel);
      document.body.append(dialog);
      const bodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      let cleaned = false,
        closeTimer,
        closing = false,
        animations = [];
      const viewport = () => {
        const v = window.visualViewport;
        return {
          x: v?.offsetLeft || 0,
          y: v?.offsetTop || 0,
          w: v?.width || innerWidth,
          h: v?.height || innerHeight,
        };
      };
      function layout() {
        const v = viewport(),
          pad = 12,
          gap = 10,
          w = Math.min(320, v.w - pad * 2),
          ph = Math.min(origin.height, v.h * 0.3, 220),
          pw = Math.min(origin.width, v.w - pad * 2);
        preview.style.width = pw + "px";
        preview.style.height = ph + "px";
        panel.style.width = w + "px";
        panel.style.maxHeight = Math.max(100, v.h - ph - pad * 2 - gap) + "px";
        const mh = panel.getBoundingClientRect().height,
          total = ph + gap + mh;
        const top = clamp(origin.top, v.y + pad, v.y + v.h - pad - total);
        const own =
          card.matches(".own,.is-own") || card.closest(".own,.is-own");
        const px = clamp(
          own ? origin.right - pw : origin.left,
          v.x + pad,
          v.x + v.w - pad - pw,
        );
        const mx = clamp(
          own ? px + pw - w : px,
          v.x + pad,
          v.x + v.w - pad - w,
        );
        preview.style.left = px + "px";
        preview.style.top = top + "px";
        panel.style.left = mx + "px";
        panel.style.top = top + ph + gap + "px";
        panel.style.transformOrigin =
          clamp(origin.left + origin.width / 2 - mx, 24, w - 24) + "px 0";
        return { px, top };
      }
      function cleanup() {
        if (cleaned) return;
        cleaned = true;
        clearTimeout(closeTimer);
        for (const a of animations) a.cancel();
        for (const { control, marker, glyph, oldNodes, oldAria } of restore) {
          control.replaceChildren(...oldNodes);
          if (oldAria === null) control.removeAttribute("aria-label");
          else control.setAttribute("aria-label", oldAria);
          control.classList.remove("lb-context-action");
          marker.replaceWith(control);
        }
        anchor.classList.remove("lb-message-selected");
        menu.open = false;
        trigger?.setAttribute("aria-expanded", "false");
        dialog.remove();
        document.body.style.overflow = bodyOverflow;
        window.removeEventListener("resize", resized);
        window.visualViewport?.removeEventListener("resize", resized);
        window.visualViewport?.removeEventListener("scroll", resized);
        if (active?.dialog === dialog) active = null;
        if (
          card.isConnected &&
          !document.querySelector("dialog[open]") &&
          (document.activeElement === document.body ||
            dialog.contains(document.activeElement) ||
            document.activeElement === card ||
            document.activeElement === trigger)
        )
          (trigger?.getClientRects().length ? trigger : card).focus({
            preventScroll: true,
          });
      }
      function close(immediate = false) {
        if (closing) {
          if (immediate) cleanup();
          return;
        }
        closing = true;
        if (immediate || !motion()) {
          cleanup();
          return;
        }
        dialog.classList.add("is-closing");
        if (dialog.open) dialog.close();
        const v = anchor.getBoundingClientRect(),
          p = preview.getBoundingClientRect();
        animations.push(
          preview.animate(
            [
              { transform: "none", opacity: 1 },
              {
                transform: `translate(${v.left - p.left}px,${v.top - p.top}px) scale(.985)`,
                opacity: 0,
              },
            ],
            {
              duration: 130,
              easing: "cubic-bezier(.3,0,.8,.3)",
              fill: "forwards",
            },
          ),
        );
        closeTimer = setTimeout(cleanup, 135);
      }
      function resized() {
        if (closing) return;
        if (!anchor.isConnected) {
          close(true);
          return;
        }
        origin = anchor.getBoundingClientRect();
        layout();
      }
      active = { card, dialog, close };
      dialog.showModal();
      const dest = layout();
      anchor.classList.add("lb-message-selected");
      trigger?.setAttribute("aria-expanded", "true");
      if (motion()) {
        animations.push(
          preview.animate(
            [
              {
                transform: `translate(${origin.left - dest.px}px,${origin.top - dest.top}px) scale(.985)`,
                opacity: 0.75,
              },
              { transform: "none", opacity: 1 },
            ],
            { duration: 190, easing: "cubic-bezier(.16,1,.3,1)", fill: "both" },
          ),
        );
        animations.push(
          panel.animate(
            [
              { transform: "translateY(-5px) scale(.94)", opacity: 0 },
              { transform: "none", opacity: 1 },
            ],
            {
              duration: 180,
              delay: 35,
              easing: "cubic-bezier(.16,1,.3,1)",
              fill: "both",
            },
          ),
        );
      }
      dialog.addEventListener("cancel", (e) => {
        e.preventDefault();
        close();
      });
      dialog.addEventListener("close", () => {
        if (!closing) close(true);
      });
      dialog.addEventListener(
        "click",
        (event) => {
          if (event.target.closest(".lb-context-actions button")) close();
        },
        true,
      );
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) close();
        else if (event.target.closest(".lb-context-actions button")) close();
      });
      window.addEventListener("resize", resized);
      window.visualViewport?.addEventListener("resize", resized);
      window.visualViewport?.addEventListener("scroll", resized);
      requestAnimationFrame(() => {
        if (!closing)
          actions.querySelector("button")?.focus({ preventScroll: true });
      });
    }
    trigger?.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        open(event.detail === 0 ? "keyboard" : "pointer");
      },
      true,
    );
    if (!card.hasAttribute("tabindex")) card.tabIndex = 0;
    card.setAttribute("aria-haspopup", "dialog");
    card.addEventListener("keydown", (event) => {
      if (
        event.key === "ContextMenu" ||
        (event.shiftKey && event.key === "F10") ||
        (event.key === "Enter" && event.target === card)
      ) {
        event.preventDefault();
        open("keyboard");
      }
    });
    card.addEventListener("contextmenu", (event) => {
      if (!event.shiftKey && eligible(event.target)) {
        event.preventDefault();
        open();
      }
    });
    card.addEventListener("pointerdown", (event) => {
      cancel();
      if (
        event.pointerType !== "touch" ||
        !event.isPrimary ||
        !eligible(event.target)
      )
        return;
      start = { x: event.clientX, y: event.clientY };
      window.addEventListener("blur", cancel, { once: true });
      pressTimer = setTimeout(
        () => anchor.classList.add("lb-message-pressing"),
        110,
      );
      holdTimer = setTimeout(open, 460);
    });
    card.addEventListener("pointermove", (event) => {
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9
      )
        cancel();
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      card.addEventListener(type, cancel);
  };
})();
/* Participant-only talks. No automatic send, microphone access or geolocation. */
window.setupLinkBaseTalk = function ({
  admin = false,
  mountPanel,
  getToken,
  issueSession,
}) {
  const client = window.createLinkBaseTalkClient({ getToken, issueSession }),
    rpc = client.rpc;
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const btn = (text, fn) => {
    const b = el("button", text, "btn");
    b.type = "button";
    b.onclick = async (event) => {
      if (b.disabled) return;
      try {
        await fn(event);
      } catch (e) {
        fail(e);
      }
    };
    return b;
  };
  const labeled = (parent, title, input) => {
    const l = el("label", title);
    l.append(input);
    parent.append(l);
    return input;
  };
  const input = (type = "text", max = 120) => {
    const i = el("input");
    i.type = type;
    i.maxLength = max;
    return i;
  };
  const local = {
    get(key, fallback) {
      try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
  };
  const panel = el("section", undefined, "lb-talk"),
    sideId = admin ? "sideGroupTalk" : "visitorGroupTalkTab";
  panel.id = admin ? "adminGroupTalkPanel" : "visitorGroupTalkPanel";
  (mountPanel || window.mountLinkBaseVisitorPanel)(
    panel,
    "グループ・友だちトーク",
    sideId,
  );
  const top = el("header", undefined, "talk-top"),
    heading = el("h2", "トーク");
  top.append(heading);
  const topActions = actionMenu(top, "トークの操作");
  topActions.append(btn("リンク一覧に戻る", close));
  topActions.append(
    btn("作成", () => create(false)),
    btn("招待で参加", () => create(true)),
  );
  const roomOptions = el("div", undefined, "talk-room-options");
  roomOptions.hidden = true;
  topActions.append(roomOptions);
  const status = el("p", "", "talk-status");
  status.setAttribute("role", "status");
  const layout = el("div", undefined, "talk-layout"),
    list = el("nav", undefined, "talk-rooms");
  list.setAttribute("aria-label", "参加中のトーク");
  const roomView = el("section", undefined, "talk-room");
  roomView.setAttribute("aria-label", "トーク内容");
  layout.append(list, roomView);
  panel.append(top, status, layout);
  let dialogCounter = 0,
    readVersion = 0,
    expanded = false;
  const unreadCounts = new Map();
  let notify = "Notification" in window && local.get("lb-talk-notify", false);
  let actor = "",
    rooms = [],
    active = "",
    data = null,
    revision = 0,
    loading = false,
    query = "",
    date = "",
    filter = "all",
    before = null,
    reply = null,
    lastRendered = "",
    hiddenIds = new Set(),
    sending = false,
    sessionToken = getToken(),
    modal = null,
    recording = null,
    recordingStream = null,
    refreshTimer = null,
    typingTimer = 0;
  let composer = null,
    fileInput = null,
    replyBar = null,
    fileLabel = null,
    scrollArea = null,
    messagesArea = null,
    older = null,
    retrySend = null,
    attachmentFiles = [],
    preparing = false,
    stickerMode = false;
  const draftKey = () => `lb-talk-draft:${actor}:${active}`,
    hideKey = () => `lb-talk-hidden:${actor}:${active}`;
  const current = (r, t, rev) =>
    active === r && getToken() === t && revision === rev && panel.open;
  function fail(e) {
    status.textContent =
      e?.name === "AbortError"
        ? "通信が中断されました。もう一度お試しください。"
        : e?.message || String(e);
  }
  function stopRecording() {
    if (recording && recording.state !== "inactive") recording.stop();
    recordingStream?.getTracks().forEach((t) => t.stop());
    recordingStream = null;
    recording = null;
  }
  function overviewHeader() {
    top.hidden = false;
    top.append(topActions.parentElement);
    roomOptions.hidden = true;
  }
  function close() {
    revision++;
    clearTimeout(refreshTimer);
    stopRecording();
    client.release();
    modal?.close();
    panel.close();
    const navigation = document.getElementById(sideId);
    const focusTarget =
      navigation?.getClientRects().length && !navigation.closest("[inert]")
        ? navigation
        : document.querySelector(".mobile-menu-toggle");
    focusTarget?.focus({ preventScroll: true });
  }
  function clearSession() {
    document.dispatchEvent(new Event("lb-talk-session-reset"));
    revision++;
    clearTimeout(refreshTimer);
    stopRecording();
    modal?.close();
    client.reset();
    active = "";
    overviewHeader();
    actor = "";
    data = null;
    rooms = [];
    unreadCounts.clear();
    attachmentFiles = [];
    retrySend = null;
    top.hidden = false;
    top.append(topActions.parentElement);
    roomOptions.hidden = true;
    roomOptions.replaceChildren();
    roomView.replaceChildren();
    list.replaceChildren();
    status.textContent = "";
  }
  function schedule() {
    clearTimeout(refreshTimer);
    if (panel.open && getToken() && !document.hidden)
      refreshTimer = setTimeout(async () => {
        if (!panel.open || document.hidden || !getToken()) return;
        try {
          await refreshRooms();
          if (active) await read(false);
        } catch (e) {
          fail(e);
        } finally {
          schedule();
        }
      }, 8000);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(refreshTimer);
      stopRecording();
    } else if (panel.open) {
      schedule();
    }
  });
  window.addEventListener("pagehide", () => {
    stopRecording();
    client.reset();
    clearTimeout(refreshTimer);
  });
  // Existing login modules retain session authority. This check performs no network request.
  const watch = setInterval(() => {
    if (getToken() !== sessionToken) {
      sessionToken = getToken();
      clearSession();
      if (panel.open) panel.close();
    }
  }, 1000);
  window.addEventListener("pagehide", () => clearInterval(watch), {
    once: true,
  });
  function dialog(title, build) {
    modal?.close();
    const trigger = document.activeElement,
      d = el("dialog", undefined, "talk-dialog"),
      h = el("h2", title),
      s = el("p");
    h.id = "talkDialogTitle" + ++dialogCounter;
    d.setAttribute("aria-labelledby", h.id);
    s.setAttribute("role", "status");
    const form = el("form");
    d.append(
      h,
      s,
      form,
      btn("閉じる", () => d.close()),
    );
    d.addEventListener("close", () => {
      if (modal === d) modal = null;
      d.remove();
      if (!modal && trigger?.isConnected)
        trigger.focus({ preventScroll: true });
    });
    try {
      build(form, s, d);
      document.body.append(d);
      modal = d;
      d.showModal();
      return d;
    } catch (e) {
      d.remove();
      throw e;
    }
  }
  function submit(form, statusNode, label, action) {
    const b = el("button", label, "btn primary");
    b.type = "submit";
    form.append(b);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (b.disabled) return;
      b.disabled = true;
      statusNode.textContent = "処理中…";
      try {
        await action();
      } catch (error) {
        statusNode.textContent = error.message || String(error);
      } finally {
        b.disabled = false;
      }
    };
  }
  async function open() {
    if (!getToken()) {
      fail(Error("ログインしてください。"));
      return;
    }
    panel.showModal();
    status.textContent = "読み込み中…";
    try {
      await refreshRooms();
      if (!active) overviewHeader();
      if (!active)
        roomView.replaceChildren(
          el("h3", "トークを選択"),
          el(
            "p",
            "作成または招待コードで参加できます。既存の全体チャット・個別チャットも引き続き使えます。",
          ),
        );
      else await select(active);
      status.textContent = "";
    } catch (e) {
      fail(e);
      list.replaceChildren(btn("再読み込み", open));
    } finally {
      schedule();
    }
  }
  document.getElementById(sideId)?.addEventListener("click", open);
  if ("Notification" in window)
    topActions.append(
      btn("この画面の通知設定", async () => {
        if (notify) {
          notify = false;
          local.set("lb-talk-notify", false);
          status.textContent = "通知を停止しました。";
          return;
        }
        const permission = await Notification.requestPermission();
        notify = permission === "granted";
        local.set("lb-talk-notify", notify);
        status.textContent = notify
          ? "このトーク画面を表示している間、新着を通知します。ページを閉じると通知は停止します。"
          : "ブラウザの通知が許可されていません。";
      }),
    );
  async function refreshRooms() {
    const token = getToken(),
      result = await rpc("rooms");
    if (token !== getToken() || !panel.open) return;
    actor = result.actor;
    rooms = result.rooms;
    for (const room of rooms) {
      const previous = unreadCounts.get(room.id);
      if (
        notify &&
        Notification.permission === "granted" &&
        !room.muted &&
        previous !== undefined &&
        room.unread > previous &&
        room.id !== active
      ) {
        const notice = new Notification("LINK BASE · " + room.name, {
          body: "新しいメッセージがあります。",
          tag: "lb-talk-" + room.id,
        });
        notice.onclick = () => {
          window.focus();
          void select(room.id);
          notice.close();
        };
      }
      unreadCounts.set(room.id, room.unread);
    }
    renderRooms();
    if (active && !rooms.some((r) => r.id === active)) {
      active = "";
      overviewHeader();
      data = null;
      roomView.replaceChildren(
        el("p", "退出、または参加権限が変更されました。"),
      );
    }
  }
  function renderRooms() {
    const focused = document.activeElement?.dataset?.room;
    list.replaceChildren();
    if (!rooms.length) list.append(el("p", "参加中のトークはありません。"));
    for (const r of rooms) {
      const b = btn(
        `${r.pinned ? "固定 · " : ""}${r.name}（${r.member_count}人）${r.unread ? " · 未読 " + r.unread : ""}${r.muted ? " · 通知なし" : ""}`,
        () => select(r.id),
      );
      b.dataset.room = r.id;
      b.classList.add("talk-room-item");
      b.setAttribute("aria-current", r.id === active ? "page" : "false");
      list.append(b);
      if (focused === r.id) b.focus({ preventScroll: true });
    }
  }
  function create(join) {
    dialog(join ? "招待コードで参加" : "トークを作成", (form, s, d) => {
      const name = labeled(
        form,
        join ? "招待コード" : "トーク名",
        input("text", join ? 72 : 80),
      );
      name.required = true;
      const nickname = labeled(form, "このトークでの表示名", input("text", 40));
      nickname.required = true;
      nickname.value = local.get("lb-talk-nickname", "利用者");
      let kind;
      if (!join) {
        kind = el("select");
        for (const [v, t] of [
          ["group", "グループ（最大100人）"],
          ["direct", "友だち（2人）"],
        ]) {
          const o = el("option", t);
          o.value = v;
          kind.append(o);
        }
        labeled(form, "トークの種類", kind);
      }
      submit(form, s, join ? "参加" : "作成", async () => {
        const result = await rpc(
          join ? "join" : "create",
          join
            ? { invite: name.value.trim(), nickname: nickname.value.trim() }
            : {
                name: name.value.trim(),
                nickname: nickname.value.trim(),
                kind: kind.value,
              },
        );
        local.set("lb-talk-nickname", nickname.value.trim());
        d.close();
        await refreshRooms();
        await select(result.id);
      });
    });
  }
  async function select(id) {
    if (sending || preparing) {
      status.textContent = "送信処理が終わるまでお待ちください。";
      return;
    }
    stopRecording();
    client.release();
    active = id;
    revision++;
    query = "";
    date = "";
    filter = "all";
    before = null;
    expanded = false;
    reply = null;
    attachmentFiles = [];
    retrySend = null;
    stickerMode = false;
    lastRendered = "";
    hiddenIds = new Set(local.get(hideKey(), []));
    renderRooms();
    buildRoom();
    await read(false);
  }
  function buildRoom() {
    roomView.replaceChildren();
    const r = rooms.find((r) => r.id === active);
    if (!r) return;
    const h = el("header", undefined, "talk-room-heading");
    top.hidden = true;
    h.append(el("h3", r.name), topActions.parentElement);
    const roomActions = roomOptions;
    roomOptions.hidden = false;
    roomOptions.replaceChildren();
    roomActions.append(
      btn("トーク一覧", () => {
        active = "";
        overviewHeader();
        roomOptions.hidden = true;
        top.hidden = false;
        top.append(topActions.parentElement);
        revision++;
        roomView.replaceChildren(el("p", "トークを選択してください。"));
        renderRooms();
      }),
      btn("メンバー・設定", settings),
    );
    const tools = el("div", undefined, "talk-search");
    const search = input("search", 300);
    search.placeholder = "本文・共有内容を検索";
    search.value = query;
    labeled(tools, "検索", search);
    const dateInput = input("date");
    dateInput.value = date;
    labeled(tools, "日付（日本時間）", dateInput);
    const tabs = el("select");
    for (const [v, t] of [
      ["all", "すべて"],
      ["pins", "アナウンス"],
      ["saved", "保存"],
      ["media", "写真・ファイル"],
      ["notes", "ノート"],
      ["albums", "アルバム"],
      ["polls", "投票・日程調整"],
      ["events", "予定"],
    ]) {
      const o = el("option", t);
      o.value = v;
      tabs.append(o);
    }
    tabs.value = filter;
    labeled(tools, "表示", tabs);
    const update = () => {
      query = search.value.trim();
      date = dateInput.value;
      filter = tabs.value;
      before = null;
      expanded = false;
      lastRendered = "";
      void read(false).catch(fail);
    };
    let debounce;
    search.oninput = () => {
      clearTimeout(debounce);
      debounce = setTimeout(update, 350);
    };
    dateInput.onchange = tabs.onchange = update;
    tools.append(
      btn("条件をクリア", () => {
        search.value = "";
        dateInput.value = "";
        tabs.value = "all";
        update();
      }),
    );
    for (const [value, label] of [
      ["notes", "ノート"],
      ["albums", "アルバム"],
      ["media", "写真・ファイル"],
    ])
      roomActions.append(
        btn(label, () => {
          tabs.value = value;
          update();
        }),
      );
    roomActions.append(tools);
    scrollArea = el("div", undefined, "talk-scroll");
    older = btn("以前のメッセージを読み込む", loadOlder);
    older.hidden = true;
    messagesArea = el("div", undefined, "talk-messages");
    messagesArea.setAttribute("aria-label", "メッセージ");
    scrollArea.append(older, messagesArea);
    const form = el("form", undefined, "talk-composer");
    replyBar = el("div", "", "talk-reply");
    replyBar.hidden = true;
    composer = el("textarea");
    composer.rows = 1;
    composer.maxLength = 4000;
    composer.value = local.get(draftKey(), "");
    composer.placeholder = "メッセージを入力（Shift + Enterで改行）";
    labeled(form, "メッセージ", composer);
    const composerActions = el("div", undefined, "talk-composer-actions");
    const actions = actionMenu(composerActions, "メッセージ作成の操作");
    fileInput = input("file");
    fileInput.accept = "";
    fileInput.hidden = true;
    fileInput.onchange = () => {
      attachmentFiles = [...fileInput.files];
      fileLabel.textContent = attachmentFiles[0]?.name || "";
      retrySend = null;
    };
    fileLabel = el("span", "", "talk-file-name");
    actions.append(
      btn("添付", () => fileInput.click()),
      btn("絵文字・スタンプ", emojis),
      btn("共有を作成", sharing),
      btn("メンション", mentions),
    );
    if (navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
      actions.append(btn("音声を録音", voice));
    actions.append(
      btn("添付を解除", () => {
        attachmentFiles = [];
        fileInput.value = "";
        fileLabel.textContent = "";
        retrySend = null;
      }),
    );
    const enter = input("checkbox");
    enter.checked = local.get("lb-talk-enter", false);
    enter.onchange = () => local.set("lb-talk-enter", enter.checked);
    labeled(actions, "Enterで送信", enter);
    const send = el("button", "送信", "btn primary");
    send.type = "submit";
    composerActions.append(send);
    form.prepend(replyBar);
    form.append(composerActions, fileInput, fileLabel);
    composer.oninput = () => {
      composer.style.height = "auto";
      composer.style.height = Math.min(composer.scrollHeight, 120) + "px";
      retrySend = null;
      stickerMode = false;
      if (!local.set(draftKey(), composer.value))
        status.textContent = "このブラウザに下書きを保存できません。";
      if (Date.now() - typingTimer > 3000) {
        typingTimer = Date.now();
        void rpc("typing", { room: active, active: !!composer.value }).catch(
          () => {},
        );
      }
    };
    composer.onkeydown = (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && enter.checked) {
        e.preventDefault();
        form.requestSubmit();
      }
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (sending || preparing) return;
      const target = active,
        token = getToken(),
        rev = revision;
      const text = composer.value.trim();
      if (!text && !attachmentFiles.length) return;
      sending = true;
      send.disabled = true;
      status.textContent = "送信中…";
      try {
        const payload = retrySend || {
          room: target,
          id: crypto.randomUUID(),
          body: text,
          kind: stickerMode && !attachmentFiles.length ? "sticker" : "message",
          reply_to: reply?.id,
        };
        if (!retrySend && attachmentFiles.length) {
          payload.attachment = await client.upload(
            target,
            actor,
            payload.id,
            attachmentFiles[0],
          );
        }
        retrySend = payload;
        await rpc("send", payload);
        if (current(target, token, rev)) {
          composer.value = "";
          composer.style.height = "44px";
          local.set(draftKey(), "");
          attachmentFiles = [];
          fileInput.value = "";
          fileLabel.textContent = "";
          setReply(null);
          stickerMode = false;
          retrySend = null;
          status.textContent = "送信しました。";
          await read(false);
          scrollArea.scrollTop = scrollArea.scrollHeight;
        }
      } catch (error) {
        fail(error);
      } finally {
        sending = false;
        send.disabled = false;
      }
    };
    roomView.append(h, scrollArea, form);
    composer.style.height = "auto";
    composer.style.height = Math.min(composer.scrollHeight, 120) + "px";
    composer.focus({ preventScroll: true });
  }
  function setReply(message) {
    reply = message;
    retrySend = null;
    replyBar.replaceChildren();
    replyBar.hidden = !message;
    if (message)
      replyBar.append(
        el(
          "span",
          "返信先 " +
            message.author +
            " · " +
            (message.body || message.kind).slice(0, 100),
        ),
        btn("返信を解除", () => setReply(null)),
      );
    composer?.focus({ preventScroll: true });
  }
  async function read(append = false, force = false) {
    if (!active || !panel.open || document.hidden) return;
    const readId = ++readVersion,
      r = active,
      t = getToken(),
      rev = revision;
    const request = {
      room: r,
      q: query,
      date,
      filter,
      ...(append && before ? { before } : {}),
    };
    const result = await rpc("read", request);
    if (
      readId !== readVersion ||
      !current(r, t, rev) ||
      request.q !== query ||
      request.date !== date ||
      request.filter !== filter
    )
      return;
    if ((append || expanded) && data) {
      const ids = new Set(data.messages.map((m) => m.id));
      const latest = new Map(result.messages.map((m) => [m.id, m]));
      const minimum = Math.min(...result.messages.map((m) => m.seq));
      result.messages = [
        ...data.messages
          .filter((m) => append || m.seq < minimum)
          .map((m) => latest.get(m.id) || m),
        ...result.messages.filter((m) => !ids.has(m.id) || !append),
      ]
        .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i)
        .sort((a, b) => a.seq - b.seq);
      if (!append) result.before = before;
      expanded = true;
    }
    data = result;
    actor = result.actor;
    before = result.before;
    older.hidden = !before;
    const key = JSON.stringify(result.messages);
    const interacting =
      messagesArea.contains(document.activeElement) ||
      !!messagesArea.querySelector("details[open]") ||
      !!document.querySelector(".talk-context-dialog[open]");
    if (key !== lastRendered && (!interacting || force)) {
      const atBottom =
          scrollArea.scrollHeight -
            scrollArea.scrollTop -
            scrollArea.clientHeight <
          90,
        offset = scrollArea.scrollHeight;
      renderMessages();
      lastRendered = key;
      if (append) scrollArea.scrollTop += scrollArea.scrollHeight - offset;
      else if (atBottom && !query && filter === "all")
        scrollArea.scrollTop = scrollArea.scrollHeight;
    }
    const typing = result.members
      .filter((m) => m.typing && m.actor !== actor)
      .map((m) => m.name);
    const headingEl = roomView.querySelector("h3");
    if (headingEl)
      headingEl.textContent =
        result.room.name +
        (typing.length ? " · " + typing.join("、") + "が入力中…" : "");
    if (!query && !date && filter === "all" && result.messages.length) {
      const seq = Math.max(...result.messages.map((m) => m.seq));
      void rpc("mark_read", { room: r, seq }).catch(() => {});
    }
  }
  async function loadOlder() {
    if (loading || !before) return;
    loading = true;
    older.disabled = true;
    try {
      await read(true);
    } finally {
      loading = false;
      older.disabled = false;
    }
  }
  async function mutate(operation, payload) {
    const r = active,
      t = getToken(),
      rev = revision;
    await rpc(operation, { room: r, ...payload });
    if (current(r, t, rev)) {
      lastRendered = "";
      await read(false, true);
    }
  }
  function actionMenu(parent, label = "メッセージの操作") {
    const details = el("details", undefined, "talk-menu"),
      summary = el("summary", "…");
    summary.setAttribute("aria-label", label);
    summary.title = label;
    details.append(summary);
    const items = el("div", undefined, "talk-actions");
    details.append(items);
    parent.append(details);
    return items;
  }
  panel.addEventListener("click", (event) => {
    const selected = event.target.closest("details.talk-menu");
    for (const menu of panel.querySelectorAll("details.talk-menu[open]")) {
      if (menu !== selected) menu.open = false;
    }
    if (selected && event.target.closest("button")) {
      selected.open = false;
      if (selected.contains(document.activeElement))
        selected.querySelector("summary").focus({ preventScroll: true });
    }
  });
  document.addEventListener("pointerdown", (event) => {
    if (!panel.contains(event.target))
      for (const menu of panel.querySelectorAll("details.talk-menu[open]"))
        menu.open = false;
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const menu = panel.querySelector("details.talk-menu[open]");
    if (menu) {
      event.preventDefault();
      event.stopPropagation();
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  function renderMessages() {
    const focus = document.activeElement?.dataset?.actionId;
    messagesArea.replaceChildren();
    if (!data.messages.length)
      messagesArea.append(
        el(
          "p",
          query || date || filter !== "all"
            ? "条件に一致するメッセージはありません。"
            : "まだメッセージはありません。",
        ),
      );
    for (const m of data.messages) {
      if (hiddenIds.has(m.id)) continue;
      const card = el(
        "article",
        undefined,
        "talk-message" + (m.own ? " own" : ""),
      );
      const messageRow = el(
        "div",
        undefined,
        "talk-message-row" + (m.own ? " own" : ""),
      );
      messageRow.append(card);
      card.dataset.message = m.id;
      const header = el("header");
      header.append(
        el("strong", m.author),
        el("time", new Date(m.created_at).toLocaleString("ja-JP")),
      );
      card.append(header);
      if (m.deleted_at) {
        card.append(el("p", "メッセージの送信が取り消されました。"));
        messagesArea.append(messageRow);
        continue;
      }
      if (m.reply_to) {
        const quoted = data.messages.find((x) => x.id === m.reply_to);
        const quote = btn(
          quoted
            ? quoted.deleted_at
              ? "返信先は取り消されました。"
              : quoted.author +
                " · " +
                (quoted.body || quoted.kind).slice(0, 100)
            : "以前のメッセージへの返信",
          () => {
            const target = messagesArea.querySelector(
              `[data-message="${m.reply_to}"]`,
            );
            if (target) {
              target.tabIndex = -1;
              target.focus();
              target.scrollIntoView({ block: "center" });
            } else
              status.textContent =
                "以前のメッセージを読み込むと返信先を確認できます。";
          },
        );
        quote.classList.add("talk-quote");
        card.append(quote);
      }
      if (m.pinned) card.append(el("small", "アナウンス"));
      if (m.kind === "note") card.append(el("h4", m.payload.title));
      const body = el("div", undefined, "talk-body");
      if (window.LinkBaseChatLinks)
        window.LinkBaseChatLinks.render(body, m.body);
      else body.textContent = m.body;
      card.append(body);
      if (m.kind === "sticker") body.classList.add("talk-sticker");
      if (m.kind === "poll") renderPoll(card, m);
      if (m.kind === "event") renderEvent(card, m);
      if (m.kind === "location") {
        const link = el("a", "地図で位置を開く");
        link.href =
          "https://maps.google.com/?q=" +
          encodeURIComponent(m.payload.lat + "," + m.payload.lng);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        card.append(link);
      }
      if (m.kind === "album") {
        card.append(el("h4", m.payload.title));
        for (const file of m.payload.photos) attachment(card, file);
      }
      if (m.attachment) attachment(card, m.attachment);
      const reactions = el("div", undefined, "talk-reactions");
      for (const reaction of m.reactions) {
        const b = btn(reaction.emoji + " " + reaction.total, () =>
          showReactionDetails(m),
        );
        const pill = el(
          "span",
          reaction.emoji + " " + reaction.total,
          "talk-reaction-pill",
        );
        b.replaceChildren(pill);
        b.setAttribute(
          "aria-label",
          reaction.emoji +
            "、" +
            reaction.total +
            "件" +
            (reaction.mine ? "、自分も反応済み" : ""),
        );
        b.dataset.mine = String(reaction.mine);
        reactions.append(b);
      }
      messageRow.append(reactions);
      const tools = actionMenu(card);
      tools.parentElement.classList.add("talk-context-only");
      window.bindLinkBaseTalkMenu(card, tools.parentElement, null, {
        onReact: (emoji) =>
          mutate("react", {
            id: m.id,
            emoji: m.reactions.some((r) => r.mine && r.emoji === emoji)
              ? ""
              : emoji,
          }),
      });
      for (const [name, fn] of [
        ["返信", () => setReply(m)],
        ["リアクション", () => reactionPicker(m)],
        [
          "コピー",
          () => copy(m.body || m.payload.title || m.payload.question || ""),
        ],
        [
          m.saved ? "保存を解除" : "自分用に保存",
          () => mutate("save", { id: m.id, active: !m.saved }),
        ],
        [
          m.pinned ? "アナウンスを解除" : "アナウンスに固定",
          () => mutate("pin", { id: m.id, active: !m.pinned }),
        ],
        ["本文を転送", () => forward(m)],
        [
          "このブラウザで非表示",
          () => {
            hiddenIds.add(m.id);
            local.set(hideKey(), [...hiddenIds].slice(-1000));
            lastRendered = "";
            renderMessages();
          },
        ],
      ]) {
        const b = btn(name, fn);
        b.dataset.actionId = m.id + name;
        tools.append(b);
      }
      if (m.own) {
        if (m.kind === "note")
          tools.append(btn("ノートを編集", () => shareForm("note", m)));
        if (m.kind === "poll" && !m.payload.closed)
          tools.append(
            btn("投票を終了", () =>
              confirmAction(
                "投票を終了しますか？",
                "以降は回答を変更できません。",
                () => mutate("close_poll", { id: m.id }),
              ),
            ),
          );
        tools.append(
          btn("全員への送信を取り消す", () =>
            confirmAction(
              "送信を取り消しますか？",
              "全員の履歴から本文・添付を取り消します。すでに保存されたファイルは回収できません。",
              () => mutate("unsend", { id: m.id }),
            ),
          ),
        );
      }
      if (m.own) card.append(el("small", "既読 " + (m.read_count || 0)));
      if (m.edited_at) card.append(el("small", "編集済み"));
      messagesArea.append(messageRow);
    }
    if (hiddenIds.size)
      messagesArea.append(
        btn("非表示のメッセージを再表示", () => {
          hiddenIds.clear();
          local.set(hideKey(), []);
          lastRendered = "";
          renderMessages();
        }),
      );
    if (focus)
      messagesArea
        .querySelector(`[data-action-id="${CSS.escape(focus)}"]`)
        ?.focus({ preventScroll: true });
  }
  async function copy(text) {
    await navigator.clipboard.writeText(text);
    status.textContent = "コピーしました。";
  }
  function confirmAction(title, body, action) {
    dialog(title, (form, s, d) => {
      form.append(el("p", body));
      submit(form, s, "実行する", async () => {
        await action();
        d.close();
      });
    });
  }
  function showReactionDetails(m) {
    const target = active,
      token = getToken();
    dialog("リアクションしたメンバー", async (form, s, d) => {
      s.textContent = "読み込み中…";
      try {
        const people = await rpc("reaction_members", {
          room: target,
          id: m.id,
        });
        if (!d.open || target !== active || token !== getToken()) return;
        s.textContent = people.length ? "" : "まだリアクションはありません。";
        for (const person of people) {
          const row = el("div", undefined, "talk-reaction-person");
          row.append(
            el("span", person.emoji),
            el("span", person.name + (person.mine ? "（自分）" : "")),
          );
          form.append(row);
        }
        form.append(
          btn("自分のリアクションを変更", () => {
            d.close();
            reactionPicker(m);
          }),
        );
      } catch (error) {
        if (d.open) s.textContent = error.message;
      }
    });
  }
  function reactionPicker(m) {
    dialog("リアクション", (form, s, d) => {
      const row = el("div", undefined, "talk-emoji");
      for (const emoji of ["👍", "❤️", "😂", "😮", "😢", "🙏"])
        row.append(
          btn(emoji, async () => {
            await mutate("react", {
              id: m.id,
              emoji: m.reactions.some((r) => r.mine && r.emoji === emoji)
                ? ""
                : emoji,
            });
            d.close();
          }),
        );
      form.append(
        row,
        btn("自分のリアクションを外す", async () => {
          await mutate("react", { id: m.id, emoji: "" });
          d.close();
        }),
      );
    });
  }
  function emojis() {
    dialog("絵文字・スタンプ", (form, s, d) => {
      const large = labeled(
        form,
        "大きな絵文字スタンプとして使う（入力欄を置き換え）",
        input("checkbox"),
      );
      const row = el("div", undefined, "talk-emoji");
      for (const emoji of [
        "😀",
        "😊",
        "😂",
        "🥰",
        "😎",
        "🤔",
        "😴",
        "😭",
        "😮",
        "👍",
        "👏",
        "🙏",
        "🎉",
        "❤️",
        "🌸",
        "☕",
      ])
        row.append(
          btn(emoji, () => {
            composer.value = large.checked ? emoji : composer.value + emoji;
            composer.dispatchEvent(new Event("input"));
            stickerMode = large.checked;
            d.close();
            composer.focus();
          }),
        );
      form.append(
        el("p", "選ぶと入力欄に入ります。送信ボタンで送信します。"),
        row,
      );
    });
  }
  function mentions() {
    dialog("メンション", (form, s, d) => {
      for (const member of data?.members || [])
        form.append(
          btn(member.name, () => {
            composer.value += "@" + member.name + " ";
            composer.dispatchEvent(new Event("input"));
            d.close();
            composer.focus();
          }),
        );
    });
  }
  function forward(m) {
    dialog("本文を転送", (form, s, d) => {
      const target = el("select");
      for (const r of rooms) {
        const o = el("option", r.name);
        o.value = r.id;
        target.append(o);
      }
      labeled(form, "転送先", target);
      const text = el("textarea");
      text.rows = 5;
      text.maxLength = 4000;
      text.value = (
        m.body ||
        m.payload.title ||
        m.payload.question ||
        ""
      ).slice(0, 4000);
      text.required = true;
      labeled(form, "送信する本文（添付は転送されません）", text);
      const id = crypto.randomUUID();
      submit(form, s, "この内容を転送", async () => {
        await rpc("send", { room: target.value, id, body: text.value.trim() });
        d.close();
        if (target.value === active) await read(false);
        status.textContent = "転送しました。";
      });
    });
  }
  function attachment(parent, info) {
    const row = el("div", undefined, "talk-attachment");
    const load = btn(
      info.name + "（" + Math.ceil(info.size / 1024) + " KB）を開く",
      async () => {
        load.disabled = true;
        try {
          const { blob, url } = await client.file(info);
          if (!row.isConnected) return;
          const download = el("a", "ダウンロード");
          download.href = url;
          download.download = info.name;
          download.className = "btn";
          let media;
          if (/^image\/(png|jpeg|gif|webp|avif)$/.test(info.mime)) {
            media = el("img");
            media.alt = info.name;
          } else if (/^(audio|video)\//.test(info.mime)) {
            media = el(info.mime.startsWith("audio") ? "audio" : "video");
            media.controls = true;
            media.preload = "metadata";
          }
          if (media) {
            media.src = url;
            row.append(media);
          } else if (
            /\.html?$/i.test(info.name) &&
            blob.size <= 2 * 1024 * 1024 &&
            window.LinkBaseChatHtml
          ) {
            row.append(
              window.LinkBaseChatHtml.createButton(info.name, async () =>
                window.LinkBaseChatHtml.decodeBytes(
                  new Uint8Array(await blob.arrayBuffer()),
                ),
              ),
            );
          }
          row.append(download);
          load.remove();
        } catch (e) {
          load.disabled = false;
          throw e;
        }
      },
    );
    row.append(load);
    parent.append(row);
  }
  function renderPoll(card, m) {
    card.append(el("h4", m.payload.question));
    const form = el("form", undefined, "talk-poll"),
      mine = m.votes.find((v) => v.mine)?.choices || [];
    const boxes = [];
    m.payload.options.forEach((option, i) => {
      const count = m.votes.filter((v) => v.choices.includes(i)).length,
        choice = input(m.payload.multiple ? "checkbox" : "radio");
      choice.name = "vote-" + m.id;
      choice.value = i;
      choice.checked = mine.includes(i);
      choice.disabled = !!m.payload.closed;
      boxes.push(choice);
      labeled(form, option + " · " + count + "票", choice);
      if (!m.payload.anonymous && count) {
        const names = m.votes
          .filter((v) => v.choices.includes(i))
          .map(
            (v) =>
              data.members.find((member) => member.actor === v.actor)?.name ||
              "退会したメンバー",
          );
        form.append(el("small", names.join("、")));
      }
    });
    if (!m.payload.closed) {
      const send = el("button", "投票を保存", "btn");
      send.type = "submit";
      form.append(send);
      form.onsubmit = async (e) => {
        e.preventDefault();
        send.disabled = true;
        try {
          await mutate("vote", {
            id: m.id,
            choices: boxes.filter((x) => x.checked).map((x) => +x.value),
          });
        } catch (error) {
          fail(error);
        } finally {
          send.disabled = false;
        }
      };
    }
    card.append(
      el(
        "small",
        (m.payload.anonymous ? "匿名投票" : "記名投票") +
          (m.payload.multiple ? " · 複数選択" : " · 単一選択") +
          (m.payload.closed ? " · 終了" : ""),
      ),
      form,
    );
  }
  function renderEvent(card, m) {
    card.append(
      el("h4", m.payload.title),
      el("p", new Date(m.payload.start).toLocaleString("ja-JP")),
    );
    const row = el("div", undefined, "talk-actions");
    for (const [v, t] of [
      ["yes", "参加"],
      ["maybe", "未定"],
      ["no", "不参加"],
    ]) {
      const b = btn(
        t + " " + m.rsvps.filter((x) => x.answer === v).length,
        () => mutate("rsvp", { id: m.id, answer: v }),
      );
      b.setAttribute(
        "aria-pressed",
        String(m.rsvps.some((x) => x.mine && x.answer === v)),
      );
      row.append(b);
    }
    row.append(
      btn("カレンダーに保存", () => {
        const escape = (s) =>
            String(s)
              .replace(/\\/g, "\\\\")
              .replace(/\r?\n/g, "\\n")
              .replace(/,/g, "\\,")
              .replace(/;/g, "\\;"),
          stamp = (s) =>
            new Date(s)
              .toISOString()
              .replace(/[-:]/g, "")
              .replace(/\.\d{3}/, "");
        download(
          "予定.ics",
          `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//LINK BASE//Talk//JA\r\nBEGIN:VEVENT\r\nUID:${m.id}@link-base\r\nDTSTAMP:${stamp(new Date())}\r\nDTSTART:${stamp(m.payload.start)}\r\nSUMMARY:${escape(m.payload.title)}\r\nDESCRIPTION:${escape(m.body)}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`,
          "text/calendar",
        );
      }),
    );
    card.append(row);
  }
  function download(name, text, type = "text/plain") {
    const url = URL.createObjectURL(new Blob([text], { type })),
      a = el("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function sharing() {
    dialog("共有を作成", (form, s, d) => {
      for (const [kind, title] of [
        ["note", "ノート"],
        ["poll", "投票・日程調整"],
        ["event", "予定"],
        ["album", "写真アルバム"],
      ])
        form.append(
          btn(title, () => {
            d.close();
            shareForm(kind);
          }),
        );
      if (navigator.geolocation)
        form.append(
          btn("現在地を確認して共有", () => {
            d.close();
            locationShare();
          }),
        );
    });
  }
  function shareForm(kind, existing) {
    const target = active,
      token = getToken();
    dialog(
      {
        note: "ノート",
        poll: "投票・日程調整",
        event: "予定",
        album: "写真アルバム",
      }[kind] + (existing ? "を編集" : "を作成"),
      (form, s, d) => {
        const title = labeled(
          form,
          kind === "poll"
            ? "質問（候補日を選択肢にすると日程調整できます）"
            : "題名",
          input("text", kind === "poll" ? 300 : 120),
        );
        title.required = true;
        title.value = existing?.payload.title || "";
        const text = el("textarea");
        text.rows = 5;
        text.maxLength = kind === "note" ? 10000 : 4000;
        text.value = existing?.body || "";
        text.required = kind === "note";
        labeled(form, kind === "note" ? "本文" : "説明（任意）", text);
        let options, multiple, anonymous, start, photos;
        if (kind === "poll") {
          options = el("textarea");
          options.rows = 4;
          options.required = true;
          labeled(form, "選択肢・候補日（1行に1つ、2〜10個）", options);
          multiple = labeled(form, "複数選択を許可", input("checkbox"));
          anonymous = labeled(form, "匿名で投票", input("checkbox"));
        }
        if (kind === "event") {
          start = labeled(form, "開始日時", input("datetime-local"));
          start.required = true;
        }
        if (kind === "album") {
          photos = input("file");
          photos.accept = "image/*";
          photos.multiple = true;
          photos.required = true;
          labeled(form, "写真（1〜20枚、各40 MiB以内）", photos);
        }
        const id = existing?.id || crypto.randomUUID();
        let uploaded = null;
        submit(form, s, existing ? "更新" : "共有する", async () => {
          if (active !== target || token !== getToken())
            throw Error("トークが変更されました。");
          let payload = {};
          if (kind === "note") payload = { title: title.value.trim() };
          if (kind === "poll")
            payload = {
              question: title.value.trim(),
              options: options.value
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean),
              multiple: multiple.checked,
              anonymous: anonymous.checked,
            };
          if (kind === "event")
            payload = {
              title: title.value.trim(),
              start: new Date(start.value).toISOString(),
            };
          if (kind === "album") {
            const files = [...photos.files];
            if (
              !files.length ||
              files.length > 20 ||
              files.some(
                (f) =>
                  !f.type.startsWith("image/") || !f.size || f.size > 41943040,
              )
            )
              throw Error("写真を1〜20枚、各40 MiB以内で選んでください。");
            preparing = true;
            try {
              photos.disabled = true;
              if (!uploaded) uploaded = [];
              for (let i = uploaded.length; i < files.length; i++) {
                s.textContent = `写真を保存中… ${i + 1}/${files.length}`;
                uploaded.push(
                  await client.upload(target, actor, id, files[i], i),
                );
              }
              payload = { title: title.value.trim(), photos: uploaded };
            } finally {
              preparing = false;
            }
          }
          await rpc(existing ? "edit_note" : "send", {
            room: target,
            id,
            kind,
            body: text.value.trim(),
            data: payload,
            ...(existing ? { revision: existing.revision } : {}),
          });
          d.close();
          if (active === target) await read(false);
        });
      },
    );
  }
  function locationShare() {
    dialog("現在地を共有", (form, s, d) => {
      form.append(
        el("p", "端末の位置情報を取得し、確認後に参加者へ送信します。"),
      );
      let coordinates;
      const id = crypto.randomUUID();
      form.append(
        btn("現在地を取得", async () => {
          s.textContent = "位置情報を取得中…";
          coordinates = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(
              (p) =>
                resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
              () =>
                reject(
                  Error(
                    "位置情報を取得できません。端末の許可を確認してください。",
                  ),
                ),
              { timeout: 15000, maximumAge: 0 },
            ),
          );
          s.textContent = `緯度 ${coordinates.lat.toFixed(5)} / 経度 ${coordinates.lng.toFixed(5)}`;
        }),
      );
      const target = active;
      submit(form, s, "この位置を送信", async () => {
        if (!coordinates) throw Error("先に現在地を取得してください。");
        await rpc("send", {
          room: target,
          id,
          kind: "location",
          data: coordinates,
        });
        d.close();
        if (active === target) await read(false);
      });
    });
  }
  async function voice() {
    const target = active;
    dialog("音声メッセージ", (form, s, d) => {
      let chunks = [],
        recorded = null;
      const start = btn("録音を開始", async () => {
        if (recording) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        if (!d.open || active !== target) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        recordingStream = stream;
        chunks = [];
        const recorder = new MediaRecorder(stream);
        recording = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, {
            type: recorder.mimeType || "audio/webm",
          });
          recorded = new File(
            [blob],
            "音声-" +
              Date.now() +
              "." +
              (blob.type.includes("mp4") ? "m4a" : "webm"),
            { type: blob.type },
          );
          s.textContent =
            "録音が完了しました。入力欄に添付してから送信できます。";
          stream.getTracks().forEach((t) => t.stop());
          recording = null;
        };
        recorder.start();
        s.textContent = "録音中（最大60秒）…";
        setTimeout(() => {
          if (recording === recorder) stopRecording();
        }, 60000);
      });
      form.append(
        start,
        btn("録音を停止", stopRecording),
        btn("入力欄に添付", () => {
          if (!recorded) throw Error("録音を停止してから添付してください。");
          attachmentFiles = [recorded];
          fileLabel.textContent = recorded.name;
          retrySend = null;
          d.close();
        }),
      );
      d.addEventListener("close", stopRecording, { once: true });
    });
  }
  function settings() {
    if (!data) return;
    const r = rooms.find((x) => x.id === active),
      target = active;
    dialog("メンバー・トーク設定", (form, s, d) => {
      form.append(el("p", data.room.name + " · " + data.members.length + "人"));
      const nickname = labeled(form, "このトークでの表示名", input("text", 40));
      nickname.value = r.nickname;
      nickname.required = true;
      const muted = labeled(form, "このトークを通知しない", input("checkbox"));
      muted.checked = r.muted;
      const pinned = labeled(form, "トーク一覧の上部に固定", input("checkbox"));
      pinned.checked = r.pinned;
      submit(form, s, "設定を保存", async () => {
        await rpc("preferences", {
          room: target,
          nickname: nickname.value.trim(),
          muted: muted.checked,
          pinned: pinned.checked,
        });
        d.close();
        await refreshRooms();
        await read(false);
      });
      for (const member of data.members) {
        const row = el("div", undefined, "talk-member");
        row.append(
          el(
            "span",
            member.name +
              (member.owner ? " · 管理" : "") +
              (member.online ? " · オンライン" : ""),
          ),
        );
        if (data.room.owner === actor && member.actor !== actor) {
          row.append(
            btn("管理を引き継ぐ", () =>
              confirmAction(
                "管理を引き継ぎますか？",
                member.name + "が招待・メンバーを管理できるようになります。",
                async () => {
                  await rpc("member", {
                    room: target,
                    actor: member.actor,
                    action: "transfer",
                  });
                  await read(false);
                },
              ),
            ),
            btn("メンバーを外す", () =>
              confirmAction(
                "メンバーを外しますか？",
                member.name + "はこのトークにアクセスできなくなります。",
                async () => {
                  await rpc("member", {
                    room: target,
                    actor: member.actor,
                    action: "remove",
                  });
                  await read(false);
                },
              ),
            ),
          );
        }
        form.append(row);
      }
      if (data.room.owner === actor) {
        form.append(
          btn("招待コードを表示", async () => {
            const result = await rpc("invite", { room: target });
            s.textContent = "招待コード（信頼できる相手だけに共有）";
            const code = input("text", 72);
            code.value = result.invite;
            code.readOnly = true;
            labeled(form, "招待コード", code);
            form.append(btn("コードをコピー", () => copy(result.invite)));
          }),
          btn("招待コードを更新", () =>
            confirmAction(
              "招待コードを更新しますか？",
              "以前のコードでは参加できなくなります。",
              async () => {
                await rpc("invite", { room: target, rotate: true });
                status.textContent =
                  "招待コードを更新しました。設定から新しいコードを表示できます。";
              },
            ),
          ),
          btn("トーク名を変更", () =>
            dialog("トーク名を変更", (f, st, di) => {
              const name = labeled(f, "トーク名", input("text", 80));
              name.value = data.room.name;
              name.required = true;
              submit(f, st, "変更", async () => {
                await rpc("rename", { room: target, name: name.value.trim() });
                di.close();
                await refreshRooms();
                await read(false);
              });
            }),
          ),
        );
      }
      form.append(
        btn("読み込み済み履歴を出力", () => {
          download(
            "トーク履歴.txt",
            data.messages
              .map(
                (m) =>
                  `${new Date(m.created_at).toLocaleString("ja-JP")} ${m.author}\n${m.deleted_at ? "[送信取消]" : m.body || m.payload.title || m.payload.question || "[" + m.kind + "]"}`,
              )
              .join("\n\n"),
          );
        }),
        btn("トークを退出", () =>
          confirmAction(
            "トークを退出しますか？",
            "再参加には招待が必要です。管理者は先に管理を引き継いでください。最後の1人が退出すると履歴も削除されます。",
            async () => {
              await rpc("leave", { room: target });
              active = "";
              overviewHeader();
              revision++;
              await refreshRooms();
              roomView.replaceChildren(el("p", "退出しました。"));
            },
          ),
        ),
      );
    });
  }
  // Public hook for forwarding from existing chat tools; it only prepares text.
  return {
    open,
    client,
    prefill: async (text) => {
      await open();
      if (composer) {
        composer.value = text.slice(0, 4000);
        composer.dispatchEvent(new Event("input"));
        composer.focus();
      }
    },
    panel,
  };
};
