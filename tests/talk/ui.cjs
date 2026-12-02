/* Real renderer + local participant fixtures, with all external traffic blocked. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, "../.."),
  output = process.env.UI_OUTPUT || "/tmp/talk-ui";
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", async (r) => {
      const u = new URL(r.request().url());
      if (u.hostname !== "talk.test") return r.abort();
      const f = path.resolve(root, u.pathname.slice(1));
      if (!f.startsWith(root + "/")) return r.abort();
      try {
        let body = fs.readFileSync(f);
        const ext = path.extname(f);
        if (ext === ".html")
          body = body
            .toString()
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
        await r.fulfill({
          body,
          contentType:
            {
              ".html": "text/html",
              ".css": "text/css",
              ".js": "text/javascript",
              ".svg": "image/svg+xml",
              ".png": "image/png",
            }[ext] || "application/octet-stream",
        });
      } catch {
        await r.fulfill({ status: 404, body: "" });
      }
    });
    const results = [];
    for (const admin of process.env.TALK_SMOKE ? [false] : [false, true])
      for (const width of process.env.TALK_SMOKE
        ? [390]
        : [320, 390, 820, 1440])
        for (const theme of process.env.TALK_SMOKE
          ? [process.env.TALK_THEME || "night"]
          : ["standard", "night", "glass"]) {
          console.log("checking", admin, width, theme);
          await p.setViewportSize({ width, height: 900 });
          await p.goto(
            "https://talk.test/" + (admin ? "admin.html" : "index.html"),
          );
          await p.evaluate(
            ({ theme }) => {
              document.getElementById("authGate")?.remove();
              document.body.classList.remove("auth-locked");
              document.getElementById("loginPanel")?.classList.add("hidden");
              document.getElementById("linksPanel")?.classList.remove("hidden");
              document.body.classList.toggle("night-mode", theme === "night");
              document.documentElement.dataset.lbDisplay =
                theme === "glass" ? "luxury" : "standard";
              document.body.classList.toggle(
                "lb-glass-active",
                theme === "glass",
              );
              document.documentElement.classList.toggle(
                "lb-glass-active",
                theme === "glass",
              );
            },
            { theme },
          );
          for (const file of ["visitor-main-panels.js", "talk.js"])
            await p.addScriptTag({ path: path.join(root, file) });
          await p.evaluate(
            ({ admin }) => {
              const actor = "v-test-browser",
                room = "00000000-0000-4000-8000-000000000001";
              window.calls = [];
              window.testMessages = [
                {
                  id: "00000000-0000-4000-8000-000000000002",
                  seq: 1,
                  actor: "other",
                  author: "参加者",
                  body: "<script>window.bad=true</script> サイトの相談 https://example.com",
                  kind: "message",
                  payload: {},
                  reactions: [{ emoji: "👍", total: 1, mine: false }],
                  votes: [],
                  rsvps: [],
                  read_count: 1,
                  created_at: new Date().toISOString(),
                  own: false,
                },
                {
                  id: "00000000-0000-4000-8000-000000000003",
                  seq: 2,
                  actor,
                  author: "自分",
                  body: "予定の相談",
                  kind: "poll",
                  payload: {
                    question: "集まる日",
                    options: ["月曜日", "火曜日"],
                    multiple: true,
                    anonymous: true,
                  },
                  reactions: [],
                  votes: [],
                  rsvps: [],
                  read_count: 1,
                  created_at: new Date().toISOString(),
                  own: true,
                },
              ];
              window.createLinkBaseTalkClient = () => ({
                reset() {},
                release() {},
                async rpc(op, p = {}) {
                  window.calls.push([op, p]);
                  if (op === "reaction_members")
                    return [{ emoji: "👍", name: "参加者", mine: false }];
                  if (op === "rooms")
                    return {
                      actor,
                      rooms: [
                        {
                          id: room,
                          name: "開発メンバー",
                          kind: "group",
                          owner: actor,
                          member_count: 2,
                          nickname: "自分",
                          unread: 0,
                        },
                      ],
                    };
                  if (op === "read")
                    return {
                      actor,
                      room: { id: room, name: "開発メンバー", owner: actor },
                      members: [
                        { actor, name: "自分", owner: true },
                        { actor: "other", name: "参加者" },
                      ],
                      messages: window.testMessages.filter(
                        (m) => !p.q || m.body.includes(p.q),
                      ),
                      before: null,
                    };
                  if (op === "send") {
                    window.testMessages.push({
                      id: p.id,
                      seq: 3,
                      body: p.body || "",
                      kind: p.kind || "message",
                      payload: p.data || {},
                      own: true,
                      author: "自分",
                      actor,
                      reactions: [],
                      votes: [],
                      rsvps: [],
                      created_at: new Date().toISOString(),
                    });
                  }
                  if (op === "invite") return { invite: "a".repeat(72) };
                  return { ok: true };
                },
              });
              const mount = admin
                ? (panel, title) => {
                    panel.hidden = true;
                    document.querySelector(".finder-content").append(panel);
                    Object.defineProperty(panel, "open", {
                      get: () => !panel.hidden,
                    });
                    panel.showModal = () => {
                      document.querySelector(".workspace").hidden = true;
                      panel.hidden = false;
                    };
                    panel.close = () => {
                      panel.hidden = true;
                    };
                  }
                : undefined;
              window.testTalk = window.setupLinkBaseTalk({
                admin,
                mountPanel: mount,
                getToken: () => (window.loggedOut ? "" : "token"),
                issueSession: () => {},
              });
            },
            { admin },
          );
          assert.equal(
            await p.evaluate(() => calls.length),
            0,
            "no cold-start request",
          );
          await p.evaluate(() => testTalk.open());
          await p.locator(".talk-room-item").click();
          await p.waitForSelector(".talk-composer");
          assert.equal(
            await p
              .getByRole("button", { name: "添付", exact: true })
              .isVisible(),
            false,
          );
          assert.equal(await p.locator(".talk-search").isVisible(), false);
          await p.getByLabel("メッセージ作成の操作", { exact: true }).click();
          assert.equal(
            await p
              .getByRole("button", { name: "添付", exact: true })
              .isVisible(),
            true,
          );
          await p.keyboard.press("Escape");
          await p.waitForFunction(
            () => !document.querySelector(".lb-message-context"),
          );
          assert.equal(
            await p
              .getByLabel("メッセージ作成の操作", { exact: true })
              .evaluate((e) => e === document.activeElement),
            true,
          );
          if (process.env.TALK_SMOKE) {
            await p.getByLabel("トークの操作", { exact: true }).click();
            await p
              .getByRole("button", { name: "トーク一覧", exact: true })
              .click();
            assert.equal(await p.locator(".talk-top").isVisible(), true);
            await p.locator(".talk-room-item").click();
            await p.waitForSelector(".talk-composer");
          }
          assert.equal(
            await p.evaluate(() => window.bad),
            undefined,
            "message text cannot execute HTML",
          );
          const reactionSize = await p
            .locator(".talk-reaction-pill")
            .first()
            .evaluate((e) => ({
              height: e.getBoundingClientRect().height,
              font: parseFloat(getComputedStyle(e).fontSize),
              target: e.parentElement.getBoundingClientRect().height,
              targetBackground: getComputedStyle(e.parentElement)
                .backgroundColor,
            }));
          assert.equal(reactionSize.targetBackground, "rgba(0, 0, 0, 0)");
          assert.ok(
            reactionSize.height <= 28 &&
              reactionSize.font <= 14 &&
              reactionSize.target >= 40,
            JSON.stringify(reactionSize),
          );
          if (width === 390 && !admin && theme === "night")
            await p.screenshot({
              path: path.join(output, "compact-talk-night390.png"),
              fullPage: true,
            });
          await p.locator(".talk-reactions button").first().click();
          await p
            .getByRole("dialog", {
              name: "リアクションしたメンバー",
              exact: true,
            })
            .waitFor();
          await p.waitForFunction(() =>
            document.querySelector(".talk-reaction-person"),
          );
          assert.equal(
            await p.evaluate(
              () => calls.filter(([op]) => op === "react").length,
            ),
            0,
            "badge must not change a reaction",
          );
          await p
            .getByRole("button", { name: "閉じる", exact: true })
            .last()
            .click();
          assert.equal(
            await p.locator(".talk-message details>summary:visible").count(),
            0,
          );
          const card = p.locator(".talk-message").first();
          await card.dispatchEvent("pointerdown", {
            pointerType: "touch",
            isPrimary: true,
            clientX: 10,
            clientY: 10,
          });
          await card.dispatchEvent("pointercancel");
          await p.waitForTimeout(510);
          assert.equal(
            await p.locator(".talk-context-dialog[open]").count(),
            0,
            "cancelled hold",
          );
          await card.dispatchEvent("contextmenu", { button: 2 });
          assert.equal(
            await p.locator(".talk-context-dialog[open]").count(),
            1,
          );
          await p.keyboard.press("Escape");
          await p.waitForFunction(
            () => !document.querySelector(".lb-message-context"),
          );
          await card.dispatchEvent("pointerdown", {
            pointerType: "touch",
            isPrimary: true,
            clientX: 10,
            clientY: 10,
          });
          await p.waitForTimeout(530);
          assert.equal(
            await p.locator(".talk-context-dialog[open]").count(),
            1,
            "touch hold opens actions",
          );
          await card.dispatchEvent("pointerup");
          await p.keyboard.press("Escape");
          await p.waitForFunction(
            () => !document.querySelector(".lb-message-context"),
          );
          const position = await p.evaluate(() => {
            const title = document
                .querySelector(".talk-room-heading h3")
                .getBoundingClientRect(),
              more = document
                .querySelector(".talk-room-heading summary")
                .getBoundingClientRect(),
              input = document
                .querySelector(".talk-composer textarea")
                .getBoundingClientRect(),
              attach = document
                .querySelector(".talk-composer-actions summary")
                .getBoundingClientRect();
            return {
              title: title.toJSON(),
              more: more.toJSON(),
              input: input.toJSON(),
              attach: attach.toJSON(),
            };
          });
          assert.ok(
            position.more.x >= position.title.right - 1,
            "room ellipsis follows title",
          );
          assert.ok(
            position.attach.right <= position.input.x + 1,
            "compose ellipsis sits left of input",
          );
          await card.dispatchEvent("contextmenu", { button: 2 });
          await p.waitForTimeout(240);
          const surface = await p.locator("#lbMessageContext").evaluate((e) => {
            const r = e
                .querySelector(".lb-context-panel")
                .getBoundingClientRect(),
              v = e
                .querySelector(".lb-context-preview")
                .getBoundingClientRect();
            return {
              actionFont: getComputedStyle(
                e.querySelector(".lb-context-action"),
              ).fontSize,
              actionBackground: getComputedStyle(
                e.querySelector(".lb-context-action"),
              ).backgroundColor,
              emojiFont: getComputedStyle(e.querySelector(".lb-context-emoji"))
                .fontSize,
              panel: r.toJSON(),
              preview: v.toJSON(),
              w: innerWidth,
              h: innerHeight,
              animation: e
                .getAnimations({ subtree: true })
                .map((a) => a.effect.getTiming().duration),
            };
          });
          assert.equal(surface.actionFont, "11px");
          assert.equal(surface.actionBackground, "rgba(0, 0, 0, 0)");
          assert.equal(surface.emojiFont, "24px");
          if (width === 390 && !admin && process.env.AXE_CORE_PATH) {
            await p.addScriptTag({ path: process.env.AXE_CORE_PATH });
            const contextAudit = await p.evaluate(() =>
              axe.run(document.querySelector("#lbMessageContext"), {
                runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
              }),
            );
            assert.deepEqual(
              contextAudit.violations.map((v) => ({
                id: v.id,
                nodes: v.nodes.map((n) => n.html),
              })),
              [],
            );
          }
          assert.ok(
            surface.panel.left >= 10 &&
              surface.panel.right <= surface.w - 10 &&
              surface.panel.top >= 10 &&
              surface.panel.bottom <= surface.h - 10,
            JSON.stringify(surface),
          );
          assert.ok(
            surface.panel.top >= surface.preview.bottom + 7,
            "actions follow selected bubble",
          );
          if (width === 390 && !admin && theme === "night")
            await p.screenshot({
              path: path.join(output, "anchored-context-night390.png"),
            });
          await p.keyboard.press("Escape");
          await p.waitForFunction(
            () => !document.querySelector(".lb-message-context"),
          );
          const geometry = await p.locator(".lb-talk").evaluate((e) => ({
            scroll: e.scrollWidth,
            width: e.clientWidth,
            body: document.documentElement.scrollWidth,
            viewport: innerWidth,
          }));
          assert.ok(
            geometry.scroll <= geometry.width + 2,
            JSON.stringify({ admin, width, theme, geometry }),
          );
          assert.ok(
            geometry.body <= width + 2,
            JSON.stringify({ admin, width, theme, geometry }),
          );
          await p.getByLabel("トークの操作", { exact: true }).click();
          await p.locator(".talk-search input[type=search]").fill("不存在");
          await p.waitForTimeout(430);
          assert.ok(
            (await p.locator(".talk-messages").textContent()).includes(
              "条件に一致",
            ),
          );
          await p
            .getByRole("button", { name: "条件をクリア", exact: true })
            .click();
          await p.waitForSelector(".talk-message");
          await p.getByLabel("メッセージ作成の操作", { exact: true }).click();
          await p
            .getByRole("button", { name: "共有を作成", exact: true })
            .click();
          await p.getByRole("button", { name: "ノート", exact: true }).click();
          await p.getByLabel("題名", { exact: true }).fill("ノート");
          await p.getByLabel("本文", { exact: true }).fill("本文");
          if (process.env.AXE_CORE_PATH) {
            await p.addScriptTag({ path: process.env.AXE_CORE_PATH });
            const audit = await p.evaluate(() =>
              axe.run(document.querySelector(".talk-dialog"), {
                runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
              }),
            );
            if (audit.violations.length) {
              await p.screenshot({
                path: path.join(output, "audit-failure.png"),
              });
              console.log(
                await p
                  .locator(".talk-dialog")
                  .last()
                  .evaluate((e) => ({
                    bg: getComputedStyle(e).backgroundColor,
                    fg: getComputedStyle(e).color,
                    h: getComputedStyle(e.querySelector("h2")).color,
                  })),
              );
            }
            assert.deepEqual(
              audit.violations.map((x) => x.id),
              [],
              JSON.stringify(
                audit.violations.map((x) => ({
                  id: x.id,
                  nodes: x.nodes.map((n) => n.html),
                })),
              ),
            );
          }
          await p
            .getByRole("button", { name: "閉じる", exact: true })
            .last()
            .click();
          const composer = p.locator(".talk-composer textarea");
          await composer.fill("送信テスト");
          await p.locator(".talk-composer button[type=submit]").click();
          await p.waitForFunction(
            () =>
              document.querySelector(".talk-composer textarea").value === "",
          );
          assert.ok(
            await p.evaluate(() =>
              calls.some(([op, p]) => op === "send" && p.body === "送信テスト"),
            ),
          );
          await composer.fill("残る下書き");
          await p.evaluate(() => testTalk.panel.close());
          await p.evaluate(() => testTalk.open());
          await p.waitForFunction(
            () =>
              document.querySelector(".talk-composer textarea")?.value ===
              "残る下書き",
          );
          if (width === 390 && !admin && theme === "night")
            await p.screenshot({
              path: path.join(output, "talk-night-390.png"),
              fullPage: true,
            });
          results.push({ admin, width, theme, geometry });
        }
    await p.goto("https://talk.test/index.html");
    await p.evaluate(() => {
      document.body.innerHTML =
        '<main><section id="chatOverlay"><div class="chat-messages"></div></section></main>';
      window.legacyCalls = [];
      window.linkBaseTalk = {
        client: {
          async rpc(op, payload) {
            legacyCalls.push([op, payload]);
            if (op === "identity") return { actor: "test-legacy" };
            if (op === "legacy_meta") return [];
            return { ok: true };
          },
        },
      };
    });
    for (const file of ["talk.js", "chat-reply.js", "chat-tools.js"])
      await p.addScriptTag({ path: path.join(root, file) });
    await p.evaluate(() => {
      const holder = document.querySelector(".chat-messages");
      for (const item of [
        {
          id: "first",
          message: "相談の本文",
          createdAt: "2026-12-01T03:00:00Z",
          author: "参加者",
        },
        {
          id: "second",
          message: "別の本文",
          createdAt: "2026-12-02T03:00:00Z",
          author: "管理者",
        },
      ]) {
        const bubble = document.createElement("article");
        bubble.className = "chat-message";
        bubble.textContent = item.message;
        window.bindChatReply(bubble, item, { select() {} }, true);
        holder.append(bubble);
      }
    });
    await p.getByLabel("チャットの検索・保存操作", { exact: true }).click();
    await p.waitForSelector(".chat-tools-bar");
    await p.getByLabel("読み込み済みのメッセージを検索").fill("相談");
    assert.equal(await p.locator("article:visible").count(), 1);
    await p.getByRole("button", { name: "条件をクリア・非表示を戻す" }).click();
    assert.equal(await p.locator("article:visible").count(), 2);
    await p
      .locator(".chat-message")
      .first()
      .dispatchEvent("contextmenu", { button: 2 });
    await p
      .getByRole("button", { name: "このブラウザに保存", exact: true })
      .first()
      .click();
    await p.waitForFunction(() =>
      document
        .querySelector(".chat-tools-status")
        .textContent.includes("保存しました"),
    );
    await p.getByRole("button", { name: "このブラウザの保存を見る" }).click();
    assert.equal(
      await p
        .getByRole("dialog", { name: "このブラウザの保存", exact: true })
        .count(),
      1,
    );
    await p.evaluate(() =>
      document.dispatchEvent(new Event("lb-talk-session-reset")),
    );
    await p.waitForFunction(
      () => !document.querySelector(".chat-tools-dialog"),
    );
    await p
      .locator(".chat-message")
      .first()
      .dispatchEvent("contextmenu", { button: 2 });
    await p
      .getByRole("button", { name: "リアクション", exact: true })
      .first()
      .click();
    await p.getByRole("button", { name: "👍", exact: true }).click();
    assert.ok(
      await p.evaluate(() =>
        legacyCalls.some(
          ([op, p]) =>
            op === "legacy_react" &&
            p.scope === "public" &&
            p.id === "first" &&
            p.emoji === "👍",
        ),
      ),
    );
    await p.evaluate(() => {
      const card = document.createElement("article");
      card.className = "staff-message";
      const bubble = document.createElement("div");
      bubble.textContent = "元のメニュー確認";
      card.append(bubble);
      const trigger = document.createElement("button");
      trigger.className = "staff-message-more";
      trigger.textContent = "…";
      trigger.setAttribute("aria-expanded", "false");
      card.append(trigger);
      const actions = document.createElement("div");
      actions.className = "staff-message-actions";
      const remove = document.createElement("button");
      remove.textContent = "元の削除";
      remove.onclick = () => (window.originalDeleteRan = true);
      actions.append(remove);
      trigger.onclick = () => {
        const open = trigger.getAttribute("aria-expanded") === "true";
        trigger.setAttribute("aria-expanded", String(!open));
        if (open) actions.remove();
        else document.body.append(actions);
      };
      document.querySelector("#chatOverlay .chat-messages").append(card);
      LinkBaseChatTools.registerOriginalMenu(card, trigger, actions);
      bindChatReply(
        bubble,
        { id: "original", message: "本文", createdAt: "2026-12-02" },
        { select() {} },
        true,
      );
    });
    await p.locator(".staff-message-more").click();
    assert.equal(
      await p
        .locator(".lb-context-actions")
        .getByRole("button", { name: "このブラウザに保存", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await p.locator(".staff-message details").count(),
      0,
      "reuse original menu without adding another",
    );
    await p.getByRole("button", { name: "元の削除", exact: true }).click();
    assert.equal(await p.evaluate(() => window.originalDeleteRan), true);
    await p.waitForFunction(
      () => !document.querySelector(".lb-message-context"),
    );
    await p
      .locator(".staff-message")
      .dispatchEvent("contextmenu", { button: 2 });
    assert.equal(
      await p.locator(".staff-message-more").getAttribute("aria-expanded"),
      "true",
    );
    for (const own of [false, true])
      for (const quoted of [false, true]) {
        await p.setViewportSize({ width: 390, height: 844 });
        await p.evaluate(
          ({ own, quoted }) => {
            const panel = document.createElement("section");
            panel.className = "visitor-dm visitor-dm-main";
            panel.id = "privatePositionFixture";
            panel.style.cssText = "display:block;width:340px;margin:16px";
            const card = document.createElement("article");
            card.className = "visitor-dm-message" + (own ? " own" : "");
            if (quoted) {
              const q = document.createElement("blockquote");
              q.className = "visitor-dm-quote";
              q.textContent = "返信先の長い文章を表示します。";
              card.append(q);
            }
            const body = document.createElement("div");
            body.className = "visitor-dm-body";
            body.textContent = "長いメッセージで確認します。".repeat(6);
            const time = document.createElement("time");
            time.textContent = "12:30";
            const more = document.createElement("details");
            more.className = "visitor-dm-actions";
            const summary = document.createElement("summary");
            summary.textContent = "…";
            more.append(summary);
            card.append(body, time, more);
            panel.append(card);
            document.body.append(panel);
          },
          { own, quoted },
        );
        const geometry = await p
          .locator("#privatePositionFixture")
          .evaluate((e) => {
            const b = e
                .querySelector(".visitor-dm-body")
                .getBoundingClientRect(),
              t = e.querySelector("summary").getBoundingClientRect();
            return { bubble: b.toJSON(), trigger: t.toJSON() };
          });
        assert.ok(
          Math.abs(
            geometry.trigger.y +
              geometry.trigger.height / 2 -
              geometry.bubble.y -
              geometry.bubble.height / 2,
          ) < 2,
          "private ellipsis centered beside bubble",
        );
        assert.ok(
          own
            ? geometry.trigger.right <= geometry.bubble.left
            : geometry.trigger.left >= geometry.bubble.right,
          "private ellipsis has a separate side slot",
        );
        await p.locator("#privatePositionFixture").evaluate((e) => e.remove());
      }
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(output, "talk-ui.json"),
      JSON.stringify(results, null, 2),
    );
    console.log(
      `PASS ${results.length} user/admin viewport and theme states, search, safe text, drafts, send, labeled dialogs and legacy search/save/reaction/session cleanup`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
