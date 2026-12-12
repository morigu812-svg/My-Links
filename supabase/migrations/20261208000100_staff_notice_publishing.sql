-- The existing broadcast API continues to handle requests, surveys and review.
-- This separate entry point is enabled only by a signed reviewer session.
do $$ begin
  if to_regprocedure('public.link_base_broadcast_api(text,jsonb)') is null or not exists (
    select 1 from information_schema.columns where table_schema='public'
      and table_name='link_base_broadcasts' and column_name='approval_status'
  ) then raise exception 'お知らせの承認機能が設定されているデータベースを指定してください'; end if;
end $$;

create schema if not exists link_base_notice_private;
revoke all on schema link_base_notice_private from public, anon, authenticated;

create table if not exists link_base_notice_private.settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into link_base_notice_private.settings (singleton) values (true)
on conflict (singleton) do nothing;

create table if not exists link_base_notice_private.history (
  event_id bigint generated always as identity primary key,
  action text not null check (action in ('enable','disable','publish')),
  notice_id uuid unique,
  actor text not null,
  actor_id text not null,
  title text,
  occurred_at timestamptz not null default clock_timestamp()
);
revoke all on all tables in schema link_base_notice_private from public, anon, authenticated;

create or replace function public.link_base_notice_publishing(operation text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  claims jsonb := auth.jwt();
  reviewer boolean := coalesce((claims->>'link_base_reviewer')::boolean,false);
  staff boolean := coalesce(claims->'link_core_topics' ? 'lc-chat-direct-admin',false);
  publisher_id text := coalesce(nullif(claims->>'link_core_staff_mailbox',''),claims->>'sub');
  actor_name text := coalesce(nullif(claims->>'link_core_staff_name',''),case when reviewer then '最高管理者' else '管理者' end);
  allowed boolean;
  requested_id uuid;
  notice_title text;
  notice_body text;
  result jsonb;
begin
  if not (staff or reviewer) or publisher_id is null
     or not coalesce(claims->'link_core_topics' ? 'lc-chat-public',false) then
    raise exception '管理者ログインが必要です' using errcode='42501';
  end if;

  if operation='status' then
    select enabled into strict allowed from link_base_notice_private.settings where singleton;
    return jsonb_build_object('enabled',allowed);
  elsif reviewer and operation in ('enable','disable') then
    update link_base_notice_private.settings set enabled=(operation='enable')
      where singleton and enabled is distinct from (operation='enable');
    if found then
      insert into link_base_notice_private.history(action,actor,actor_id) values(operation,actor_name,publisher_id);
    end if;
    return jsonb_build_object('enabled',operation='enable');
  elsif reviewer and operation='history' then
    select coalesce(jsonb_agg(to_jsonb(h) order by h.event_id desc),'[]'::jsonb) into result
      from (select event_id,action,notice_id,actor,actor_id,title,occurred_at
            from link_base_notice_private.history order by event_id desc limit 100) h;
    return result;
  elsif operation='publish' then
    requested_id := (payload->>'id')::uuid;
    notice_title := btrim(payload->>'title');
    notice_body := btrim(payload->>'body');
    if requested_id is null or jsonb_typeof(payload->'title') is distinct from 'string'
       or jsonb_typeof(payload->'body') is distinct from 'string'
       or length(notice_title) not between 1 and 120 or length(notice_body) not between 1 and 10000 then
      raise exception '題名と本文を確認してください';
    end if;
    -- A simultaneous revoke takes effect in a defined order with publication.
    select enabled into strict allowed from link_base_notice_private.settings where singleton for share;
    if not allowed then raise exception '直接公開は無効です。画面を開き直して承認を申請してください' using errcode='42501'; end if;

    insert into public.link_base_broadcasts(id,kind,title,body,questions,active,approval_status)
      values(requested_id,'notice',notice_title,notice_body,'[]'::jsonb,true,'approved')
      on conflict (id) do nothing;
    if found then
      insert into link_base_notice_private.history(action,notice_id,actor,actor_id,title)
        values('publish',requested_id,actor_name,publisher_id,notice_title);
    elsif not exists (
      select 1 from link_base_notice_private.history h join public.link_base_broadcasts b on b.id=h.notice_id
      where h.notice_id=requested_id and h.actor_id=publisher_id and b.title=notice_title and b.body=notice_body
    ) then
      raise exception 'この送信はすでに処理されています。一覧を確認してください';
    end if;
    return jsonb_build_object('id',requested_id,'published',true);
  end if;
  raise exception 'この操作には最高管理者の権限が必要です' using errcode='42501';
end $$;

revoke all on function public.link_base_notice_publishing(text,jsonb) from public, anon;
grant execute on function public.link_base_notice_publishing(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
