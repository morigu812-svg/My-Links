process.on("uncaughtException", (e) => {
  console.error(e.message, e.code, e.where || "", e.position || "");
  process.exit(1);
});
const { PGlite } = await import(
  process.env.PGLITE_MODULE || "@electric-sql/pglite"
);
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated,anon;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create schema storage;grant usage on schema storage to authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
create table storage.objects(bucket_id text,name text,metadata jsonb);alter table storage.objects enable row level security;grant select,insert on storage.objects to authenticated;
create table public.link_core_chat(id text,kind text,sender text,recipient text);`);
await db.exec(
  fs.readFileSync(
    new URL(
      "../../supabase/migrations/20261202085638_link_base_talk_extensions.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.exec(
  fs.readFileSync(
    new URL(
      "../../supabase/migrations/20261202090122_link_base_talk_payload_validation.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.exec(
  fs.readFileSync(
    new URL(
      "../../supabase/migrations/20261202093121_link_base_talk_reaction_details.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
const claims = (i) => ({
  sub: "00000000-0000-4000-8000-00000000000" + i,
  role: "authenticated",
  link_core_topics: ["lc-chat-public"],
  link_core_writer: "a".repeat(64),
  link_core_visitor_browser: "browser-000" + i,
});
async function as(i) {
  await db.exec("reset role");
  await db.query(`select set_config('request.jwt.claims',$1,false)`, [
    JSON.stringify(i ? claims(i) : {}),
  ]);
  await db.exec("set role " + (i ? "authenticated" : "anon"));
}
async function api(op, p = {}) {
  return (
    await db.query("select public.link_base_talk_api($1,$2::jsonb) result", [
      op,
      JSON.stringify(p),
    ])
  ).rows[0].result;
}
async function denied(fn) {
  await assert.rejects(fn);
  checks++;
}
let checks = 0;
await as(0);
await denied(() => api("rooms"));
await as(1);
const first = await api("create", { name: "テスト", nickname: "一人目" }),
  r = first.id;
assert.equal((await api("rooms")).rooms.length, 1);
checks++;
await as(2);
await denied(() => api("read", { room: r }));
await denied(() =>
  api("send", { room: r, id: crypto.randomUUID(), body: "侵入" }),
);
await api("join", { invite: first.invite, nickname: "二人目" });
await as(1);
const id = crypto.randomUUID();
await api("send", { room: r, id, body: "こんにちは" });
await api("send", { room: r, id, body: "こんにちは" });
checks++;
await as(2);
let read = await api("read", { room: r });
assert.equal(read.messages[0].body, "こんにちは");
checks++;
await denied(() => api("unsend", { room: r, id }));
await api("react", { room: r, id, emoji: "👍" });
await api("save", { room: r, id, active: true });
await api("pin", { room: r, id, active: true });
await api("mark_read", { room: r, seq: read.messages[0].seq });
read = await api("read", { room: r, filter: "saved" });
assert.equal(read.messages.length, 1);
assert.equal(read.messages[0].reactions[0].total, 1);
checks += 2;
await as(1);
assert.equal((await api("read", { room: r, q: "不存在" })).messages.length, 0);
assert.equal((await api("read", { room: r })).messages[0].read_count, 1);
checks += 2;
await denied(() => db.query("select * from link_base_talk_private.messages"));
await denied(() => api("send", { room: r, id, body: "別の本文" }));
const rotated = await api("invite", { room: r, rotate: true });
await as(3);
await denied(() => api("join", { invite: first.invite }));
await api("join", { invite: rotated.invite });
checks++;
await as(1);
await db.exec("reset role");
await db.exec("delete from link_base_talk_private.write_limits");
await as(1);
const poll = crypto.randomUUID();
await api("send", {
  room: r,
  id: poll,
  kind: "poll",
  data: {
    question: "日程",
    options: ["月", "火"],
    multiple: true,
    anonymous: true,
  },
});
await as(2);
await api("vote", { room: r, id: poll, choices: [0, 1] });
await denied(() => api("vote", { room: r, id: poll, choices: [-1] }));
assert.equal(
  (await api("read", { room: r, filter: "polls" })).messages[0].votes[0].actor,
  null,
);
checks++;
await as(1);
await api("close_poll", { room: r, id: poll });
await as(2);
await denied(() => api("vote", { room: r, id: poll, choices: [0] }));
await as(1);
await api("unsend", { room: r, id });
await as(2);
read = await api("read", { room: r });
assert.equal(read.messages[0].body, "");
assert.ok(read.messages[0].deleted_at);
checks++;
await as(1);
await api("member", { room: r, actor: "v-browser-0002", action: "transfer" });
await api("leave", { room: r });
await denied(() => api("read", { room: r }));
// Additional content types, storage access and legacy scopes.
await as(2);
await db.exec("reset role");
await db.exec("delete from link_base_talk_private.write_limits");
await as(2);
const note = crypto.randomUUID();
await api("send", {
  room: r,
  id: note,
  kind: "note",
  body: "本文",
  data: { title: "ノート" },
});
await api("edit_note", {
  room: r,
  id: note,
  revision: 1,
  body: "更新",
  data: { title: "改訂" },
});
await denied(() =>
  api("edit_note", {
    room: r,
    id: note,
    revision: 1,
    body: "古い更新",
    data: { title: "古い" },
  }),
);
assert.equal(
  (await api("read", { room: r, filter: "notes" })).messages[0].body,
  "更新",
);
checks++;
await as(3);
await denied(() =>
  api("edit_note", {
    room: r,
    id: note,
    revision: 2,
    body: "他人の更新",
    data: { title: "不正" },
  }),
);
await as(2);
await db.exec("reset role");
await db.exec("delete from link_base_talk_private.write_limits");
await as(2);
const event = crypto.randomUUID();
await api("send", {
  room: r,
  id: event,
  kind: "event",
  data: { title: "予定", start: "2026-12-05T10:00:00+09:00" },
});
await api("rsvp", { room: r, id: event, answer: "yes" });
assert.equal(
  (await api("read", { room: r, filter: "events" })).messages[0].rsvps[0]
    .answer,
  "yes",
);
checks++;
const direct = await api("create", { name: "2人用", kind: "direct" });
await as(3);
await api("join", { invite: direct.invite });
await as(4);
await denied(() => api("join", { invite: direct.invite }));
await as(2);
const fileId = crypto.randomUUID(),
  filePath = r + "/v-browser-0002/" + fileId + "/file.png";
await db.query(
  `insert into storage.objects values('link-base-talk-files',$1,'{"size":1024,"mimetype":"image/png"}')`,
  [filePath],
);
checks++;
await denied(() =>
  db.query(
    `insert into storage.objects values('link-base-talk-files',$1,'{}')`,
    [r + "/v-browser-0003/" + crypto.randomUUID() + "/other.png"],
  ),
);
await as(3);
assert.equal(
  (await db.query("select * from storage.objects where name=$1", [filePath]))
    .rows.length,
  0,
);
checks++;
await as(2);
await db.exec("reset role");
await db.exec("delete from link_base_talk_private.write_limits");
await as(2);
await api("send", {
  room: r,
  id: fileId,
  body: "写真",
  attachment: { path: filePath, name: "file.png" },
});
await as(3);
assert.equal(
  (await db.query("select * from storage.objects where name=$1", [filePath]))
    .rows.length,
  1,
);
checks++;
await as(2);
await api("unsend", { room: r, id: fileId });
await as(3);
assert.equal(
  (await db.query("select * from storage.objects where name=$1", [filePath]))
    .rows.length,
  0,
);
checks++;
await as(4);
await denied(() => api("react", { room: r, id: note, emoji: "👍" }));
await denied(() => api("invite", { room: r }));
await db.exec("reset role");
await db.exec(
  "insert into public.link_core_chat values ('public1','public','',''),('visitor1','direct','','vb_browser-0002'),('staff1','staff','mbx-" +
    "a".repeat(64) +
    "','mbx-" +
    "b".repeat(64) +
    "')",
);
await as(2);
await api("legacy_react", { scope: "public", id: "public1", emoji: "👍" });
await api("legacy_react", { scope: "visitor", id: "visitor1", emoji: "❤️" });
await denied(() =>
  api("legacy_react", { scope: "staff", id: "staff1", emoji: "👍" }),
);
await as(3);
assert.equal(
  (
    await api("legacy_meta", {
      items: [
        { scope: "visitor", id: "visitor1" },
        { scope: "public", id: "public1" },
      ],
    })
  ).length,
  1,
);
checks++;
await as(2);
await api("preferences", {
  room: r,
  nickname: "新しい名前",
  muted: true,
  pinned: true,
});
assert.equal(
  (await api("rooms")).rooms.find((x) => x.id === r).nickname,
  "新しい名前",
);
checks++;
await api("typing", { room: r, active: true });
assert.equal(
  (await api("read", { room: r })).members.find(
    (x) => x.actor === "v-browser-0002",
  ).typing,
  true,
);
checks++;
await denied(() => api("leave", { room: r }));
await api("member", { room: r, actor: "v-browser-0003", action: "remove" });
await as(3);
await denied(() => api("read", { room: r }));
await as(2);
await db.exec("reset role");
await db.exec("delete from link_base_talk_private.write_limits");
await as(2);
await denied(() =>
  api("send", {
    room: r,
    id: crypto.randomUUID(),
    body: "不正な形式",
    data: { anonymous: "invalid" },
  }),
);
await denied(() =>
  api("send", {
    room: r,
    id: crypto.randomUUID(),
    kind: "event",
    data: { title: "不正な日時", start: "infinity" },
  }),
);
await as(2);
await api("react", { room: r, id: note, emoji: "👍" });
const reactionPeople = await api("reaction_members", { room: r, id: note });
assert.equal(reactionPeople[0].name, "新しい名前");
assert.equal(reactionPeople[0].mine, true);
checks++;
await as(4);
await denied(() => api("reaction_members", { room: r, id: note }));
await as(3);
assert.equal(
  (await api("legacy_reaction_members", { scope: "public", id: "public1" }))[0]
    .name,
  "利用者",
);
checks++;
await denied(() =>
  api("legacy_reaction_members", { scope: "visitor", id: "visitor1" }),
);
console.log("PASS " + checks + " database permission and talk checks");
await db.close();
