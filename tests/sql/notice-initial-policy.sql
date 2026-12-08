-- Test an operator's first deployment, then simulate a repeated deployment.
begin;
\ir ../../supabase/migrations/20261208000200_initialize_staff_notice_policy.sql
\ir ../../supabase/migrations/20261208000200_initialize_staff_notice_policy.sql
do $$ begin
  assert (select enabled from link_base_notice_private.settings where singleton);
  assert (select count(*)=1 from link_base_notice_private.history where action='enable' and actor_id='db:' || session_user);
end $$;
set local role authenticated;
do $$
declare
  notice jsonb := '{"id":"27dfe9b0-b6ec-4e10-83f0-295a3991c066","title":"利用時間","body":"今日は17時までです。"}';
  survey jsonb := '{"kind":"survey","title":"アンケート","body":"","questions":[{"type":"text","title":"回答"}]}';
begin
  perform set_config('request.jwt.claims','{"sub":"staff","link_core_topics":["lc-chat-public","lc-chat-direct-admin"]}',true);
  assert public.link_base_notice_publishing('publish',notice)->'published'='true'::jsonb;
  assert public.link_base_broadcast_api('publish',survey)->>'approval_status'='pending';
  perform set_config('request.jwt.claims','{"sub":"reader","link_core_topics":["lc-chat-public"]}',true);
  assert jsonb_array_length(public.link_base_broadcast_api('list'))=1;
  perform set_config('request.jwt.claims','{"sub":"reviewer","link_core_topics":["lc-chat-public"],"link_base_reviewer":true}',true);
  perform public.link_base_notice_publishing('disable');
end $$;
reset role;
\ir ../../supabase/migrations/20261208000200_initialize_staff_notice_policy.sql
do $$ begin
  assert not (select enabled from link_base_notice_private.settings where singleton);
  assert (select count(*)=1 from link_base_notice_private.history where action='enable');
end $$;
rollback;
