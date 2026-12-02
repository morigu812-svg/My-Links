/* Short-lived credentials remain owned by the existing login implementation. */
(() => {
  "use strict";
  window.createLinkBaseTalkClient = ({ getToken, issueSession }) => {
    let session = null,
      sessionToken = "",
      pending = null,
      epoch = 0,
      fileEpoch = 0,
      lastToken = getToken();
    const controllers = new Set(),
      urls = new Set();
    function reset() {
      epoch++;
      fileEpoch++;
      session = null;
      pending = null;
      sessionToken = "";
      for (const c of controllers) c.abort();
      controllers.clear();
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    }
    async function credentials() {
      const token = getToken();
      if (token !== lastToken) {
        reset();
        lastToken = token;
      }
      if (!token) throw Error("ログインしてください。");
      const generation = epoch;
      if (
        !session ||
        sessionToken !== token ||
        session.expiresAt < Date.now() + 15000
      ) {
        if (!pending) {
          const task = Promise.resolve().then(issueSession);
          pending = task;
          task
            .finally(() => {
              if (pending === task) pending = null;
            })
            .catch(() => {});
        }
        const value = await pending;
        if (generation !== epoch || token !== getToken())
          throw Error("ログインが変更されました。");
        if (!value?.enabled) throw Error("トークサービスに接続できません。");
        session = value;
        sessionToken = token;
      }
      return { value: session, token, generation };
    }
    async function request(path, init = {}, blob = false) {
      const { value, token, generation } = await credentials();
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(
        () => controller.abort(),
        init.body instanceof Blob ? 120000 : 20000,
      );
      try {
        const base = location.hostname.endsWith("github.io")
          ? value.url
          : "/chat-api";
        const res = await fetch(base + path, {
          ...init,
          headers: {
            apikey: value.key,
            Authorization: "Bearer " + value.token,
            ...init.headers,
          },
          signal: controller.signal,
          cache: "no-store",
        });
        if (generation !== epoch || token !== getToken())
          throw Error("ログインが変更されました。");
        if (!res.ok) {
          let data;
          try {
            data = await res.json();
          } catch {}
          if (res.status === 401) {
            session = null;
          }
          throw Error(
            data?.message ||
              data?.error ||
              "通信に失敗しました（" + res.status + "）。",
          );
        }
        const result = blob ? await res.blob() : await res.json();
        if (generation !== epoch || token !== getToken())
          throw Error("ログインが変更されました。");
        return result;
      } finally {
        clearTimeout(timer);
        controllers.delete(controller);
      }
    }
    const rpc = (operation, payload = {}) =>
      request("/rest/v1/rpc/link_base_talk_api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, payload }),
      });
    return {
      rpc,
      reset,
      async upload(room, actor, id, file, index = 0) {
        if (!file.size || file.size > 40 * 1024 * 1024)
          throw Error("添付は1バイト〜40 MiBで選んでください。");
        const name = file.name.slice(0, 150),
          path = [
            room,
            actor,
            id,
            index + "-" + name.replace(/[^a-zA-Z0-9._-]/g, "_"),
          ].join("/");
        await request(
          "/storage/v1/object/link-base-talk-files/" +
            path.split("/").map(encodeURIComponent).join("/"),
          {
            method: "POST",
            headers: {
              "Content-Type": file.type || "application/octet-stream",
              "x-upsert": "false",
            },
            body: file,
          },
        );
        return { path, name };
      },
      async file(info) {
        const expected = fileEpoch;
        const blob = await request(
          "/storage/v1/object/authenticated/link-base-talk-files/" +
            info.path.split("/").map(encodeURIComponent).join("/"),
          {},
          true,
        );
        if (expected !== fileEpoch) throw Error("トークが変更されました。");
        const url = URL.createObjectURL(blob);
        urls.add(url);
        return { blob, url };
      },
      release() {
        fileEpoch++;
        for (const u of urls) URL.revokeObjectURL(u);
        urls.clear();
      },
    };
  };
})();
