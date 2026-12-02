const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs");
function fixture() {
  let token = "login-a",
    issued = 0,
    requests = [];
  const window = {},
    context = {
      window,
      URL,
      Blob,
      AbortController,
      setTimeout,
      clearTimeout,
      location: { hostname: "link-base.test" },
      fetch: async (url, init) => {
        requests.push({ url, ...init });
        return {
          ok: true,
          json: async () => ({ ok: true }),
          blob: async () => new Blob(["file"]),
        };
      },
    };
  vm.runInNewContext(
    fs.readFileSync(
      require("node:path").join(__dirname, "../../talk-api.js"),
      "utf8",
    ),
    context,
  );
  const client = window.createLinkBaseTalkClient({
    getToken: () => token,
    issueSession: async () => {
      issued++;
      return {
        enabled: true,
        key: "publishable-test",
        token: "short-lived-test",
        url: "https://example.test",
        expiresAt: Date.now() + 120000,
      };
    },
  });
  return {
    client,
    context,
    get issued() {
      return issued;
    },
    requests,
    setToken: (v) => (token = v),
  };
}
test("transport is lazy, shares a short-lived session and never stores authenticated results", async () => {
  const f = fixture();
  assert.equal(f.issued, 0);
  await Promise.all([f.client.rpc("rooms"), f.client.rpc("identity")]);
  assert.equal(f.issued, 1);
  assert.equal(f.requests.length, 2);
  for (const r of f.requests) {
    assert.equal(r.url, "/chat-api/rest/v1/rpc/link_base_talk_api");
    assert.equal(r.cache, "no-store");
    assert.equal(r.headers.Authorization, "Bearer short-lived-test");
  }
  f.setToken("login-b");
  await f.client.rpc("rooms");
  assert.equal(f.issued, 2);
});
test("response after a login change is rejected", async () => {
  const f = fixture();
  let release;
  f.context.fetch = () =>
    new Promise(
      (resolve) =>
        (release = () =>
          resolve({
            ok: true,
            json: async () => ({ private: "old session" }),
          })),
    );
  const result = f.client.rpc("read", { room: "a" });
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  f.setToken("login-b");
  release();
  await assert.rejects(result, /ログインが変更/);
});

test("file validation rejects empty and oversized attachments before upload", async () => {
  const f = fixture();
  await assert.rejects(f.client.upload("r", "a", "m", { size: 0 }), /40 MiB/);
  await assert.rejects(
    f.client.upload("r", "a", "m", { size: 41943041 }),
    /40 MiB/,
  );
  assert.equal(f.requests.length, 0);
});
test("file responses from a closed room cannot allocate a stale blob URL", async () => {
  const f = fixture();
  let release;
  f.context.fetch = () =>
    new Promise(
      (resolve) =>
        (release = () =>
          resolve({ ok: true, blob: async () => new Blob(["x"]) })),
    );
  const result = f.client.file({ path: "a/b/c/file" });
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  f.client.release();
  release();
  await assert.rejects(result, /トークが変更/);
});
test("logout aborts pending requests and denies new ones", async () => {
  const f = fixture();
  f.setToken("");
  await assert.rejects(f.client.rpc("rooms"), /ログインしてください/);
  assert.equal(f.requests.length, 0);
});
