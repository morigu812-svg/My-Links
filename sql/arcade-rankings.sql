create schema link_base_arcade;
revoke all on schema link_base_arcade from public;
create table link_base_arcade.players(id uuid primary key,secret_hash bytea not null,nickname text not null check(length(nickname) between 1 and 20),created_at timestamptz not null default now());
create table link_base_arcade.runs(id uuid primary key default gen_random_uuid(),player_id uuid not null references link_base_arcade.players(id),game text not null,mode text not null,started_at timestamptz not null default now(),finished_at timestamptz);
create index arcade_runs_player_time on link_base_arcade.runs(player_id,started_at desc);
create table link_base_arcade.scores(player_id uuid references link_base_arcade.players(id),game text not null,mode text not null,score bigint not null check(score>=0),updated_at timestamptz not null default now(),primary key(player_id,game,mode));
create index arcade_score_ranking on link_base_arcade.scores(game,mode,score desc,updated_at);
alter table link_base_arcade.players enable row level security;
alter table link_base_arcade.runs enable row level security;
alter table link_base_arcade.scores enable row level security;
create function link_base_arcade.valid_mode(g text,m text) returns boolean language sql immutable set search_path='' as $ select case when g in ('shogi','othello','chess') then m ~ '^level-([1-9]|1[0-9]|20)
create function link_base_arcade.begin_run(pid uuid,secret text,nickname text,game text,mode text) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare h bytea;run_id uuid;
begin
 if secret is null or secret !~ '^[0-9a-f]{64}$' or pid is null then raise exception 'プレイヤー情報を確認してください';end if;
 if nickname is null or length(trim(nickname)) not between 1 and 20 or nickname ~ '[[:cntrl:]]' or nickname ~ 'https?://' then raise exception '名前は1〜20文字にしてください';end if;
 if not coalesce(link_base_arcade.valid_mode(game,mode),false) then raise exception 'ゲーム設定を確認してください';end if;
 h:=extensions.digest(secret,'sha256');
 insert into link_base_arcade.players values(pid,h,trim(nickname),now()) on conflict(id) do nothing;
 perform 1 from link_base_arcade.players p where p.id=pid and p.secret_hash=h for update;
 if not found then raise exception 'プレイヤー情報が一致しません';end if;
 if (select count(*) from link_base_arcade.runs r where r.player_id=pid and r.started_at>now()-interval '1 minute')>=30 then raise exception '少し待ってから再開してください';end if;
 update link_base_arcade.players p set nickname=trim(begin_run.nickname) where p.id=pid;
 insert into link_base_arcade.runs(player_id,game,mode) values(pid,game,mode) returning id into run_id;
 return jsonb_build_object('run',run_id);
end $$;
create function link_base_arcade.finish_run(pid uuid,secret text,run uuid,points bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare r link_base_arcade.runs;current_score bigint;cap bigint;
begin
 if not exists(select 1 from link_base_arcade.players p where p.id=pid and p.secret_hash=extensions.digest(secret,'sha256')) then raise exception 'プレイヤー情報が一致しません';end if;
 select * into r from link_base_arcade.runs where id=run and player_id=pid for update;
 if r.id is null then raise exception 'プレイ記録を確認できません';end if;
 if r.finished_at is not null then return jsonb_build_object('saved',true,'duplicate',true);end if;
 if now()-r.started_at<interval '1 second' or now()-r.started_at>interval '24 hours' then raise exception 'このプレイはランキング対象外です';end if;
 cap:=case when r.game in ('shogi','othello','chess') then 1 when r.game='floppy-bird' then 100000 when r.game='garden-gnome' then 1000000 else 1000000000 end;
 if points is null or points<0 or points>cap then raise exception 'スコアを確認してください';end if;
 update link_base_arcade.runs set finished_at=now() where id=run;
 if points>0 then
 insert into link_base_arcade.scores as s(player_id,game,mode,score) values(pid,r.game,r.mode,points)
 on conflict(player_id,game,mode) do update set score=case when excluded.game in ('shogi','othello','chess') then s.score+1 else greatest(s.score,excluded.score) end,updated_at=case when excluded.game in ('shogi','othello','chess') or excluded.score>s.score then now() else s.updated_at end;
 end if;
 select score into current_score from link_base_arcade.scores s where s.player_id=pid and s.game=r.game and s.mode=r.mode;
 return jsonb_build_object('saved',true,'best',coalesce(current_score,0));
end $$;
create function link_base_arcade.ranking(game text,mode text) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
begin
 if not coalesce(link_base_arcade.valid_mode(game,mode),false) then raise exception 'ゲーム設定を確認してください';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select dense_rank() over(order by s.score desc) as rank,p.nickname,s.score,s.updated_at from link_base_arcade.scores s join link_base_arcade.players p on p.id=s.player_id where s.game=game and s.mode=mode order by s.score desc,s.updated_at,p.id limit 50) t),'[]'::jsonb);
