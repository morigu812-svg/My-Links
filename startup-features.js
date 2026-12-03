/* Optional features may recover from a failed static resource without restarting login. */
(() => {
  "use strict";
  const tasks = new Map(),
    loads = new Map();
  const ready = (fn) =>
    document.readyState === "loading"
      ? document.addEventListener("DOMContentLoaded", fn, { once: true })
      : queueMicrotask(fn);
  function load(dependency) {
    if (dependency.available()) return Promise.resolve();
    const url = new URL(dependency.src, document.baseURI);
    if (url.origin !== location.origin)
      return Promise.reject(
        Error("同じサイトのスクリプトだけを読み込めます。"),
      );
    if (loads.has(url.href)) return loads.get(url.href);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const fresh = new URL(url.href);
      fresh.searchParams.set("startup_retry", Date.now().toString(36));
      script.src = fresh.href;
      script.async = true;
      script.dataset.startupRecovery = "true";
      const timer = setTimeout(
        () => finish(Error("読み込みがタイムアウトしました。")),
        15000,
      );
      function finish(error) {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        if (error) {
          script.remove();
          reject(error);
        } else if (dependency.available()) resolve();
        else reject(Error("機能の準備を確認できませんでした。"));
      }
      script.onload = () => finish();
      script.onerror = () =>
        finish(Error("スクリプトを取得できませんでした。"));
      document.head.append(script);
    });
    loads.set(url.href, promise);
    promise.catch(() => {
      if (loads.get(url.href) === promise) loads.delete(url.href);
    });
    return promise;
  }
  function attempt(task) {
    if (task.promise) return task.promise;
    if (task.state === "ready" || task.state === "failed")
      return Promise.resolve();
    task.state = "starting";
    task.promise = (async () => {
      try {
        for (const dependency of task.dependencies) await load(dependency);
      } catch (error) {
        task.state = "waiting";
        task.error = error;
        console.warn(
          "[LINK BASE] " + task.name + "の読み込みを再試行できます。",
          error,
        );
        return;
      }
      // Never repeat a partially executed initializer: that could duplicate listeners or players.
      try {
        task.start();
        task.state = "ready";
        task.error = null;
      } catch (error) {
        task.state = "failed";
        task.error = error;
        console.error(
          "[LINK BASE] " + task.name + "の初期化に失敗しました。",
          error,
        );
      }
    })().finally(() => {
      task.promise = null;
    });
    return task.promise;
  }
  function run(key, start, dependencies = []) {
    if (tasks.has(key)) return;
    const task = { name: key, start, dependencies, state: "waiting" };
    tasks.set(key, task);
    ready(() => void attempt(task));
  }
  function retry() {
    for (const task of tasks.values())
      if (task.state === "waiting") void attempt(task);
  }
  window.LinkBaseStartup = {
    run,
    retry,
    status: () => [...tasks].map(([name, t]) => ({ name, state: t.state })),
  };
  window.addEventListener("online", retry);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) retry();
  });
  document.addEventListener(
    "click",
    (event) => {
      const entry = event.target.closest?.(
        "#visitorMusicTab,#sideAdminMusic,#sideAdminListen,#visitorAnnouncementsTab,#broadcastManagementTab",
      );
      if (!entry) return;
      const key =
          entry.id.includes("Music") || entry.id === "sideAdminListen"
            ? "music"
            : "broadcasts",
        task = tasks.get(key);
      if (!task || task.state === "ready" || task.state === "failed") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (task.openRequested) return;
      task.openRequested = true;
      void attempt(task).then(() => {
        task.openRequested = false;
        if (task.state === "ready" && entry.isConnected) entry.click();
        else if (task.state === "waiting")
          window.alert(
            "機能の読み込みに失敗しました。通信が戻ってからもう一度開いてください。",
          );
      });
    },
    true,
  );
})();
