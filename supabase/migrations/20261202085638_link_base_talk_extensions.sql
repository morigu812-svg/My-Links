-- Additive talk extension. Existing chat tables, auth hooks and policies are untouched.
create schema if not exists link_base_talk_private;
revoke all on schema link_base_talk_private from public,anon;
grant usage on schema link_base_talk_private to authenticated;

create table link_base_talk_private.rooms (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 80),
 kind text not null default 'group' check(kind in ('group','direct')), owner text not null,
 invite text not null unique default (gen_random_uuid()::text||gen_random_uuid()::text),
 created_at timestamptz not null default now()
);
create table link_base_talk_private.members (
 room uuid references link_base_talk_private.rooms on delete cascade, actor text not null,
 nickname text not null check(length(nickname) between 1 and 40), joined_at timestamptz not null default now(),
 last_read bigint not null default 0, seen_at timestamptz, typing_at timestamptz,
 muted boolean not null default false, pinned boolean not null default false,
 primary key(room,actor)
);
create index talk_member_actor on link_base_talk_private.members(actor,room);
create table link_base_talk_private.messages (
 id uuid primary key, seq bigint generated always as identity unique, room uuid not null references link_base_talk_private.rooms on delete cascade,
 actor text not null, body text not null default '' check(length(body)<=10000), kind text not null default 'message'
 check(kind in ('message','sticker','note','poll','event','location','album')),
 payload jsonb not null default '{}' check(jsonb_typeof(payload)='object'), attachment jsonb,
 reply_to uuid references link_base_talk_private.messages(id) on delete set null,
 created_at timestamptz not null default now(), edited_at timestamptz, deleted_at timestamptz, revision integer not null default 1
);
create index talk_message_room_seq on link_base_talk_private.messages(room,seq desc);
create table link_base_talk_private.reactions (
 message uuid references link_base_talk_private.messages on delete cascade,actor text not null,
 emoji text not null check(length(emoji) between 1 and 32),primary key(message,actor)
);
create table link_base_talk_private.pins (
 room uuid references link_base_talk_private.rooms on delete cascade,message uuid references link_base_talk_private.messages on delete cascade,
 actor text not null,created_at timestamptz not null default now(),primary key(room,message)
);
create table link_base_talk_private.votes (
 message uuid references link_base_talk_private.messages on delete cascade,actor text not null,
 choices jsonb not null check(jsonb_typeof(choices)='array'),primary key(message,actor)
);
create table link_base_talk_private.rsvps (
 message uuid references link_base_talk_private.messages on delete cascade,actor text not null,
 answer text not null check(answer in ('yes','maybe','no')),primary key(message,actor)
);
create table link_base_talk_private.saved (
 message uuid references link_base_talk_private.messages on delete cascade,actor text not null,primary key(message,actor)
);
create index talk_saved_actor on link_base_talk_private.saved(actor);
create table link_base_talk_private.legacy_reactions (
 scope text not null check(scope in ('public','staff','visitor')),message text not null check(length(message)<=200),
 actor text not null,emoji text not null check(length(emoji) between 1 and 32),primary key(scope,message,actor)
);
create table link_base_talk_private.write_limits(actor text primary key,last_sent timestamptz not null);

do $$declare t text;begin
 foreach t in array array['rooms','members','messages','reactions','pins','votes','rsvps','saved','legacy_reactions','write_limits'] loop
 execute format('alter table link_base_talk_private.%I enable row level security',t);
 execute format('revoke all on link_base_talk_private.%I from public,anon,authenticated',t);
 end loop;
end $$;

create function link_base_talk_private.actor() returns text language plpgsql stable security invoker set search_path='' as $$
declare c jsonb:=auth.jwt(); v text;begin
 if auth.uid() is null or not coalesce(c->'link_core_topics' ? 'lc-chat-public',false)
 or coalesce(c->>'link_core_writer','') !~ '^[0-9a-f]{64}$' then raise exception 'トークには再ログインが必要です。' using errcode='42501';end if;
 if coalesce(c->'link_core_topics' ? 'lc-chat-direct-admin',false) and coalesce(c->>'link_core_staff_mailbox','') ~ '^mbx-[0-9a-f]{64}$' then
 return 's-'||(c->>'link_core_staff_mailbox');end if;
 v:=c->>'link_core_visitor_browser';if v ~ '^[A-Za-z0-9_-]{8,100}$' then return 'v-'||v;end if;
 raise exception '利用者情報を確認できません。再ログインしてください。' using errcode='42501';
