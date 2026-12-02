/* Anchored context geometry, actual animation settings and preserved original controls. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, "../.."),
  out = process.env.UI_OUTPUT || "/tmp/context-motion";
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) => r.abort());
    let checks = 0;
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [667, 320],
      [820, 1180],
      [1440, 900],
    ])
      for (const reduced of [false, true]) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({
          reducedMotion: reduced ? "reduce" : "no-preference",
        });
        await page.setContent(
          '<main style="padding:16px;max-width:640px;margin:auto"><article class="talk-message" style="margin-top:32px;background:#18324c;color:#edf4fc;padding:12px;border-radius:14px"><div class="talk-body">待ち合わせは明日の放課後でどう？<br>いつもの場所で待っています。</div><details class="talk-context-only"><summary>…</summary><div class="talk-actions"><button type="button">返信</button><button type="button">本文をコピー</button><button type="button">このブラウザで非表示</button><button type="button" class="danger">全員への送信を取り消す</button></div></details></article><input id="replyTarget" aria-label="返信入力"></main>',
        );
        await page.addStyleTag({ path: path.join(root, "talk.css") });
        await page.addScriptTag({ path: path.join(root, "talk.js") });
        await page.evaluate(() => {
          window.events = [];
          window.originalReply = document.querySelector("button");
          originalReply.onclick = () => {
            events.push("reply");
            document.getElementById("replyTarget").focus();
          };
          bindLinkBaseTalkMenu(
            document.querySelector("article"),
            document.querySelector("details"),
            null,
            { onReact: async (emoji) => events.push(emoji) },
          );
        });
        const card = page.locator("article");
        await card.dispatchEvent("pointerdown", {
          pointerType: "touch",
          isPrimary: true,
          clientX: 30,
          clientY: 70,
        });
        await page.waitForTimeout(170);
        assert.equal(
          await card.evaluate((e) =>
            e.classList.contains("lb-message-pressing"),
          ),
          true,
        );
        if (!reduced)
          assert.notEqual(
            await card.evaluate((e) => getComputedStyle(e).transform),
            "none",
          );
        await card.dispatchEvent("pointermove", {
          pointerType: "touch",
          clientX: 30,
          clientY: 110,
        });
        await page.waitForTimeout(350);
        assert.equal(
          await page.locator("#lbMessageContext").count(),
          0,
          "scroll cancels hold",
        );
        checks++;
        await card.dispatchEvent("pointerdown", {
          pointerType: "touch",
          isPrimary: true,
          clientX: 30,
          clientY: 70,
        });
        await page.waitForTimeout(485);
        await page.waitForSelector("#lbMessageContext");
        const motionTiming = await page
          .locator("#lbMessageContext")
          .evaluate((e) =>
            e
              .getAnimations({ subtree: true })
              .map((a) => a.effect.getTiming().duration),
          );
        await page.waitForTimeout(240);
        const state = await page.locator("#lbMessageContext").evaluate((e) => {
          const panel = e
              .querySelector(".lb-context-panel")
              .getBoundingClientRect(),
            preview = e
              .querySelector(".lb-context-preview")
              .getBoundingClientRect();
          return {
            panel: panel.toJSON(),
            preview: preview.toJSON(),
            animations: e
              .getAnimations({ subtree: true })
              .map((a) => a.effect.getTiming().duration),
            width: innerWidth,
            height: innerHeight,
          };
        });
        assert.ok(
          state.panel.left >= 10 &&
            state.panel.right <= width - 10 &&
            state.panel.top >= 10 &&
            state.panel.bottom <= height - 10,
          JSON.stringify(state),
        );
        assert.ok(state.panel.top >= state.preview.bottom + 7);
        assert.equal(await page.locator(".lb-context-emoji").count(), 6);
        if (reduced) assert.ok(motionTiming.every((ms) => ms === 0));
        else assert.ok(motionTiming.some((ms) => ms >= 150 && ms <= 220));
        checks += 3;
        await page.keyboard.press("Escape");
        await page.waitForFunction(
          () => !document.querySelector("#lbMessageContext"),
        );
        assert.equal(
          await page.evaluate(
            () => document.querySelector("details button") === originalReply,
          ),
          true,
        );
        assert.equal(
          await card.evaluate((e) =>
            e.classList.contains("lb-message-selected"),
          ),
          false,
        );
        checks++;
        await card.focus();
        await page.keyboard.press("Shift+F10");
        await page.waitForSelector("#lbMessageContext");
        assert.equal(
          await page.locator("#lbMessageContext").getAttribute("data-keyboard"),
          "true",
        );
        await page.getByRole("button", { name: "返信", exact: true }).click();
        await page.waitForFunction(
          () => !document.querySelector("#lbMessageContext"),
        );
        assert.deepEqual(await page.evaluate(() => events), ["reply"]);
        assert.equal(
          await page.evaluate(() => document.activeElement.id),
          "replyTarget",
          "reply keeps composer focus after dismissal",
        );
        checks++;
        await card.dispatchEvent("contextmenu", { button: 2 });
        await page.waitForSelector("#lbMessageContext");
        await page
          .getByRole("button", { name: "👍でリアクション", exact: true })
          .click();
        await page.waitForFunction(
          () => !document.querySelector("#lbMessageContext"),
        );
        assert.deepEqual(await page.evaluate(() => events), ["reply", "👍"]);
        checks++;
        await card.dispatchEvent("contextmenu", { button: 2 });
        await page.waitForSelector("#lbMessageContext");
        await page.setViewportSize({
          width: Math.max(320, width - 50),
          height,
        });
        await page.waitForTimeout(80);
        assert.ok(
          await page
            .locator(".lb-context-panel")
            .evaluate(
              (e) => e.getBoundingClientRect().right <= innerWidth - 10,
            ),
        );
        await page.keyboard.press("Escape");
        await page.waitForFunction(
          () => !document.querySelector("#lbMessageContext"),
        );
        checks++;
      }
    assert.deepEqual(errors, []);
    console.log(
      "PASS " +
        checks +
        " anchored context/motion checks across 5 viewports and reduced-motion states",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
