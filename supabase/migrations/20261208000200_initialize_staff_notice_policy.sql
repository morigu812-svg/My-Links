-- Applied by the database deployment role. Ordinary application sessions cannot
-- edit these private tables. Preserve any subsequent explicit policy decision.
do $$
begin
  perform 1 from link_base_notice_private.settings where singleton for update;
  if not found then raise exception 'お知らせの設定が見つかりません'; end if;
  if exists (
    select 1 from link_base_notice_private.history where action in ('enable','disable')
  ) then return; end if;

  update link_base_notice_private.settings set enabled=true where singleton and not enabled;
  if found then
    insert into link_base_notice_private.history (action,actor,actor_id)
      values ('enable','データベース初期設定','db:' || session_user);
  end if;
end $$;
