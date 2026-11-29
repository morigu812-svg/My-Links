-- Only aggregate counts are returned. Raw event IDs and session-writer hashes stay private.
create schema if not exists link_base_music_private;
revoke all on schema link_base_music_private from public,anon;
grant usage on schema link_base_music_private to authenticated;
create table link_base_music_private.play_events (
 id uuid primary key, path text not null references public.link_base_bgm_tracks(path),
 writer text not null, played_at timestamptz not null default now()
);
create index bgm_play_writer_recent on link_base_music_private.play_events(writer,path,played_at desc);
create table link_base_music_private.play_daily (
 path text not null references public.link_base_bgm_tracks(path), day date not null,
 plays bigint not null default 0 check(plays>=0), last_played timestamptz not null,
 primary key(path,day)
);
alter table link_base_music_private.play_events enable row level security;
alter table link_base_music_private.play_daily enable row level security;
revoke all on all tables in schema link_base_music_private from public,anon,authenticated;
create function link_base_music_private.plays_api(operation text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 staff boolean:=coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false);
 session_writer text:=auth.jwt()->>'link_core_writer';
 track_path text:=payload->>'path'; event_id uuid; existing record;
 jst_today date:=(now() at time zone 'Asia/Tokyo')::date;
 days integer:=30; counted boolean:=false; result jsonb; daily jsonb;
begin
 if auth.uid() is null or not coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-public',false) then raise exception 'ログインしてください'; end if;
 if operation='record' then
  if staff then return jsonb_build_object('recorded',false); end if;
  if session_writer is null or session_writer !~ '^[0-9a-f]{64}$' then raise exception '再生記録の認証を確認してください'; end if;
  if not exists(select 1 from public.link_base_bgm_tracks where path=track_path and published) then raise exception 'この曲は公開されていません'; end if;
  if coalesce(payload->>'playId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception '再生IDが不正です'; end if;
  event_id:=(payload->>'playId')::uuid;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bgm:'||session_writer,0));
  select * into existing from link_base_music_private.play_events where id=event_id;
  if found then
   if existing.writer<>session_writer or existing.path<>track_path then raise exception '再生IDが重複しています'; end if;
  elsif not exists(select 1 from link_base_music_private.play_events e where e.writer=session_writer and e.path=track_path and e.played_at>now()-interval '10 seconds') then
   insert into link_base_music_private.play_events(id,path,writer) values(event_id,track_path,session_writer);
   insert into link_base_music_private.play_daily(path,day,plays,last_played) values(track_path,jst_today,1,now())
    on conflict(path,day) do update set plays=link_base_music_private.play_daily.plays+1,last_played=excluded.last_played;
   counted:=true;
  end if;
  return jsonb_build_object('recorded',counted,'path',track_path,'total',coalesce((select sum(plays) from link_base_music_private.play_daily where path=track_path),0));
 elsif operation='counts' then
  select coalesce(jsonb_agg(jsonb_build_object('path',t.path,'total',coalesce(s.total,0)) order by t.slot),'[]') into result
   from public.link_base_bgm_tracks t left join (select path,sum(plays) total from link_base_music_private.play_daily group by path) s using(path)
   where staff or t.published;
  return result;
 elsif operation='analytics' and staff then
  if coalesce(payload->>'days','30') not in ('7','30','90') then raise exception '集計期間を確認してください'; end if;
  days:=coalesce(payload->>'days','30')::integer;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.period desc,r.total desc,r.slot),'[]') into result from (
   select t.slot,t.path,t.title,t.published,coalesce(sum(d.plays),0) total,
    coalesce(sum(d.plays) filter(where d.day>=jst_today-(days-1)),0) period,
    coalesce(sum(d.plays) filter(where d.day=jst_today),0) today,max(d.last_played) last_played
   from public.link_base_bgm_tracks t left join link_base_music_private.play_daily d using(path) group by t.slot,t.path,t.title,t.published
  ) r;
  select jsonb_agg(jsonb_build_object('day',g.day::date,'plays',coalesce(s.plays,0)) order by g.day) into daily
   from pg_catalog.generate_series((jst_today-(days-1))::timestamp,jst_today::timestamp,interval '1 day') g(day)
   left join (select day,sum(plays) plays from link_base_music_private.play_daily where day>=jst_today-(days-1) group by day) s on s.day=g.day::date;
  return jsonb_build_object('tracks',result,'daily',daily,'days',days,'timezone','Asia/Tokyo','since',(select min(day) from link_base_music_private.play_daily));
 else raise exception '許可されていない操作です'; end if;
end $$;
revoke all on function link_base_music_private.plays_api(text,jsonb) from public,anon;
grant execute on function link_base_music_private.plays_api(text,jsonb) to authenticated;
create function public.link_base_bgm_plays_api(operation text,payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select link_base_music_private.plays_api(operation,payload)$$;
revoke all on function public.link_base_bgm_plays_api(text,jsonb) from public,anon;
grant execute on function public.link_base_bgm_plays_api(text,jsonb) to authenticated;
