alter table public.link_base_bgm_tracks add column sort_order integer not null default 101 check(sort_order between 1 and 10000);
update public.link_base_bgm_tracks set sort_order=slot;

create or replace function public.link_base_bgm_api(operation text,payload jsonb default '{}') returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; existing public.link_base_bgm_tracks; available smallint; staff boolean:=coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false);
begin
 if not coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-public',false) then raise exception 'ログインしてください'; end if;
 if operation='list' then
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order,t.slot),'[]') into result from public.link_base_bgm_tracks t;return result;
 elsif operation='reorder' and staff then
  if jsonb_typeof(payload->'paths') is distinct from 'array' or jsonb_typeof(payload->'base_paths') is distinct from 'array' then raise exception '表示順の形式が不正です'; end if;
  perform pg_catalog.pg_advisory_xact_lock(741293510);
  select coalesce(jsonb_agg(t.path order by t.sort_order,t.slot),'[]') into result from public.link_base_bgm_tracks t;
  if result is distinct from payload->'base_paths' then raise exception '曲一覧が更新されています。再読み込みして並べ直してください'; end if;
  if jsonb_array_length(payload->'paths') <> jsonb_array_length(result)
    or exists(select 1 from jsonb_array_elements(payload->'paths') p where jsonb_typeof(p) <> 'string')
    or (select count(distinct p) from jsonb_array_elements_text(payload->'paths') p) <> jsonb_array_length(result)
    or exists(select 1 from jsonb_array_elements_text(payload->'paths') p where not exists(select 1 from public.link_base_bgm_tracks t where t.path=p))
  then raise exception '表示順には登録済みの全曲を一度ずつ指定してください'; end if;
  update public.link_base_bgm_tracks t set sort_order=p.position::integer
   from jsonb_array_elements_text(payload->'paths') with ordinality p(path,position) where t.path=p.path;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order,t.slot),'[]') into result from public.link_base_bgm_tracks t;
  return result;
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
   insert into public.link_base_bgm_tracks(slot,path,title,published,requested,sort_order) values(available,payload->>'path',trim(payload->>'title'),(payload->>'published')::boolean,coalesce((payload->>'requested')::boolean,false),(select coalesce(max(sort_order),0)+1 from public.link_base_bgm_tracks)) returning * into existing;
  end if;
  return to_jsonb(existing);
 else raise exception '許可されていない操作です'; end if;
end $$;
revoke all on function public.link_base_bgm_api(text,jsonb) from public,anon;
grant execute on function public.link_base_bgm_api(text,jsonb) to authenticated;
