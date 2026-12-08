-- Run against the fixture database, after both existing broadcast migrations.
begin;
set local role authenticated;
do $$
declare
  visitor jsonb := '{"sub":"visitor-fixture","link_core_topics":["lc-chat-public"]}';
  staff jsonb := '{"sub":"staff-session","link_core_topics":["lc-chat-public","lc-chat-direct-admin"],"link_core_staff_mailbox":"staff-fixture","link_core_staff_name":"担当者"}';
  reviewer jsonb := '{"sub":"reviewer-session","link_core_topics":["lc-chat-public"],"link_base_reviewer":true}';
  draft jsonb := '{"id":"22e08c28-879f-45ad-b7f1-dcd42232bedf","title":"利用時間","body":"今日は17時までです。"}';
  survey jsonb := '{"kind":"survey","title":"質問","body":"","questions":[{"type":"text","title":"回答"}]}';
  rows jsonb;
  action text;
begin
  perform set_config('request.jwt.claims',visitor::text,true);
  foreach action in array array['status','enable','publish','history','disable'] loop
    begin perform public.link_base_notice_publishing(action,draft); raise exception 'unexpected visitor access %',action;
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claims',staff::text,true);
  assert public.link_base_notice_publishing('status')->'enabled'='false'::jsonb;
  foreach action in array array['enable','disable','history','publish'] loop
    begin perform public.link_base_notice_publishing(action,draft); raise exception 'unexpected staff access %',action;
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claims',reviewer::text,true);
  perform public.link_base_notice_publishing('enable');
  perform public.link_base_notice_publishing('enable');
  perform set_config('request.jwt.claims',staff::text,true);
  assert public.link_base_notice_publishing('publish',draft)->>'id'=draft->>'id';
  assert public.link_base_notice_publishing('publish',draft)->'published'='true'::jsonb;
  assert public.link_base_broadcast_api('publish',survey)->>'approval_status'='pending';
  perform set_config('request.jwt.claims',visitor::text,true);
  rows:=public.link_base_broadcast_api('list');
  assert jsonb_array_length(rows)=1 and rows->0->>'kind'='notice' and rows->0->>'id'=draft->>'id';
  assert not (rows->0 ? 'actor_id');
  perform set_config('request.jwt.claims',reviewer::text,true);
  rows:=public.link_base_notice_publishing('history');
  assert jsonb_array_length(rows)=2 and rows->0->>'actor_id'='staff-fixture' and rows->0->>'actor'='担当者';
  perform public.link_base_notice_publishing('disable');
  perform set_config('request.jwt.claims',staff::text,true);
  begin perform public.link_base_notice_publishing('publish',draft); raise exception 'published after revoke';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