end $$;
revoke all on all tables in schema link_base_arcade from public,anon,authenticated;
revoke all on all functions in schema link_base_arcade from public;
grant usage on schema link_base_arcade to anon,authenticated;
grant execute on function link_base_arcade.begin_run(uuid,text,text,text,text),link_base_arcade.finish_run(uuid,text,uuid,bigint),link_base_arcade.ranking(text,text) to anon,authenticated;
create function public.link_base_arcade_begin(pid uuid,secret text,nickname text,game text,mode text) returns jsonb language sql security invoker set search_path='' as $$ select link_base_arcade.begin_run(pid,secret,nickname,game,mode) $$;
create function public.link_base_arcade_finish(pid uuid,secret text,run uuid,points bigint) returns jsonb language sql security invoker set search_path='' as $$ select link_base_arcade.finish_run(pid,secret,run,points) $$;
create function public.link_base_arcade_ranking(game text,mode text) returns jsonb language sql security invoker set search_path='' as $$ select link_base_arcade.ranking(game,mode) $$;
revoke all on function public.link_base_arcade_begin(uuid,text,text,text,text),public.link_base_arcade_finish(uuid,text,uuid,bigint),public.link_base_arcade_ranking(text,text) from public;
grant execute on function public.link_base_arcade_begin(uuid,text,text,text,text),public.link_base_arcade_finish(uuid,text,uuid,bigint),public.link_base_arcade_ranking(text,text) to anon,authenticated;

create policy no_direct_clients on link_base_arcade.players for all to anon,authenticated using (false) with check (false);
create policy no_direct_clients on link_base_arcade.runs for all to anon,authenticated using (false) with check (false);
create policy no_direct_clients on link_base_arcade.scores for all to anon,authenticated using (false) with check (false);
 when g='tetris' then m in ('normal','sand') when g='block-blast' then m in ('classic','gems') when g='floppy2048' then m in ('easy','normal','hard','extreme') when g in ('suika','garden-gnome','pacman','floppy-bird','2048','neon-race','quarry','flow-foundry') then m='normal' else false end $;
create function link_base_arcade.begin_run(pid uuid,secret text,nickname text,game text,mode text) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare h bytea;run_id uuid;
begin
 if secret is null or secret !~ '^[0-9a-f]{64}$' or pid is null then raise exception 'プレイヤー情報を確認してください';end if;
 if nickname is null or length(trim(nickname)) not between 1 and 20 or nickname ~ '[[:cntrl:]]' or nickname ~ 'https?://' then raise exception '名前は1〜20文字にしてください';end if;
 if not coalesce(link_base_arcade.valid_mode(game,mode),false) then raise exception 'ゲーム設定を確認してください';end if;
 h:=extensions.digest(secret,'sha256');
 insert into link_base_arcade.players values(pid,h,trim(nickname),now()) on conflict(id) do nothing;
 perform 1 from link_base_arcade.players p where p.id=pid and p.secret_hash=h for update;
 if not found then raise exception 'プレイヤー情報が一致しません';end if;
 if (select count(*) from link_base_arcade.runs r where r.player_id=pid and r.started_at>now()-interval '1 minute')>=30 then raise exception '少し待ってから再開してください';end if;
 update link_base_arcade.players p set nickname=trim(begin_run.nickname) where p.id=pid;
 insert into link_base_arcade.runs(player_id,game,mode) values(pid,game,mode) returning id into run_id;
 return jsonb_build_object('run',run_id);
