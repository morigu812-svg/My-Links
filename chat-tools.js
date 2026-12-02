/* Enhancements for the original chats; their sending, auth and deletion remain intact. */
(() => {
  const original = window.bindChatReply;
  const entries = new Set();
  const originalMenus = new WeakMap();
  let timer = null;
  const el = (tag, text) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const button = (label, action) => {
    const b = el("button", label);
    b.type = "button";
    b.className = "btn";
    b.onclick = async () => {
      try {
        await action();
      } catch (e) {
        const area = b.closest("article")?.querySelector(".chat-tools-status");
        if (area) area.textContent = e.message;
        b.dispatchEvent(
          new CustomEvent("chat-tools-error", {
            bubbles: true,
            detail: e.message,
          }),
        );
      }
    };
    return b;
  };
  const storage = {
    get(key) {
      try {
        return JSON.parse(localStorage.getItem(key)) || [];
      } catch {
        return [];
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
  async function context(scope) {
    const client = window.linkBaseTalk?.client;
    if (!client) throw Error("トークへの接続を確認してください。");
    const { actor } = await client.rpc("identity");
    return { client, key: "lb-chat-tools:" + actor + ":" + scope };
  }
  function decorate(bubble, item, scope) {
    if (bubble.dataset.talkTools) return;
    bubble.dataset.talkTools = "1";
    queueMicrotask(() => {
      if (!bubble.isConnected) return;
      const root =
        bubble.closest("#staffChatOverlay") ||
        bubble.closest(".visitor-dm-main") ||
        bubble.closest("#chatOverlay");
      const actual =
        scope ||
        (root?.id === "staffChatOverlay"
          ? "staff"
          : root?.classList.contains("visitor-dm-main")
            ? "visitor"
            : "public");
      const card = bubble.closest(".staff-message") || bubble;
      const original = originalMenus.get(card);
      const existing = bubble.querySelector(".visitor-dm-actions");
      const tools = existing || el("details");
      const summary = existing?.querySelector("summary") || el("summary", "…");
      const row = el("div");
      row.className = "talk-actions";
      summary.setAttribute("aria-label", "メッセージの操作");
      if (!existing) {
        tools.className = "chat-tools talk-context-only";
        tools.append(summary, row);
      } else {
        tools.classList.add("chat-tools");
        for (const control of tools.querySelectorAll("button"))
          row.append(control);
        tools.append(row);
      }
      for (const reply of bubble.querySelectorAll(
        ":scope > .lc-reply-button",
      )) {
        if (
          original &&
          [...original.actions.querySelectorAll("button")].some(
            (b) => b.textContent === "返信",
          )
        )
          reply.remove();
        else row.prepend(reply);
      }
      if (original) {
        original.actions.append(row);
        window.bindLinkBaseTalkMenu?.(card, original.actions, null, {
          trigger: original.trigger,
          anchor: bubble,
          onReact: (emoji) =>
            window.linkBaseTalk.client.rpc("legacy_react", {
              scope: actual,
              id: item.id,
              emoji,
            }),
        });
        row.addEventListener("click", (event) => {
          if (
            event.target.closest("button") &&
            original.trigger.getAttribute("aria-expanded") === "true"
          )
            original.trigger.click();
        });
      } else
        window.bindLinkBaseTalkMenu?.(card, tools, null, {
          anchor: bubble.querySelector(".visitor-dm-body") || bubble,
          onReact: (emoji) =>
            window.linkBaseTalk.client.rpc("legacy_react", {
              scope: actual,
              id: item.id,
              emoji,
            }),
        });
      const status = el("span");
      status.className = "chat-tools-status";
      status.setAttribute("role", "status");
      row.addEventListener("chat-tools-error", (event) => {
        status.textContent = event.detail;
      });
      if (!existing && !original) bubble.append(tools);
      bubble.append(status);
      const reactions = el("div");
      reactions.className = "talk-reactions";
      bubble.append(reactions);
      const record = {
        bubble,
        item,
        scope: actual,
        reactions,
        controls: row,
        openMenu: () => (original ? original.trigger.click() : summary.click()),
      };
      entries.add(record);
      row.append(
        button("本文をコピー", async () => {
          await navigator.clipboard.writeText(item.message || "");
          status.textContent = "コピーしました。";
        }),
        button("このブラウザに保存", async () => {
          const { key } = await context(actual);
          const saved = storage.get(key);
          if (!saved.some((x) => x.id === item.id))
            saved.push({
              id: item.id,
              body: (item.message || "").slice(0, 10000),
              author: item.author || "",
              date: item.createdAt,
            });
          if (!storage.set(key, saved.slice(-200)))
            throw Error(
              "保存できませんでした。ブラウザの空き容量を確認してください。",
            );
          status.textContent = "このブラウザに保存しました。";
        }),
        button("この表示で非表示", () => {
          bubble.hidden = true;
          record.locallyHidden = true;
          status.textContent = "";
        }),
      );
      row.append(
        button("リアクション", async () => {
          const d = el("dialog");
          d.className = "talk-dialog chat-tools-dialog";
          const h = el("h2", "リアクション");
          h.id = "legacyReactionTitle";
          d.setAttribute("aria-labelledby", h.id);
          const choices = el("div");
          choices.className = "talk-emoji";
          const notice = el("p");
          notice.setAttribute("role", "status");
          for (const emoji of ["👍", "❤️", "😂", "😮", "😢", "🙏", ""])
            choices.append(
              button(emoji || "解除", async () => {
                try {
                  const { client } = await context(actual);
                  await client.rpc("legacy_react", {
                    scope: actual,
                    id: item.id,
                    emoji,
                  });
                  d.close();
                  await refresh();
                } catch (e) {
                  notice.textContent = e.message;
                }
              }),
            );
          d.append(
            h,
            notice,
            choices,
            button("閉じる", () => d.close()),
          );
          document.body.append(d);
          d.addEventListener("close", () => {
            d.remove();
            summary.focus({ preventScroll: true });
          });
          d.showModal();
        }),
      );
      if (root && !root.querySelector(".chat-tools-bar")) toolbar(root);
      schedule();
    });
  }
  function toolbar(root) {
    const disclosure = el("details");
    disclosure.className = "chat-tools-toolbar";
    const summary = el("summary", "…");
    summary.setAttribute("aria-label", "チャットの検索・保存操作");
    const bar = el("div");
    bar.className = "chat-tools-bar";
    disclosure.append(summary, bar);
    const label = el("label", "読み込み済みのメッセージを検索"),
      search = el("input");
    search.type = "search";
    label.append(search);
    const dayLabel = el("label", "日付"),
      day = el("input");
    day.type = "date";
    dayLabel.append(day);
    bar.append(
      label,
      dayLabel,
      button("条件をクリア・非表示を戻す", () => {
        search.value = "";
        day.value = "";
        for (const entry of entries)
          if (root.contains(entry.bubble)) {
            entry.locallyHidden = false;
            entry.bubble.hidden = false;
          }
      }),
    );
    function filter() {
      for (const entry of entries) {
        if (!root.contains(entry.bubble)) continue;
        const d = new Date(entry.item.createdAt),
          formatted = Number.isFinite(+d)
            ? new Intl.DateTimeFormat("sv-SE", {
                timeZone: "Asia/Tokyo",
              }).format(d)
            : "";
        entry.bubble.hidden =
          entry.locallyHidden ||
          !String(entry.item.message || "")
            .toLowerCase()
            .includes(search.value.toLowerCase()) ||
          (!!day.value && day.value !== formatted);
      }
    }
    search.oninput = day.onchange = filter;
    bar.append(
      button("このブラウザの保存を見る", async () => {
        const scope =
          root.id === "staffChatOverlay"
            ? "staff"
            : root.classList.contains("visitor-dm-main")
              ? "visitor"
              : "public";
        const { key } = await context(scope),
          saved = storage.get(key);
        const d = el("dialog");
        d.className = "talk-dialog chat-tools-dialog";
        const h = el("h2", "このブラウザの保存");
        h.id = "legacySavedTitle";
        d.setAttribute("aria-labelledby", h.id);
        d.append(
          h,
          el(
            "p",
            "この端末だけの保存です。元の投稿を取り消した後も残るため、不要な保存はここで削除してください。",
          ),
        );
        if (!saved.length)
          d.append(el("p", "保存したメッセージはありません。"));
        for (const m of saved) {
          const card = el("article");
          card.append(
            el("strong", m.author),
            el("p", m.body),
            button("保存を削除", () => {
              if (
                !storage.set(
                  key,
                  storage.get(key).filter((x) => x.id !== m.id),
                )
              )
                throw Error("保存を更新できませんでした。");
              card.remove();
            }),
          );
          d.append(card);
        }
        d.append(button("閉じる", () => d.close()));
        document.body.append(d);
        d.addEventListener("close", () => d.remove());
        d.showModal();
      }),
    );
    const target = root.querySelector(".chat-messages,.visitor-dm-messages");
    if (target) target.before(disclosure);
    else root.prepend(disclosure);
  }
  async function refresh() {
    for (const entry of entries)
      if (!entry.bubble.isConnected) entries.delete(entry);
    const visible = [...entries]
      .filter((e) => !e.bubble.hidden && e.bubble.getClientRects().length)
      .slice(-100);
    if (!visible.length || document.hidden) return;
    try {
      const client = window.linkBaseTalk?.client;
      if (!client) return;
      const data = await client.rpc("legacy_meta", {
        items: visible.map((e) => ({ scope: e.scope, id: e.item.id })),
      });
      for (const entry of visible) {
        const item = data.find(
          (x) => x.scope === entry.scope && x.id === entry.item.id,
        );
        entry.reactions.replaceChildren();
        for (const r of item?.reactions || []) {
          const b = button(r.emoji + " " + r.total, async () => {
            const people = await client.rpc("legacy_reaction_members", {
              scope: entry.scope,
              id: entry.item.id,
            });
            const d = el("dialog");
            d.className = "talk-dialog chat-tools-dialog";
            const h = el("h2", "リアクションした人");
            h.id = "legacyReactionPeople";
            d.setAttribute("aria-labelledby", h.id);
            d.append(h);
            for (const person of people) {
              const row = el("div");
              row.className = "talk-reaction-person";
              row.append(
                el("span", person.emoji),
                el("span", person.name + (person.mine ? "（自分）" : "")),
              );
              d.append(row);
            }
            d.append(
              button("自分のリアクションを変更", () => {
                d.close();
                entry.openMenu();
                [...entry.controls.querySelectorAll("button")]
                  .find((b) => b.textContent === "リアクション")
                  ?.click();
              }),
              button("閉じる", () => d.close()),
            );
            d.addEventListener("close", () => {
              d.remove();
              if (b.isConnected) b.focus({ preventScroll: true });
            });
            document.body.append(d);
            d.showModal();
          });
          const pill = el("span", r.emoji + " " + r.total);
          pill.className = "talk-reaction-pill";
          b.replaceChildren(pill);
          b.setAttribute(
            "aria-label",
            r.emoji +
              "、" +
              r.total +
              "件" +
              (r.mine ? "、自分も反応済み" : ""),
          );
          b.dataset.mine = String(r.mine);
          entry.reactions.append(b);
        }
      }
    } catch {
      /* The existing chat remains usable when the optional extension is unavailable. */
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      await refresh();
      if (
        [...entries].some(
          (e) => e.bubble.isConnected && e.bubble.getClientRects().length,
        )
      )
        schedule();
    }, 15000);
  }
  window.bindChatReply = function (bubble, item, ...args) {
    original(bubble, item, ...args);
    decorate(bubble, item);
  };
  window.LinkBaseChatTools = {
    decorate,
    registerOriginalMenu(card, trigger, actions) {
      if (card) originalMenus.set(card, { trigger, actions });
    },
  };
  document.addEventListener("lb-talk-session-reset", () => {
    clearTimeout(timer);
    for (const d of document.querySelectorAll(".chat-tools-dialog")) d.close();
    for (const e of entries) e.reactions.replaceChildren();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearTimeout(timer);
    else schedule();
  });
  window.addEventListener("pagehide", () => {
    clearTimeout(timer);
    entries.clear();
  });
})();
