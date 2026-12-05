-- LINK BASE: formal change to direct publication for authorized administrators.
-- DATABASE OWNER: apply only after broadcasts.sql, broadcast-approvals.sql,
-- and survey-forms-v2.sql, on the intended database. Review before production.
-- Existing content, responses, pending/rejected records, reviewer privileges,
-- and previous audit records are not changed. Never auto-publish old drafts.
begin;
-- Publication history is append-only for browser roles. Only the highest
-- administrator (separately authenticated reviewer) can read the records.
create table if not exists link_base_forms_private.publication_events (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null,
 kind text not null check(kind in ('notice','survey')),
 title text not null,
 published_at timestamptz not null default clock_timestamp(),
 actor_sub text,
 actor_mailbox text,
 actor_name text,
 reviewer boolean not null
);
alter table link_base_forms_private.publication_events enable row level security;
revoke all on link_base_forms_private.publication_events from public,anon,authenticated;
grant select on link_base_forms_private.publication_events to authenticated;
drop policy if exists publication_events_reviewer_read on link_base_forms_private.publication_events;
create policy publication_events_reviewer_read on link_base_forms_private.publication_events for select to authenticated
 using (coalesce(auth.jwt()->>'link_base_reviewer','false')='true' and coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-public',false));
create or replace function link_base_forms_private.log_publication()
returns trigger language plpgsql security definer set search_path='' as $$
declare claims jsonb:=auth.jwt();
begin
 if new.active and new.approval_status='approved' then
  if tg_op='UPDATE' then
   if old.approval_status='approved' then return new;end if;
  end if;
  insert into link_base_forms_private.publication_events(post_id,kind,title,actor_sub,actor_mailbox,actor_name,reviewer)
  values(new.id,coalesce(to_jsonb(new)->>'kind','survey'),new.title,claims->>'sub',claims->>'link_core_staff_mailbox',claims->>'link_core_staff_name',coalesce(claims->>'link_base_reviewer','false')='true');
 end if;
 return new;
end $$;
revoke all on function link_base_forms_private.log_publication() from public,anon,authenticated;
drop trigger if exists lb_record_publication on public.link_base_broadcasts;
create trigger lb_record_publication after insert or update of approval_status on public.link_base_broadcasts for each row execute function link_base_forms_private.log_publication();
drop trigger if exists lb_record_publication on link_base_forms_private.forms;
create trigger lb_record_publication after insert or update of approval_status on link_base_forms_private.forms for each row execute function link_base_forms_private.log_publication();

-- Require the validated publishing RPC instead of exposing direct table insertion.
drop policy if exists broadcast_submit on public.link_base_broadcasts;
revoke insert on public.link_base_broadcasts from authenticated,anon,public;
-- Validated direct publication: browser roles have no direct table INSERT access.
create or replace function link_base_forms_private.publish_legacy(payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.link_base_broadcasts; q jsonb; claims jsonb:=auth.jwt();
begin
 if auth.uid() is null or claims->>'role' is distinct from 'authenticated'
 or not coalesce(claims->'link_core_topics' ? 'lc-chat-public',false)
 or not (coalesce(claims->'link_core_topics' ? 'lc-chat-direct-admin',false) or coalesce(claims->>'link_base_reviewer','false')='true')
 then raise exception '投稿する権限がありません';end if;
 if coalesce(payload->>'kind','') not in ('notice','survey') then raise exception '投稿種別が不正です';end if;
 if payload->>'kind'='survey' then
 if jsonb_typeof(payload->'questions') is distinct from 'array' or jsonb_array_length(payload->'questions') not between 1 and 20 then raise exception '質問は1〜20問にしてください'; end if;
 for q in select value from jsonb_array_elements(payload->'questions') loop
 if jsonb_typeof(q) is distinct from 'object' or length(trim(coalesce(q->>'title',''))) not between 1 and 300 or q->>'type' not in ('text','choice') or q->>'type' is null then raise exception '質問を確認してください'; end if;
 if q->>'type'='choice' and (jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options') not between 2 and 10) then raise exception '選択肢は2〜10個にしてください'; end if;
 end loop; end if;
 insert into public.link_base_broadcasts(kind,title,body,questions,active,approval_status) values(payload->>'kind',trim(payload->>'title'),coalesce(payload->>'body',''),case when payload->>'kind'='survey' then payload->'questions' else '[]' end,true,'approved') returning * into b; return to_jsonb(b);
end $$;
revoke all on function link_base_forms_private.publish_legacy(jsonb) from public,anon,authenticated;
grant execute on function link_base_forms_private.publish_legacy(jsonb) to authenticated;

create or replace function public.link_base_broadcast_api(operation text,payload jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
#variable_conflict use_column
declare result jsonb; b public.link_base_broadcasts; q jsonb; a jsonb; n integer:=0; reviewer boolean:=coalesce((auth.jwt()->>'link_base_reviewer')::boolean,false); staff boolean:=coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-direct-admin',false);
begin
 if not coalesce(auth.jwt()->'link_core_topics' ? 'lc-chat-public',false) then raise exception 'ログインしてください'; end if;
 staff:=staff or reviewer;
 if operation='list' then
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') into result from (
 select b.*,exists(select 1 from public.link_base_survey_answers r where r.broadcast_id=b.id and r.browser_id=auth.jwt()->>'link_core_visitor_browser') answered,
 (select count(*) from public.link_base_survey_answers r where r.broadcast_id=b.id) response_count
 from public.link_base_broadcasts b order by b.created_at desc limit 100) t; return result;
 elsif operation='publication_policy' and staff then return '{"direct_publish":true}'::jsonb;
 elsif operation='publication_history' and reviewer then
  select coalesce(jsonb_agg(to_jsonb(t) order by t.published_at desc),'[]') into result from
  (select post_id,kind,title,published_at,actor_name,actor_mailbox,actor_sub,reviewer from link_base_forms_private.publication_events order by published_at desc limit 200) t;
  return result;
 elsif operation='publish' and staff then
  return link_base_forms_private.publish_legacy(payload);
 elsif operation='approve' and reviewer then update public.link_base_broadcasts set active=true,approval_status='approved',created_at=now() where id=(payload->>'id')::uuid and approval_status='pending'; return 'true';
 elsif operation='reject' and reviewer then update public.link_base_broadcasts set active=false,approval_status='rejected' where id=(payload->>'id')::uuid and approval_status='pending'; return 'true';
 elsif operation='close' and reviewer then update public.link_base_broadcasts set active=false where id=(payload->>'id')::uuid; return 'true';
 elsif operation='results' and staff then
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') into result from (select answers,created_at from public.link_base_survey_answers where broadcast_id=(payload->>'id')::uuid order by created_at desc limit 2000) t; return result;
 elsif operation='answer' then
 select * into b from public.link_base_broadcasts where id=(payload->>'id')::uuid and active and kind='survey';
 if b.id is null then raise exception '受付が終了しています'; end if;
 if jsonb_typeof(payload->'answers') is distinct from 'array' or jsonb_array_length(payload->'answers')<>jsonb_array_length(b.questions) then raise exception 'すべての質問に回答してください'; end if;
 for q in select value from jsonb_array_elements(b.questions) loop
 a:=payload->'answers'->n; n:=n+1;
 if jsonb_typeof(a) is distinct from 'string' or length(trim(a#>>'{}')) not between 1 and 2000 then raise exception '回答は1〜2000文字にしてください'; end if;
 if q->>'type'='choice' and not (q->'options' ? (a#>>'{}')) then raise exception '選択肢を選んでください'; end if;
 end loop;
 insert into public.link_base_survey_answers(broadcast_id,answers) values(b.id,payload->'answers'); return 'true';
 else raise exception '許可されていない操作です'; end if;
end $$;

create or replace function link_base_forms_private.api(operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare claims jsonb:=auth.jwt(); staff boolean; reviewer boolean; browser text; f link_base_forms_private.forms; r link_base_forms_private.responses; result jsonb; cleaned jsonb; settings jsonb; sections jsonb; g jsonb; q jsonb; k text; gradeval jsonb; p numeric; rid uuid; submission_id uuid; limit_rows int:=200; cursor_at timestamptz; cursor_id uuid;
begin
 if auth.uid() is null or claims->>'role' is distinct from 'authenticated' or not coalesce(claims->'link_core_topics' ? 'lc-chat-public',false) then raise exception 'ログインしてください';end if;
 reviewer:=coalesce(claims->>'link_base_reviewer','false')='true';
 staff:=reviewer or coalesce(claims->'link_core_topics' ? 'lc-chat-direct-admin',false);
 browser:=claims->>'link_core_visitor_browser';
 if not staff and coalesce(browser,'') !~ '^[A-Za-z0-9_-]{8,100}$' then
  if operation='list' then return '[]';end if;
  raise exception '回答者を確認できません';
 end if;
 if operation='list' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into result from (
   select z.id,'survey' kind,true form_v2,z.title,z.body,'[]'::jsonb questions,z.active,z.approval_status,z.created_at,
    link_base_forms_private.open_now(z) accepting,
    coalesce((z.settings->>'multiple')::boolean,false) multiple,
    coalesce((z.settings->>'edit')::boolean,false) editable,
    exists(select 1 from link_base_forms_private.responses a where a.form_id=z.id and a.browser_id=browser) answered,
    case when staff then (select count(*) from link_base_forms_private.responses a where a.form_id=z.id) else 0 end response_count
   from link_base_forms_private.forms z where staff or link_base_forms_private.open_now(z) or (z.approval_status='approved' and exists(select 1 from link_base_forms_private.responses a where a.form_id=z.id and a.browser_id=browser))
   order by z.created_at desc limit 100) x;
  return result;
 elsif operation='publish' and staff then
  sections:=payload->'sections';settings:=payload->'settings';
  perform link_base_forms_private.validate_definition(sections,settings);
  insert into link_base_forms_private.forms(title,body,sections,settings,active,approval_status)
  values(btrim(payload->>'title'),coalesce(payload->>'body',''),sections,settings,true,'approved') returning * into f;
  return jsonb_build_object('id',f.id,'active',f.active,'approval_status',f.approval_status);
 end if;
 if operation in ('answer','grade','approve','reject','close','reopen') then
  select * into f from link_base_forms_private.forms where id=(payload->>'id')::uuid for update;
 else
  select * into f from link_base_forms_private.forms where id=(payload->>'id')::uuid;
 end if;
 if f.id is null then raise exception 'フォームが見つかりません';end if;
 if not staff and not link_base_forms_private.open_now(f) and not (operation='get' and f.approval_status='approved' and exists(select 1 from link_base_forms_private.responses a where a.form_id=f.id and a.browser_id=browser)) then raise exception '受付が終了しています';end if;
 if operation='get' then
  if staff then return to_jsonb(f);end if;
  select * into r from link_base_forms_private.responses where form_id=f.id and browser_id=browser order by created_at desc,id desc limit 1;
  result:=jsonb_build_object('id',f.id,'title',f.title,'body',f.body,'settings',f.settings,'sections',link_base_forms_private.public_sections(f.sections),'answered',r.id is not null,'accepting',link_base_forms_private.open_now(f));
  if r.id is not null then
   result:=result||jsonb_build_object('responseId',r.id,'answers',case when coalesce((f.settings->>'edit')::boolean,false) then r.answers else '{}'::jsonb end);
   g:=link_base_forms_private.visible_grade(f,r);
   if g is not null then result:=result||jsonb_build_object('grade',g);end if;
  end if;
  return result;
 elsif operation='approve' and reviewer and f.approval_status='pending' then
  update link_base_forms_private.forms set active=true,approval_status='approved',created_at=now() where id=f.id;return 'true';
 elsif operation='reject' and reviewer and f.approval_status='pending' then
  update link_base_forms_private.forms set active=false,approval_status='rejected' where id=f.id;return 'true';
 elsif operation in ('close','reopen') and reviewer and f.approval_status='approved' then
  update link_base_forms_private.forms set active=(operation='reopen') where id=f.id;return 'true';
 elsif operation='answer' and not staff then
  cleaned:=link_base_forms_private.submission(f.sections,payload->'answers');
  rid:=nullif(payload->>'responseId','')::uuid;
  submission_id:=nullif(payload->>'requestId','')::uuid;
  if submission_id is null then raise exception '送信IDが必要です';end if;
  -- Per-form lock serializes submissions, edits and the single-response check.
  select * into r from link_base_forms_private.responses a where a.form_id=f.id and a.browser_id=browser and a.request_id=submission_id;
  if r.id is not null then
   if r.answers<>cleaned or (rid is not null and rid<>r.id) then raise exception '送信IDが既に使用されています';end if;
   result:=jsonb_build_object('id',r.id);g:=link_base_forms_private.visible_grade(f,r);
   if g is not null then result:=result||jsonb_build_object('grade',g);end if;
   return result;
  end if;
  if rid is not null then
   if not coalesce((f.settings->>'edit')::boolean,false) then raise exception '回答の編集は許可されていません';end if;
   update link_base_forms_private.responses set answers=cleaned,request_id=submission_id,grades='{}',released=false,updated_at=now()
   where id=rid and form_id=f.id and browser_id=browser returning * into r;
   if r.id is null then raise exception '回答が見つかりません';end if;
  else
   if not coalesce((f.settings->>'multiple')::boolean,false) and exists(select 1 from link_base_forms_private.responses where form_id=f.id and browser_id=browser) then raise exception '回答済みです';end if;
   insert into link_base_forms_private.responses(form_id,browser_id,request_id,answers) values(f.id,browser,submission_id,cleaned) returning * into r;
  end if;
  result:=jsonb_build_object('id',r.id);
  if coalesce((f.settings->>'quiz')::boolean,false) then
   g:=link_base_forms_private.grade(f,r,coalesce((f.settings->>'showCorrect')::boolean,false));
   if not coalesce((f.settings->>'manualRelease')::boolean,false) and (g->>'pending')::int=0 then
    update link_base_forms_private.responses set released=true where id=r.id returning * into r;
    result:=result||jsonb_build_object('grade',link_base_forms_private.visible_grade(f,r));
   end if;
  end if;
  return result;
 elsif operation='results' and staff then
  cursor_at:=nullif(payload->>'beforeAt','')::timestamptz;cursor_id:=nullif(payload->>'beforeId','')::uuid;
  select coalesce(jsonb_agg(jsonb_build_object('id',z.id,'answers',z.answers,'created_at',z.created_at,'updated_at',z.updated_at,'released',z.released,'grade',case when coalesce((f.settings->>'quiz')::boolean,false) then link_base_forms_private.grade(f,z,true) else null end) order by z.created_at desc,z.id desc),'[]') into result
  from (select * from link_base_forms_private.responses a where a.form_id=f.id and (cursor_at is null or (a.created_at,a.id)<(cursor_at,cursor_id)) order by a.created_at desc,a.id desc limit limit_rows) z;
  return jsonb_build_object('rows',result,'total',(select count(*) from link_base_forms_private.responses where form_id=f.id));
 elsif operation='grade' and staff and coalesce((f.settings->>'quiz')::boolean,false) then
  select * into r from link_base_forms_private.responses where form_id=f.id and id=(payload->>'responseId')::uuid;
  if r.id is null then raise exception '回答が見つかりません';end if;
  g:=coalesce(payload->'grades','{}');
  if jsonb_typeof(g)<>'object' or octet_length(g::text)>200000 then raise exception '採点形式を確認してください';end if;
  for k,gradeval in select key,value from jsonb_each(g) loop
   select qq.value into q from jsonb_array_elements(f.sections) ss(value) cross join lateral jsonb_array_elements(ss.value->'questions') qq(value) where qq.value->>'id'=k;
   if q is null or not(r.answers ? k) or jsonb_typeof(gradeval->'points') is distinct from 'number' then raise exception '採点対象を確認してください';end if;
   p:=(gradeval->>'points')::numeric;
   if p<0 or p>coalesce((q->>'points')::int,0) or char_length(coalesce(gradeval->>'feedback',''))>1000 then raise exception '点数・フィードバックを確認してください';end if;
  end loop;
  r.grades:=g;
  result:=link_base_forms_private.grade(f,r,true);
  if coalesce((payload->>'release')::boolean,false) and (result->>'pending')::int>0 then raise exception '未採点の質問があります';end if;
  update link_base_forms_private.responses set grades=g,released=coalesce((payload->>'release')::boolean,false) where id=r.id;
  return result;
 end if;
 raise exception '許可されていない操作です';
end $$;

create or replace function public.link_base_forms_api(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a jsonb;b jsonb;
begin
 if operation='list_all' then
  a:=link_base_forms_private.api('list','{}');b:=public.link_base_broadcast_api('list','{}');
  return jsonb_build_object('version',2,'direct_publish',true,'items',(select coalesce(jsonb_agg(value order by value->>'created_at' desc),'[]') from jsonb_array_elements(a||b)));
 end if;
 return link_base_forms_private.api(operation,payload);
end $$;
revoke all on function public.link_base_forms_api(text,jsonb) from public,anon;
grant execute on function public.link_base_forms_api(text,jsonb) to authenticated;

commit;