end $$;
create function link_base_arcade.finish_run(pid uuid,secret text,run uuid,points bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare r link_base_arcade.runs;current_score bigint;cap bigint;
begin
 if not exists(select 1 from link_base_arcade.players p where p.id=pid and p.secret_hash=extensions.digest(secret,'sha256')) then raise exception 'プレイヤー情報が一致しません';end if;
 select * into r from link_base_arcade.runs where id=run and player_id=pid for update;
 if r.id is null then raise exception 'プレイ記録を確認できません';end if;
 if r.finished_at is not null then return jsonb_build_object('saved',true,'duplicate',true);end if;
 if now()-r.started_at<interval '1 second' or now()-r.started_at>interval '24 hours' then raise exception 'このプレイはランキング対象外です';end if;
 cap:=case when r.game in ('shogi','othello','chess') then 1 when r.game='floppy-bird' then 100000 when r.game='garden-gnome' then 1000000 else 1000000000 end;
 if points is null or points<0 or points>cap then raise exception 'スコアを確認してください';end if;
 update link_base_arcade.runs set finished_at=now() where id=run;
 if points>0 then
 insert into link_base_arcade.scores as s(player_id,game,mode,score) values(pid,r.game,r.mode,points)
 on conflict(player_id,game,mode) do update set score=case when excluded.game in ('shogi','othello','chess') then s.score+1 else greatest(s.score,excluded.score) end,updated_at=case when excluded.game in ('shogi','othello','chess') or excluded.score>s.score then now() else s.updated_at end;
 end if;
 select score into current_score from link_base_arcade.scores s where s.player_id=pid and s.game=r.game and s.mode=r.mode;
 return jsonb_build_object('saved',true,'best',coalesce(current_score,0));
end $$;
create function link_base_arcade.ranking(game text,mode text) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
begin
 if not coalesce(link_base_arcade.valid_mode(game,mode),false) then raise exception 'ゲーム設定を確認してください';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select dense_rank() over(order by s.score desc) as rank,p.nickname,s.score,s.updated_at from link_base_arcade.scores s join link_base_arcade.players p on p.id=s.player_id where s.game=game and s.mode=mode order by s.score desc,s.updated_at,p.id limit 50) t),'[]'::jsonb);
end $$;
revoke all on all tables in schema link_base_arcade from public,anon,authenticated;
revoke all on all functions in schema link_base_arcade from public;
grant usage on schema link_base_arcade to anon,authenticated;
grant execute on function link_base_arcade.begin_run(uuid,text,text,text,text),link_base_arcade.finish_run(uuid,text,uuid,bigint),link_base_arcade.ranking(text,text) to anon,authenticated;
create function public.link_base_arcade_begin(pid uuid,secret text,nickname text,game text,mode text) returns jsonb language sql security invoker set search_path='' as $$ select link_base_arcade.begin_run(pid,secret,nickname,game,mode) $$;
create function public.link_base_arcade_finish(pid uuid,secret text,run uuid,points bigint) returns jsonb language sql security invoker set search_path='' as $$ select link_base_arcade.finish_run(pid,secret,run,points) $$;
create function public.link_base_arcade_ranking(game text,mode text) returns jsonb language sql security invoker set search_path='' as $$ select link_base_arcade.ranking(game,mode) $$;
revoke all on function public.link_base_arcade_begin(uuid,text,text,text,text),public.link_base_arcade_finish(uuid,text,uuid,bigint),public.link_base_arcade_ranking(text,text) from public;
grant execute on function public.link_base_arcade_begin(uuid,text,text,text,text),public.link_base_arcade_finish(uuid,text,uuid,bigint),public.link_base_arcade_ranking(text,text) to anon,authenticated;

create policy no_direct_clients on link_base_arcade.players for all to anon,authenticated using (false) with check (false);
create policy no_direct_clients on link_base_arcade.runs for all to anon,authenticated using (false) with check (false);
create policy no_direct_clients on link_base_arcade.scores for all to anon,authenticated using (false) with check (false);
