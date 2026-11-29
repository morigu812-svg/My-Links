create table public.link_base_bgm_tracks (
 slot smallint primary key check(slot between 1 and 100),
 path text not null unique check(length(path) between 1 and 500 and path ~* '\.mp3$' and path !~ '(^/|(^|/)\.\.(/|$)|[\\?#:]|[[:cntrl:]])'),
 title text not null check(length(trim(title)) between 1 and 80),
 published boolean not null default false,
 requested boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.link_base_bgm_tracks enable row level security;
create policy bgm_read on public.link_base_bgm_tracks for select to authenticated using (
 coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false) or (published and coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-public',false))
);
create policy bgm_admin_insert on public.link_base_bgm_tracks for insert to authenticated with check (coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false));
create policy bgm_admin_update on public.link_base_bgm_tracks for update to authenticated using (coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false)) with check (coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false));
revoke all on public.link_base_bgm_tracks from anon,authenticated;
grant select,insert,update on public.link_base_bgm_tracks to authenticated;
create or replace function public.link_base_bgm_api(operation text,payload jsonb default '{}') returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; existing public.link_base_bgm_tracks; available smallint; staff boolean:=coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false);
begin
 if not coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-public',false) then raise exception 'ログインしてください'; end if;
 if operation='list' then
  select coalesce(jsonb_agg(to_jsonb(t) order by t.slot),'[]') into result from public.link_base_bgm_tracks t;return result;
 elsif operation='save' and staff then
  if jsonb_typeof(payload->'path') is distinct from 'string' or jsonb_typeof(payload->'title') is distinct from 'string' or jsonb_typeof(payload->'published') is distinct from 'boolean' then raise exception '曲の設定を確認してください'; end if;
  if payload ? 'requested' and jsonb_typeof(payload->'requested') is distinct from 'boolean' then raise exception 'リクエスト曲の設定を確認してください'; end if;
  perform pg_catalog.pg_advisory_xact_lock(741293510);
  select * into existing from public.link_base_bgm_tracks where path=payload->>'path';
  if found then
   update public.link_base_bgm_tracks set title=trim(payload->>'title'),published=(payload->>'published')::boolean,requested=case when payload ? 'requested' then (payload->>'requested')::boolean else existing.requested end,updated_at=now() where slot=existing.slot returning * into existing;
  else
   select s::smallint into available from pg_catalog.generate_series(1,100) s where not exists(select 1 from public.link_base_bgm_tracks t where t.slot=s) order by s limit 1;
   if available is null then raise exception '登録できる曲は100曲までです'; end if;
   insert into public.link_base_bgm_tracks(slot,path,title,published,requested) values(available,payload->>'path',trim(payload->>'title'),(payload->>'published')::boolean,coalesce((payload->>'requested')::boolean,false)) returning * into existing;
  end if;
  return to_jsonb(existing);
 else raise exception '許可されていない操作です'; end if;
end $$;
revoke all on function public.link_base_bgm_api(text,jsonb) from public,anon;
grant execute on function public.link_base_bgm_api(text,jsonb) to authenticated;
