/* Execute actual page scripts. Only GAS/network responses are local fixtures. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ["--no-sandbox"],
  });
  try {
    for (const spec of [
      { page: "index.html" },
      { page: "index.html", fail: "broadcasts.js" },
      { page: "index.html", permanent: "broadcasts.js" },
      { page: "index.html", fail: "startup-features.js" },
      { page: "admin.html", fail: "broadcasts.js" },
    ]) {
      const p = await browser.newPage();
      const errors = [],
        requests = [],
        attempts = new Map();
      let failPermanent = !!spec.permanent;
      p.on("pageerror", (e) => errors.push(e.message));
      await p.exposeFunction("recordRpc", (method) => requests.push(method));
      await p.addInitScript(() =>
        window.addEventListener("message", (e) => {
          if (e.data?.type === "test-rpc") {
            (window.__startupRpc ||= []).push(e.data.method);
            window.recordRpc(e.data.method);
          }
        }),
      );
      await p.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === "script.google.com" && url.searchParams.get('mode') === 'emojiBroadcast') {
          const callback = url.searchParams.get('callback');
          if (!/^linkBaseEmojiBroadcast_[a-zA-Z0-9_]+$/.test(callback || '')) return route.abort();
          return route.fulfill({contentType:'text/javascript', body:callback + '({enabled:false,emoji:"",target:"non-chat"});'});
        }
        if (url.hostname === "script.google.com")
          return route.fulfill({
            contentType: "text/html;charset=utf-8",
            body: `<script>addEventListener('message',e=>{const d=e.data;if(d?.type!=='DAILY_CORE_REQUEST')return;parent.postMessage({type:'test-rpc',method:d.method},'*');if(d.method==='getLinks'&&d.args[0]&&!window.failedRead){window.failedRead=true;parent.postMessage({type:'DAILY_CORE_RESPONSE',id:d.id,ok:false,error:'通信エラー'},'*');return;}const result=d.method==='authenticateVisitor'?{token:'a'.repeat(72),expiresIn:1800,browserId:d.args[1],profile:{school:'Test School',filter:'I-FILTER'},termsStatus:{required:false}}:d.method==='getLinks'?{links:[{id:'startup-link',title:'起動検証リンク',url:'https://example.com/',category:'',visibleToVisitors:true}],blockedLinkIds:[]}:d.method==='checkViewerSession'?{ok:true,banned:false}:d.method==='getChatRealtimeSession'?{enabled:false}:{};parent.postMessage({type:'DAILY_CORE_RESPONSE',id:d.id,ok:true,result},'*');});setTimeout(()=>parent.postMessage({type:'DAILY_CORE_BRIDGE_READY'},'*'),20);</script>`,
          });
        if (url.hostname !== "startup.test") return route.abort();
        const file = url.pathname.slice(1),
          n = (attempts.get(file) || 0) + 1;
        attempts.set(file, n);
        if (
          (file === spec.permanent && failPermanent) ||
          (file === spec.fail && n === 1)
        )
          return route.abort();
        const full = path.resolve(root, file);
        if (!full.startsWith(root + path.sep)) return route.abort();
        try {
          return route.fulfill({
            body: fs.readFileSync(full),
            contentType:
              {
                ".html": "text/html",
                ".js": "text/javascript",
                ".css": "text/css",
                ".svg": "image/svg+xml",
                ".png": "image/png",
              }[path.extname(file)] || "application/octet-stream",
          });
        } catch {
          return route.fulfill({ status: 404, body: "" });
        }
      });
      await p.goto("https://startup.test/" + spec.page);
      await p.waitForTimeout(400);
      assert.deepEqual(errors, [], JSON.stringify(spec));
      if (spec.page === "index.html") {
        await p.waitForFunction(
          () => !document.querySelector("#loginButton").disabled,
        );
        await p.waitForFunction(() =>
          window.__startupRpc?.includes("checkViewerSession"),
        );
        assert.ok(
          requests.includes("checkViewerSession"),
          "initial session check still runs " + JSON.stringify(spec),
        );
        assert.equal(await p.locator("#sitePassword").isVisible(), true);
      }
      if (spec.fail && spec.fail !== "startup-features.js") {
        await p.waitForFunction(() =>
          LinkBaseStartup.status().every((t) => t.state === "ready"),
        );
        assert.equal(attempts.get(spec.fail), 2, "one bounded recovery load");
      }
      if (spec.permanent) {
        assert.equal(
          await p.evaluate(
            () =>
              LinkBaseStartup.status().find((t) => t.name === "broadcasts").state,
          ),
          "waiting",
        );
        assert.equal(attempts.get(spec.permanent), 2);
        await p.waitForTimeout(200);
        assert.equal(attempts.get(spec.permanent), 2, "no busy retry loop");
        failPermanent = false;
        await p.evaluate(() => {
          dispatchEvent(new Event("online"));
          dispatchEvent(new Event("online"));
        });
        await p.waitForFunction(
          () =>
            LinkBaseStartup.status().find((t) => t.name === "broadcasts").state ===
            "ready",
        );
        assert.equal(
          attempts.get(spec.permanent),
          3,
          "one recovery after reconnect",
        );
        assert.equal(await p.evaluate(()=>LinkBaseStartup.status().filter(t=>t.name==="broadcasts"&&t.state==="ready").length),1,"one recovered broadcasts task");
      }
      // Music is lazy and belongs to the current right sidebar, even when optional scripts fail.
      assert.equal(await p.locator("#lbRightSiteFrameHost iframe").count(),0,"no music iframe before authorization and explicit open");
      if (spec.page === "index.html") {
        await p.locator("#sitePassword").fill("fixture-password");
        await p.locator("#loginForm").evaluate((form) => form.requestSubmit());
        await p.waitForFunction(
          () =>
            !document
              .querySelector("#linksPanel")
              .classList.contains("hidden") &&
            document.querySelector("#list").getAttribute("aria-busy") ===
              "false",
        );
        assert.equal(await p.frames().find(f=>f.url().startsWith('https://script.google.com/')&&f.url().includes('mode=bridge')).evaluate(()=>window.failedRead),true,'first authenticated link read failed');
        await p.locator("#search").fill("起動検証リンク");
        await p
          .waitForSelector('[data-link-id="startup-link"]', { timeout: 3000 })
          .catch(async (error) => {
            console.log({
              spec,
              errors,
              requests,
              html: await p.locator("#list").innerHTML(),
              status: await p
                .locator("#loginError,#loadStatus")
                .allTextContents(),
            });
            throw error;
          });
        assert.equal(
          requests.filter((m) => m === "authenticateVisitor").length,
          1,
          "one authentication request",
        );
        await p.locator("#visitorMusicTab").evaluate(e=>e.click());
        await p.waitForSelector("#lbRightSiteFrameHost iframe");
        const before=await p.locator("#lbRightSiteFrameHost iframe").elementHandle();
        await p.locator("#lbRightSiteToggle").evaluate(e=>e.click());
        await p.locator("#visitorMusicTab").evaluate(e=>e.click());
        assert.equal(await p.locator("#lbRightSiteFrameHost iframe").count(),1,"one music iframe");
        assert.equal(await before.evaluate(e=>e===document.querySelector("#lbRightSiteFrameHost iframe")),true,"reopening preserves player");
        await before.dispose();
        assert.deepEqual(errors, [], JSON.stringify(spec));
      }
      console.log("PASS startup", JSON.stringify(spec));
      await p.close();
    }
    // The shared coordinator must wait for a pending dependency, replay one requested open and never repeat initialization.
    const p = await browser.newPage();
    let resolveDependency;
    const dependencyReady = new Promise(
      (resolve) => (resolveDependency = resolve),
    );
    await p.route("https://coordinator.test/**", async (route) => {
      if (new URL(route.request().url()).pathname === "/dep.js") {
        await dependencyReady;
        return route.fulfill({
          contentType: "text/javascript",
          body: "window.pendingFeature=true;",
        });
      }
      return route.fulfill({
        contentType: "text/html",
        body: '<button id="visitorMusicTab">曲</button>',
      });
    });
    await p.goto("https://coordinator.test/");
    await p.addScriptTag({ path: path.join(root, "startup-features.js") });
    await p.evaluate(() => {
      window.started = 0;
      window.opened = 0;
      const button = document.querySelector("button");
      LinkBaseStartup.run(
        "music",
        () => {
          started++;
          button.onclick = () => opened++;
        },
        [{ src: "./dep.js", available: () => window.pendingFeature === true }],
      );
    });
    await p.locator("button").click();
    await p.locator("button").click();
    resolveDependency();
    await p.waitForFunction(() => window.opened === 1);
    assert.equal(await p.evaluate(() => started), 1);
    await p.evaluate(() => {
      LinkBaseStartup.run("music", () => started++);
      dispatchEvent(new Event("online"));
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    assert.equal(await p.evaluate(() => started), 1);
    await p.evaluate(() => {
      window.partial = 0;
      window.healthy = 0;
      LinkBaseStartup.run("broken", () => {
        partial++;
        throw Error("fixture failure");
      });
      LinkBaseStartup.run("healthy", () => healthy++);
    });
    await p.waitForFunction(
      () =>
        LinkBaseStartup.status().find((t) => t.name === "broken")?.state ===
        "failed",
    );
    await p.evaluate(() => dispatchEvent(new Event("online")));
    assert.equal(await p.evaluate(() => partial), 1);
    assert.equal(await p.evaluate(() => healthy), 1);
    await p.close();
    console.log(
      "PASS optional failures cannot stop startup; recovered features initialize once",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