end $$;
revoke all on function link_base_talk_private.actor() from public,anon;
grant execute on function link_base_talk_private.actor() to authenticated;

-- Helpers live outside exposed schemas. Privilege is used only after the signed identity check.
create function link_base_talk_private.member(r uuid) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a text:=link_base_talk_private.actor();begin
 return exists(select 1 from link_base_talk_private.members where room=r and actor=a);
end $$;
revoke all on function link_base_talk_private.member(uuid) from public,anon;
grant execute on function link_base_talk_private.member(uuid) to authenticated;

create function link_base_talk_private.file_access(path text,writing boolean default false) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a text:=link_base_talk_private.actor();r uuid;mid uuid;begin
 if split_part(path,'/',1) !~ '^[0-9a-f-]{36}$' or split_part(path,'/',3) !~ '^[0-9a-f-]{36}$' then return false;end if;
 r:=split_part(path,'/',1)::uuid;mid:=split_part(path,'/',3)::uuid;
 if not link_base_talk_private.member(r) then return false;end if;
 if writing then return split_part(path,'/',2)=a and not exists(select 1 from link_base_talk_private.messages where id=mid);end if;
 return split_part(path,'/',2)=a or exists(select 1 from link_base_talk_private.messages m where m.room=r and m.id=mid and m.deleted_at is null
 and (m.attachment->>'path'=path or m.payload->'photos' @> jsonb_build_array(jsonb_build_object('path',path))));
 exception when invalid_text_representation then return false;
end $$;
revoke all on function link_base_talk_private.file_access(text,boolean) from public,anon;
grant execute on function link_base_talk_private.file_access(text,boolean) to authenticated;

