const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
(async () => {
  const handlers = {},
    entries = new Map(),
    trace = [], fetchOptions = [],
    key = (r) => (typeof r === "string" ? r : r.url);
  let next = new Response("window.ready=true", {
      headers: { "content-type": "application/javascript" },
    }),
    networkCalls = 0;
  const context = {
    URL,
    Request,
    Response,
    Set,
    Promise,
    self: {
      location: { origin: "https://app.test", href: "https://app.test/sw.js" },
      registration: { scope: "https://app.test/" },
      addEventListener: (n, f) => (handlers[n] = f),
    },
    caches: {
      open: async () => ({
        match: async (r) => entries.get(key(r)),
        put: async (r, v) => entries.set(key(r), v),
        delete: async (r) => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          trace.push("delete");
          return entries.delete(key(r));
        },
      }),
    },
    fetch: async (_request, options) => {
      trace.push("network");
      fetchOptions.push(options);
      networkCalls++;
      return next.clone();
    },
  };
  vm.runInNewContext(
    fs.readFileSync(require("node:path").join(__dirname, "../sw.js"), "utf8"),
    context,
  );
  async function request(url, mode) {
    let response;
    const work = [];
    handlers.fetch({
      request: { url, method: "GET", mode },
      respondWith: (p) => (response = p),
      waitUntil: (p) => work.push(p),
    });
    const result = await response;
    await Promise.all(work);
    return result;
  }
  const js = "https://app.test/bgm.js?v=fixture";
  entries.set(
    js,
    new Response("<html>proxy error</html>", {
      headers: { "content-type": "text/html" },
    }),
  );
  const recovered = await request(js);
  assert.equal(await recovered.text(), "window.ready=true");
  assert.deepEqual(
    trace,
    ["delete", "network"],
    "bad cache is deleted before replacing it",
  );
  assert.ok(entries.get(js).headers.get("content-type").includes("javascript"));
  trace.length = 0;
  await request(js);
  assert.equal(trace.length, 0, "versioned healthy JS stays cached");
  const css = "https://app.test/style.css?v=fixture";
  next = new Response("<html>blocked</html>", {
    headers: { "content-type": "text/html" },
  });
  await request(css);
  assert.equal(entries.has(css), false, "HTML must not be cached as CSS");
  const module = "https://app.test/player.mjs?v=fixture";
  await request(module);
  assert.equal(
    entries.has(module),
    false,
    "HTML must not be cached as a module",
  );
  const api = "https://app.test/chat-api/rest/v1/rpc/private";
  entries.set(api, new Response("stale private result"));
  next = new Response("current private result");
  assert.equal(await (await request(api)).text(), "current private result");
  assert.equal(fetchOptions.at(-1)?.cache, "no-store", "private API bypasses browser cache");
  await request("https://app.test/audio/bgm/song.mp3");
  assert.equal(fetchOptions.at(-1), undefined, "audio uses normal HTTP cache for media ranges");
  assert.equal(
    await entries.get(api).text(),
    "stale private result",
    "private API never reads or overwrites static cache",
  );
  next = new Response("<h1>App shell</h1>", {
    headers: { "content-type": "text/html" },
  });
  await request("https://app.test/index.html", "navigate");
  assert.ok(
    entries.has("https://app.test/index.html"),
    "valid app HTML remains available offline",
  );
  console.log(
    "PASS startup cache: bad JS recovery, ordered replacement, valid cache hit, rejected CSS/module HTML, private API bypass and offline shell",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