create function link_base_talk_private.file_info(r uuid,mid uuid,a text,path text,filename text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare info jsonb;begin
 if a is distinct from link_base_talk_private.actor() or not link_base_talk_private.member(r)
 or split_part(path,'/',1)<>r::text or split_part(path,'/',2)<>a or split_part(path,'/',3)<>mid::text or path is null or filename is null or length(filename) not between 1 and 150 then raise exception '添付の保存先を確認できません。';end if;
 select metadata into info from storage.objects where bucket_id='link-base-talk-files' and name=path;
 if info is null or coalesce((info->>'size')::bigint,0) not between 1 and 41943040 then raise exception '添付は40 MiB以内でアップロードしてください。';end if;
 return jsonb_build_object('path',path,'name',filename,'size',(info->>'size')::bigint,'mime',coalesce(info->>'mimetype','application/octet-stream'));
end $$;
revoke all on function link_base_talk_private.file_info(uuid,uuid,text,text,text) from public,anon,authenticated;

create function link_base_talk_private.legacy_visible(s text,mid text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a text:=link_base_talk_private.actor();c jsonb:=auth.jwt();staff boolean:=coalesce(c->'link_core_topics' ? 'lc-chat-direct-admin',false);box text:=c->>'link_core_staff_mailbox';v text:=c->>'link_core_visitor_browser';begin
 return exists(select 1 from public.link_core_chat m where m.id=mid and (
 (s='public' and m.kind='public') or (s='staff' and staff and m.kind='staff' and (m.recipient='' or m.sender=box or m.recipient=box))
 or (s='visitor' and m.kind='direct' and left(m.recipient,3)='vb_' and (staff or m.recipient='vb_'||v))));
end $$;
revoke all on function link_base_talk_private.legacy_visible(text,text) from public,anon,authenticated;

create function link_base_talk_private.api(operation text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare request jsonb:=payload; a text:=link_base_talk_private.actor();r uuid;mid uuid;roomrow link_base_talk_private.rooms;msg link_base_talk_private.messages;
 result jsonb;items jsonb;member_list jsonb;key text;label text:=left(trim(coalesce(request->>'nickname',auth.jwt()->>'link_core_staff_name','利用者')),40);
 txt text:=trim(coalesce(request->>'body',''));kind text:=coalesce(request->>'kind','message');data jsonb:=coalesce(request->'data','{}');file jsonb;
 part jsonb;photos jsonb:='[]';reply_id uuid;limit_n integer:=80;before_n bigint;seq_n bigint;target text;answer text;emoji text;count_n integer;
 scope_name text;original_body text;sent timestamptz:=clock_timestamp();
begin
 if jsonb_typeof(request) is distinct from 'object' or length(request::text)>200000 then raise exception 'リクエストの形式を確認してください。';end if;
 if label='' then label:='利用者';end if;
 if operation='identity' then return jsonb_build_object('actor',a);end if;
 if operation='legacy_meta' then
 if jsonb_typeof(request->'items') is distinct from 'array' or jsonb_array_length(request->'items')>100 then raise exception '対象が多すぎます。';end if;
 select coalesce(jsonb_agg(jsonb_build_object('scope',x.s,'id',x.i,'reactions',coalesce((select jsonb_agg(z) from (
 select emoji,count(*) total,bool_or(actor=a) mine from link_base_talk_private.legacy_reactions where scope=x.s and message=x.i group by emoji)z),'[]'))),'[]') into result
 from (select distinct value->>'scope' s,value->>'id' i from jsonb_array_elements(request->'items'))x where link_base_talk_private.legacy_visible(x.s,x.i);
 return result;
 elsif operation='legacy_react' then
 scope_name:=request->>'scope';key:=request->>'id';emoji:=trim(coalesce(request->>'emoji',''));
 if not link_base_talk_private.legacy_visible(scope_name,key) or length(emoji)>32 then raise exception 'このメッセージにはアクセスできません。' using errcode='42501';end if;
 if emoji='' then delete from link_base_talk_private.legacy_reactions where scope=scope_name and message=key and actor=a;
 else insert into link_base_talk_private.legacy_reactions values(scope_name,key,a,emoji) on conflict(scope,message,actor) do update set emoji=excluded.emoji;end if;
 return jsonb_build_object('ok',true);
 elsif operation='rooms' then
 select coalesce(jsonb_agg(x order by x.pinned desc,x.latest desc nulls last),'[]') into result from (
 select rr.id,rr.name,rr.kind,rr.owner,mm.muted,mm.pinned,mm.nickname,
 (select count(*) from link_base_talk_private.members where room=rr.id) member_count,
 (select max(created_at) from link_base_talk_private.messages where room=rr.id) latest,
 (select count(*) from link_base_talk_private.messages where room=rr.id and seq>mm.last_read and actor<>a and deleted_at is null) unread
 from link_base_talk_private.rooms rr join link_base_talk_private.members mm on mm.room=rr.id where mm.actor=a)x;
 return jsonb_build_object('actor',a,'rooms',result);
 elsif operation='create' then
 perform pg_advisory_xact_lock(hashtextextended(a,0));
 if (select count(*) from link_base_talk_private.members where actor=a)>=30 then raise exception '参加できるトークは30件までです。';end if;
 if length(trim(coalesce(request->>'name',''))) not between 1 and 80 then raise exception 'トーク名は1〜80文字で入力してください。';end if;
 insert into link_base_talk_private.rooms(name,owner,kind) values(trim(request->>'name'),a,case when request->>'kind'='direct' then 'direct' else 'group' end) returning * into roomrow;
 insert into link_base_talk_private.members(room,actor,nickname) values(roomrow.id,a,label);
 return to_jsonb(roomrow);
 elsif operation='join' then
 perform pg_advisory_xact_lock(hashtextextended(a,0));
 key:=request->>'invite';if length(key)<>72 then raise exception '招待コードを確認してください。';end if;
 select * into roomrow from link_base_talk_private.rooms where invite=key for update;
 if not found then raise exception '招待が無効か、更新されています。';end if;
 if exists(select 1 from link_base_talk_private.members where room=roomrow.id and actor=a) then return jsonb_build_object('id',roomrow.id);end if;
 if (select count(*) from link_base_talk_private.members where actor=a)>=30 or (select count(*) from link_base_talk_private.members where room=roomrow.id)>=(case when roomrow.kind='direct' then 2 else 100 end) then raise exception '参加人数の上限です。';end if;
 insert into link_base_talk_private.members(room,actor,nickname) values(roomrow.id,a,label);
 return jsonb_build_object('id',roomrow.id);
 end if;
 r:=(request->>'room')::uuid;
 if r is null or not link_base_talk_private.member(r) then raise exception '参加者だけがこのトークを利用できます。' using errcode='42501';end if;
 select * into roomrow from link_base_talk_private.rooms where id=r;
 if operation='read' then
 update link_base_talk_private.members set seen_at=sent where room=r and actor=a;
 if request ? 'before' and request->>'before'<>'' then before_n:=(request->>'before')::bigint;end if;
 select coalesce(jsonb_agg(jsonb_build_object('actor',actor,'name',nickname,'owner',actor=roomrow.owner,'online',seen_at>sent-interval '45 seconds','typing',typing_at>sent-interval '8 seconds')),'[]') into member_list from link_base_talk_private.members where room=r;
 select coalesce(jsonb_agg(x order by x.seq),'[]') into items from (
 select m.id,m.seq,m.actor,m.body,m.kind,m.payload,m.attachment,m.created_at,m.edited_at,m.deleted_at,m.revision,m.reply_to,
 m.actor=a own,coalesce((select nickname from link_base_talk_private.members where room=r and actor=m.actor),'退会したメンバー') author,
 (select count(*) from link_base_talk_private.members where room=r and actor<>m.actor and last_read>=m.seq) read_count,
 exists(select 1 from link_base_talk_private.saved where message=m.id and actor=a) saved,
 exists(select 1 from link_base_talk_private.pins where room=r and message=m.id) pinned,
 coalesce((select jsonb_agg(z) from (select emoji,count(*) total,bool_or(actor=a) mine from link_base_talk_private.reactions where message=m.id group by emoji)z),'[]') reactions,
 coalesce((select jsonb_agg(jsonb_build_object('actor',case when coalesce((m.payload->>'anonymous')::boolean,false) then null else v.actor end,'choices',v.choices,'mine',v.actor=a)) from link_base_talk_private.votes v where v.message=m.id),'[]') votes,
 coalesce((select jsonb_agg(jsonb_build_object('actor',v.actor,'answer',v.answer,'mine',v.actor=a)) from link_base_talk_private.rsvps v where v.message=m.id),'[]') rsvps
 from link_base_talk_private.messages m where m.room=r and (before_n is null or m.seq<before_n)
 and (coalesce(request->>'q','')='' or (m.deleted_at is null and strpos(lower(m.body||' '||m.payload::text),lower(request->>'q'))>0))
 and (coalesce(request->>'filter','all')='all' or (request->>'filter'='saved' and exists(select 1 from link_base_talk_private.saved where message=m.id and actor=a))
 or (request->>'filter'='media' and (m.attachment is not null or m.kind='album')) or (request->>'filter'='notes' and m.kind='note')
 or (request->>'filter'='polls' and m.kind='poll') or (request->>'filter'='events' and m.kind='event') or (request->>'filter'='pins' and exists(select 1 from link_base_talk_private.pins where room=r and message=m.id)))
 and (coalesce(request->>'date','')='' or (m.created_at at time zone 'Asia/Tokyo')::date=(request->>'date')::date)
 order by m.seq desc limit limit_n)x;
 return jsonb_build_object('actor',a,'room',jsonb_build_object('id',r,'name',roomrow.name,'kind',roomrow.kind,'owner',roomrow.owner),'members',member_list,'messages',items,'before',case when jsonb_array_length(items)=limit_n then items->0->>'seq' else null end);
 elsif operation='preferences' then
 update link_base_talk_private.members set nickname=case when request ? 'nickname' then label else nickname end,
 muted=case when request ? 'muted' then (request->>'muted')::boolean else muted end,pinned=case when request ? 'pinned' then (request->>'pinned')::boolean else pinned end where room=r and actor=a;
 elsif operation='typing' then update link_base_talk_private.members set typing_at=case when request->>'active'='true' then sent else null end where room=r and actor=a;
 elsif operation='mark_read' then
 seq_n:=(request->>'seq')::bigint;
 if seq_n<0 or seq_n>coalesce((select max(seq) from link_base_talk_private.messages where room=r),0) then raise exception '既読位置を確認してください。';end if;
 update link_base_talk_private.members set last_read=greatest(last_read,seq_n),seen_at=sent where room=r and actor=a;
 elsif operation='invite' then
 if roomrow.owner<>a then raise exception '招待の管理は作成者だけが行えます。' using errcode='42501';end if;
 if request->>'rotate'='true' then update link_base_talk_private.rooms set invite=gen_random_uuid()::text||gen_random_uuid()::text where id=r returning * into roomrow;end if;
 return jsonb_build_object('invite',roomrow.invite);
 elsif operation='rename' then
 if roomrow.owner<>a or length(trim(coalesce(request->>'name',''))) not between 1 and 80 then raise exception 'トーク名を変更できません。' using errcode='42501';end if;
 update link_base_talk_private.rooms set name=trim(request->>'name') where id=r;
 elsif operation='member' then
 target:=request->>'actor';if roomrow.owner<>a or target=a or not exists(select 1 from link_base_talk_private.members where room=r and actor=target) then raise exception 'メンバーを変更できません。' using errcode='42501';end if;
 if request->>'action'='transfer' then update link_base_talk_private.rooms set owner=target where id=r;
 elsif request->>'action'='remove' then delete from link_base_talk_private.members where room=r and actor=target;
 else raise exception '操作を確認してください。';end if;
 elsif operation='leave' then
 if roomrow.owner=a and (select count(*) from link_base_talk_private.members where room=r)>1 then raise exception '別のメンバーへ管理を引き継いでから退出してください。';end if;
 delete from link_base_talk_private.members where room=r and actor=a;
 if not exists(select 1 from link_base_talk_private.members where room=r) then delete from link_base_talk_private.rooms where id=r;end if;
 elsif operation='send' then
 mid:=(request->>'id')::uuid;
 if mid is null or kind not in ('message','sticker','note','poll','event','location','album') or length(txt)>(case when kind='note' then 10000 else 4000 end) then raise exception '送信内容を確認してください。';end if;
 if request->>'reply_to' is not null and request->>'reply_to'<>'' then reply_id:=(request->>'reply_to')::uuid;
 if not exists(select 1 from link_base_talk_private.messages where id=reply_id and room=r and deleted_at is null) then raise exception '返信先を確認してください。';end if;end if;
 select * into msg from link_base_talk_private.messages where id=mid;
 if found then
 if msg.room=r and msg.actor=a and msg.body=txt and msg.kind=kind and (msg.payload=coalesce(request->'data','{}'::jsonb) or (kind='album' and msg.payload->>'title'=data->>'title' and (select jsonb_agg(jsonb_build_object('path',x->>'path','name',x->>'name')) from jsonb_array_elements(msg.payload->'photos')x)=(select jsonb_agg(jsonb_build_object('path',x->>'path','name',x->>'name')) from jsonb_array_elements(data->'photos')x))) and msg.reply_to is not distinct from reply_id and (msg.attachment->>'path') is not distinct from (request->'attachment'->>'path') and msg.deleted_at is null then return jsonb_build_object('ok',true,'id',mid);end if;
 raise exception '送信IDがすでに使用されています。';end if;
 insert into link_base_talk_private.write_limits values(a,sent) on conflict(actor) do update set last_sent=excluded.last_sent where link_base_talk_private.write_limits.last_sent<=sent-interval '1 second';
 if not found then raise exception '少し待ってから送信してください。';end if;
 if request->'attachment' is not null and request->'attachment'<>'null'::jsonb then file:=link_base_talk_private.file_info(r,mid,a,request->'attachment'->>'path',request->'attachment'->>'name');end if;
 if kind='message' and txt='' and file is null then raise exception 'メッセージか添付を選んでください。';end if;
 if kind='sticker' and length(txt) not between 1 and 32 then raise exception '絵文字を選んでください。';end if;
 if jsonb_typeof(data) is distinct from 'object' or length(data::text)>50000 then raise exception 'データの形式が不正です。';end if;
 if kind='note' and (txt='' or length(coalesce(data->>'title','')) not between 1 and 120) then raise exception 'ノートの題名と本文を入力してください。';end if;
 if kind='poll' then
 if (data ? 'multiple' and jsonb_typeof(data->'multiple')<>'boolean') or (data ? 'anonymous' and jsonb_typeof(data->'anonymous')<>'boolean') or (data ? 'closed' and jsonb_typeof(data->'closed')<>'boolean') then raise exception '投票の設定を確認してください。';end if;
 if length(coalesce(data->>'question','')) not between 1 and 300 or jsonb_typeof(data->'options') is distinct from 'array' or jsonb_array_length(data->'options') not between 2 and 10 then raise exception '投票の質問と2〜10個の選択肢を入力してください。';end if;
 for part in select value from jsonb_array_elements(data->'options') loop if jsonb_typeof(part)<>'string' or length(trim(part#>>'{}')) not between 1 and 150 then raise exception '選択肢を確認してください。';end if;end loop;
 if (select count(distinct value) from jsonb_array_elements_text(data->'options'))<>jsonb_array_length(data->'options') then raise exception '選択肢が重複しています。';end if;
 end if;
 if kind='event' and (length(coalesce(data->>'title','')) not between 1 and 120 or data->>'start' is null or (data->>'start')::timestamptz<'2000-01-01'::timestamptz) then raise exception '予定の題名と日時を入力してください。';end if;
 if kind='location' and (coalesce((data->>'lat')::numeric,999) not between -90 and 90 or coalesce((data->>'lng')::numeric,999) not between -180 and 180) then raise exception '位置情報を確認してください。';end if;
 if kind='album' then
 if length(coalesce(data->>'title','')) not between 1 and 120 or jsonb_typeof(data->'photos') is distinct from 'array' or jsonb_array_length(data->'photos') not between 1 and 20 then raise exception 'アルバム名と1〜20枚の写真を選んでください。';end if;
 for part in select value from jsonb_array_elements(data->'photos') loop
 file:=link_base_talk_private.file_info(r,mid,a,part->>'path',part->>'name');if file->>'mime' not like 'image/%' then raise exception 'アルバムには写真を選んでください。';end if;
 photos:=photos||jsonb_build_array(file);end loop;data:=jsonb_build_object('title',data->>'title','photos',photos);file:=null;
 end if;
 insert into link_base_talk_private.messages(id,room,actor,body,kind,payload,attachment,reply_to) values(mid,r,a,txt,kind,data,file,reply_id) returning seq into seq_n;
 update link_base_talk_private.members set last_read=greatest(last_read,seq_n),typing_at=null,seen_at=sent where room=r and actor=a;
 return jsonb_build_object('ok',true,'id',mid);
 else
 mid:=(request->>'id')::uuid;select * into msg from link_base_talk_private.messages where id=mid and room=r and deleted_at is null for update;
 if not found then raise exception 'メッセージが見つかりません。';end if;
 if operation='react' then
 emoji:=trim(coalesce(request->>'emoji',''));if length(emoji)>32 then raise exception 'リアクションを確認してください。';end if;
 if emoji='' then delete from link_base_talk_private.reactions where message=mid and actor=a;
 else insert into link_base_talk_private.reactions values(mid,a,emoji) on conflict(message,actor) do update set emoji=excluded.emoji;end if;
 elsif operation='pin' then
 perform pg_advisory_xact_lock(hashtextextended(r::text,0));
 if request->>'active'='true' then
 if (select count(*) from link_base_talk_private.pins where room=r)>=5 and not exists(select 1 from link_base_talk_private.pins where room=r and message=mid) then raise exception 'アナウンスは5件までです。';end if;
 insert into link_base_talk_private.pins values(r,mid,a,sent) on conflict do nothing;
 else delete from link_base_talk_private.pins where room=r and message=mid;end if;
 elsif operation='save' then
 if request->>'active'='true' then insert into link_base_talk_private.saved values(mid,a) on conflict do nothing;
 else delete from link_base_talk_private.saved where message=mid and actor=a;end if;
 elsif operation='unsend' then
 if msg.actor<>a then raise exception '自分のメッセージだけ取り消せます。' using errcode='42501';end if;
 update link_base_talk_private.messages set body='',payload='{}',attachment=null,deleted_at=sent,revision=revision+1 where id=mid;
 delete from link_base_talk_private.reactions where message=mid;delete from link_base_talk_private.pins where message=mid;
 delete from link_base_talk_private.votes where message=mid;delete from link_base_talk_private.rsvps where message=mid;
 elsif operation='edit_note' then
 if msg.actor<>a or msg.kind<>'note' or msg.revision is distinct from (request->>'revision')::integer or length(txt) not between 1 and 10000 or length(coalesce(data->>'title','')) not between 1 and 120 then raise exception 'ノートが更新されています。読み直して編集してください。';end if;
 update link_base_talk_private.messages set body=txt,payload=jsonb_build_object('title',data->>'title'),edited_at=sent,revision=revision+1 where id=mid;
 elsif operation='vote' then
 if msg.kind<>'poll' or coalesce((msg.payload->>'closed')::boolean,false) then raise exception '投票が終了しています。';end if;
 data:=request->'choices';if jsonb_typeof(data) is distinct from 'array' or jsonb_array_length(data)>jsonb_array_length(msg.payload->'options') or (not coalesce((msg.payload->>'multiple')::boolean,false) and jsonb_array_length(data)>1) then raise exception '選択肢を確認してください。';end if;
 for part in select value from jsonb_array_elements(data) loop if jsonb_typeof(part)<>'number' or part::text !~ '^\d+$' or (part::text)::integer<0 or (part::text)::integer>=jsonb_array_length(msg.payload->'options') then raise exception '選択肢を確認してください。';end if;end loop;
 if (select count(distinct value) from jsonb_array_elements(data))<>jsonb_array_length(data) then raise exception '同じ選択肢は一度だけ選んでください。';end if;
 insert into link_base_talk_private.votes values(mid,a,data) on conflict(message,actor) do update set choices=excluded.choices;
 elsif operation='close_poll' then
 if msg.kind<>'poll' or msg.actor<>a then raise exception '投票を作った人だけが終了できます。';end if;
 update link_base_talk_private.messages set payload=jsonb_set(payload,'{closed}','true') where id=mid;
 elsif operation='rsvp' then
 answer:=request->>'answer';if msg.kind<>'event' or answer not in ('yes','maybe','no') or answer is null then raise exception '参加予定を選んでください。';end if;
 insert into link_base_talk_private.rsvps values(mid,a,answer) on conflict(message,actor) do update set answer=excluded.answer;
 else raise exception '未対応の操作です。';end if;
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function link_base_talk_private.api(text,jsonb) from public,anon;
grant execute on function link_base_talk_private.api(text,jsonb) to authenticated;
create function public.link_base_talk_api(operation text,payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select link_base_talk_private.api(operation,payload);
$$;
revoke all on function public.link_base_talk_api(text,jsonb) from public,anon;
grant execute on function public.link_base_talk_api(text,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit) values('link-base-talk-files','link-base-talk-files',false,41943040);
create policy talk_files_insert on storage.objects for insert to authenticated with check(bucket_id='link-base-talk-files' and link_base_talk_private.file_access(name,true));
create policy talk_files_read on storage.objects for select to authenticated using(bucket_id='link-base-talk-files' and link_base_talk_private.file_access(name,false));
-- No direct table writes or object updates/deletes are granted. Unsend removes shared access.
