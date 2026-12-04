-- Additive LINK BASE Forms v2. Run only on the intended test database after
-- broadcasts.sql and broadcast-approvals.sql. Existing tables/data are untouched.
begin;
create schema if not exists link_base_forms_private;
revoke all on schema link_base_forms_private from public,anon,authenticated;
create table if not exists link_base_forms_private.forms (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(title) between 1 and 120),
 body text not null default '' check(char_length(body)<=10000),
 sections jsonb not null,
 settings jsonb not null,
 approval_status text not null default 'pending' check(approval_status in ('pending','approved','rejected')),
 active boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists link_base_forms_private.responses (
 id uuid primary key default gen_random_uuid(),
 form_id uuid not null references link_base_forms_private.forms(id),
 browser_id text not null,
 request_id uuid not null default gen_random_uuid(),
 answers jsonb not null,
 grades jsonb not null default '{}',
 released boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(form_id,browser_id,request_id)
);
alter table link_base_forms_private.responses add column if not exists request_id uuid not null default gen_random_uuid();
create unique index if not exists lb_forms_request_unique on link_base_forms_private.responses(form_id,browser_id,request_id);
create index if not exists lb_forms_response_lookup on link_base_forms_private.responses(form_id,browser_id,created_at desc);
alter table link_base_forms_private.forms enable row level security;
alter table link_base_forms_private.responses enable row level security;
revoke all on all tables in schema link_base_forms_private from public,anon,authenticated;
-- No table grants or policies for browser roles. All access is through the checked API.
create or replace function link_base_forms_private.open_now(f link_base_forms_private.forms)
returns boolean language sql stable set search_path='' as $$
 select f.active and f.approval_status='approved'
 and (nullif(f.settings->>'startsAt','') is null or now()>= (f.settings->>'startsAt')::timestamptz)
 and (nullif(f.settings->>'endsAt','') is null or now()< (f.settings->>'endsAt')::timestamptz)
$$;
create or replace function link_base_forms_private.valid_options(v jsonb,lo int,hi int)
returns boolean language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(v) is distinct from 'array' then return false; end if;
 return jsonb_array_length(v) between lo and hi
 and not exists(select 1 from jsonb_array_elements(v) x(value)
 where jsonb_typeof(x.value)<>'string' or char_length(btrim(x.value#>>'{}')) not between 1 and 200 or btrim(x.value#>>'{}')<>x.value#>>'{}')
 and (select count(distinct x.value) from jsonb_array_elements(v) x(value))=jsonb_array_length(v);
end $$;
-- Answers are normalized here, not trusted from HTML validation.
create or replace function link_base_forms_private.answer_value(q jsonb,a jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare t text:=q->>'type'; v text; n numeric; rowname text; entry jsonb; val jsonb; clean jsonb:='{}'; used text[]:='{}'; opt text; countv int; rule jsonb:=coalesce(q->'validation','{}');
begin
 if a is null or a='null'::jsonb or a='""'::jsonb or a='[]'::jsonb or a='{}'::jsonb then
  if coalesce((q->>'required')::boolean,true) then raise exception '必須の質問: %',q->>'title';end if;
  return 'null';
 end if;
 if t='checkbox' then
  if jsonb_typeof(a)<>'array' then raise exception '複数選択の形式が不正です';end if;
  countv:=jsonb_array_length(a);
  if countv>30 or (select count(distinct x.value) from jsonb_array_elements(a) x(value))<>countv then raise exception '選択内容が不正です';end if;
  for entry in select value from jsonb_array_elements(a) loop
   if jsonb_typeof(entry)<>'string' or not (q->'options' ? (entry#>>'{}')) then raise exception '選択肢を確認してください';end if;
  end loop;
  if countv<coalesce((rule->>'minSelect')::int,0) or countv>coalesce((rule->>'maxSelect')::int,30) then raise exception '選択数を確認してください';end if;
  return (select coalesce(jsonb_agg(x.value order by x.value),'[]') from jsonb_array_elements(a) x(value));
 elsif t in ('grid','checkboxgrid') then
  if jsonb_typeof(a)<>'object' or exists(select 1 from jsonb_object_keys(a) k where not (q->'rows' ? k)) then raise exception 'グリッドの行が不正です';end if;
  for rowname in select jsonb_array_elements_text(q->'rows') loop
   entry:=a->rowname;
   if entry is null or entry='null' or entry='""' or entry='[]' then
    if coalesce((q->>'required')::boolean,true) then raise exception '各行に回答してください';end if;
    continue;
   end if;
   if t='grid' then
    if jsonb_typeof(entry)<>'string' or not(q->'columns' ? (entry#>>'{}')) then raise exception '列を確認してください';end if;
    val:=entry;
    opt:=entry#>>'{}';
    if coalesce((q->>'uniqueColumns')::boolean,false) and opt=any(used) then raise exception '同じ列は1回だけ選択できます';end if;
    used:=array_append(used,opt);
   else
    if jsonb_typeof(entry)<>'array' or jsonb_array_length(entry)>20 or (select count(distinct x.value) from jsonb_array_elements(entry) x(value))<>jsonb_array_length(entry) then raise exception '複数選択の列が不正です';end if;
    for val in select value from jsonb_array_elements(entry) loop
     if jsonb_typeof(val)<>'string' or not(q->'columns' ? (val#>>'{}')) then raise exception '列を確認してください';end if;
     opt:=val#>>'{}';
     if coalesce((q->>'uniqueColumns')::boolean,false) and opt=any(used) then raise exception '同じ列は1回だけ選択できます';end if;
     used:=array_append(used,opt);
    end loop;
    select jsonb_agg(x.value order by x.value) into val from jsonb_array_elements(entry) x(value);
   end if;
   clean:=clean||jsonb_build_object(rowname,val);
  end loop;
  if clean='{}' and coalesce((q->>'required')::boolean,true) then raise exception '回答してください';end if;
  return clean;
 elsif t in ('scale','rating') then
  if jsonb_typeof(a)<>'number' then raise exception '評価の形式が不正です';end if;
  n:=(a#>>'{}')::numeric;
  if n<>trunc(n) or n<coalesce((q->>'min')::int,1) or n>coalesce((q->>'max')::int,5) then raise exception '評価の範囲を確認してください';end if;
  return to_jsonb(n::int);
 end if;
 if jsonb_typeof(a)<>'string' then raise exception '回答形式が不正です';end if;
 v:=btrim(a#>>'{}');
 if v='' then
  if coalesce((q->>'required')::boolean,true) then raise exception '必須の質問: %',q->>'title';end if;
  return 'null';
 end if;
 if char_length(v)>(case when t='paragraph' then 5000 else 2000 end) then raise exception '回答が長すぎます';end if;
 if t in ('choice','dropdown') and not(q->'options' ? v) then raise exception '選択肢を確認してください';end if;
 if t='short' and v ~ E'[\\r\\n]' then raise exception '1行で回答してください';end if;
 if t='date' then
  if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or to_char(v::date,'YYYY-MM-DD')<>v then raise exception '日付を確認してください';end if;
 elsif t='time' and v !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '時刻を確認してください';
 elsif t='duration' and v !~ '^[0-9]{1,3}:[0-5][0-9]:[0-5][0-9]$' then raise exception '時間は時:分:秒で入力してください';end if;
 if t in ('short','paragraph') then
  if char_length(v)<coalesce((rule->>'minLength')::int,0) or char_length(v)>coalesce((rule->>'maxLength')::int,5000) then raise exception '文字数を確認してください';end if;
  if rule ? 'contains' and strpos(v,rule->>'contains')=0 then raise exception '指定された文字を含めてください';end if;
  if rule->>'format'='email' and v !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'メールアドレス形式を確認してください';end if;
  if rule->>'format'='url' and v !~ '^https?://[^[:space:]]+$' then raise exception 'URL形式を確認してください';end if;
  if rule->>'format'='number' or rule ? 'minNumber' or rule ? 'maxNumber' then
   if v !~ '^[+-]?[0-9]{1,20}(\.[0-9]{1,12})?$' then raise exception '数値を入力してください';end if;
   n:=v::numeric;
   if (rule ? 'minNumber' and n<(rule->>'minNumber')::numeric) or (rule ? 'maxNumber' and n>(rule->>'maxNumber')::numeric) then raise exception '数値の範囲を確認してください';end if;
  end if;
 end if;
 return to_jsonb(v);
end $$;
create or replace function link_base_forms_private.validate_definition(sections jsonb,settings jsonb)
returns void language plpgsql set search_path='' as $$
declare s jsonb;q jsonb;secids text[]:='{}';ids text[]:='{}';secnum int:=0;qn int;total int:=0; dest text; k text; t text; rule jsonb;keyval jsonb; points int; start_at timestamptz; end_at timestamptz;
begin
 if jsonb_typeof(sections) is distinct from 'array' or jsonb_typeof(settings) is distinct from 'object' or octet_length(sections::text)>300000 or octet_length(settings::text)>8000 then raise exception 'フォームの設定を確認してください';end if;
 if jsonb_array_length(sections) not between 1 and 20 then raise exception 'セクションは1〜20個です';end if;
 foreach k in array array['multiple','edit','shuffleQuestions','progress','quiz','manualRelease','showCorrect','showScore'] loop
  if settings ? k and jsonb_typeof(settings->k)<>'boolean' then raise exception '設定が不正です';end if;
 end loop;
 if char_length(coalesce(settings->>'confirmation',''))>1000 or coalesce(settings->>'theme','#3478c6') !~ '^#[0-9a-fA-F]{6}$' then raise exception '表示設定を確認してください';end if;
 start_at:=nullif(settings->>'startsAt','')::timestamptz;end_at:=nullif(settings->>'endsAt','')::timestamptz;
 if start_at is not null and end_at is not null and start_at>=end_at then raise exception '受付期間を確認してください';end if;
 for s in select value from jsonb_array_elements(sections) loop
  if jsonb_typeof(s)<>'object' or coalesce(s->>'id','') !~ '^[A-Za-z0-9_-]{1,40}$' or s->>'id'=any(secids) or char_length(coalesce(s->>'title',''))>300 or char_length(coalesce(s->>'description',''))>2000 or jsonb_typeof(s->'questions') is distinct from 'array' then raise exception 'セクションを確認してください';end if;
  secids:=array_append(secids,s->>'id');
 end loop;
 for s in select value from jsonb_array_elements(sections) loop
  secnum:=secnum+1;qn:=0;
  dest:=coalesce(s->>'next','next');
  if dest not in ('next','submit') and not coalesce(dest=any(secids[secnum+1:cardinality(secids)]),false) then raise exception '移動先は後のセクションにしてください';end if;
  for q in select value from jsonb_array_elements(s->'questions') loop
   qn:=qn+1;total:=total+1;t:=q->>'type';
   if jsonb_typeof(q)<>'object' or coalesce(q->>'id','') !~ '^[A-Za-z0-9_-]{1,40}$' or q->>'id'=any(ids) or char_length(btrim(coalesce(q->>'title',''))) not between 1 and 300 or char_length(coalesce(q->>'description',''))>2000 or coalesce(t,'') not in ('short','paragraph','choice','checkbox','dropdown','scale','rating','grid','checkboxgrid','date','time','duration') or jsonb_typeof(q->'required') is distinct from 'boolean' then raise exception '質問を確認してください';end if;
   ids:=array_append(ids,q->>'id');
   if t in ('choice','checkbox','dropdown') and not link_base_forms_private.valid_options(q->'options',2,30) then raise exception '選択肢は重複なしで2〜30個にしてください';end if;
   if t in ('grid','checkboxgrid') and (not link_base_forms_private.valid_options(q->'rows',1,20) or not link_base_forms_private.valid_options(q->'columns',2,20)) then raise exception '行と列を確認してください';end if;
   if t in ('scale','rating') and (coalesce((q->>'min')::int,1) not between 0 and 1 or coalesce((q->>'max')::int,5) not between 2 and 10) then raise exception '評価範囲を確認してください';end if;
   if q ? 'branches' then
    if jsonb_typeof(q->'branches')<>'object' or t not in ('choice','dropdown') or qn<>jsonb_array_length(s->'questions') then raise exception '分岐する質問はセクションの最後の単一選択にしてください';end if;
    for k,dest in select key,value#>>'{}' from jsonb_each(q->'branches') loop
     if dest is null or not(q->'options' ? k) or (dest not in ('next','submit') and not coalesce(dest=any(secids[secnum+1:cardinality(secids)]),false)) then raise exception '分岐先を確認してください';end if;
    end loop;
   end if;
   rule:=coalesce(q->'validation','{}');
   if jsonb_typeof(rule)<>'object' or coalesce(rule->>'format','') not in ('','email','url','number') or char_length(coalesce(rule->>'contains',''))>200 then raise exception '入力規則を確認してください';end if;
   if coalesce((rule->>'minLength')::int,0) not between 0 and 5000 or coalesce((rule->>'maxLength')::int,5000) not between 0 and 5000 or coalesce((rule->>'minLength')::int,0)>coalesce((rule->>'maxLength')::int,5000) or coalesce((rule->>'minSelect')::int,0) not between 0 and 30 or coalesce((rule->>'maxSelect')::int,30) not between 0 and 30 or coalesce((rule->>'minSelect')::int,0)>coalesce((rule->>'maxSelect')::int,30) then raise exception '入力規則の範囲が不正です';end if;
   if rule ? 'minNumber' and rule ? 'maxNumber' and (rule->>'minNumber')::numeric>(rule->>'maxNumber')::numeric then raise exception '数値範囲が不正です';end if;
   points:=coalesce((q->>'points')::int,0);
   if points not between 0 and 100 or char_length(coalesce(q->>'feedback',''))>1000 then raise exception '採点設定を確認してください';end if;
   if q ? 'correct' and q->'correct'<>'null' then keyval:=link_base_forms_private.answer_value(q||'{"required":true}'::jsonb,q->'correct');end if;
  end loop;
 end loop;
 if total not between 1 and 100 then raise exception '質問は1〜100問にしてください';end if;
end $$;
create or replace function link_base_forms_private.submission(sections jsonb,answers jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare i int:=0; s jsonb; q jsonb; a jsonb; dest text; result jsonb:='{}'; n int; step int:=0;
begin
 if jsonb_typeof(answers) is distinct from 'object' or octet_length(answers::text)>600000 then raise exception '回答の形式を確認してください';end if;
 n:=jsonb_array_length(sections);
 while i<n loop
  step:=step+1;if step>n then raise exception '分岐に循環があります';end if;
  s:=sections->i;dest:=coalesce(s->>'next','next');
  for q in select value from jsonb_array_elements(s->'questions') loop
   a:=link_base_forms_private.answer_value(q,answers->(q->>'id'));
   result:=result||jsonb_build_object(q->>'id',a);
   if q ? 'branches' and jsonb_typeof(a)='string' then dest:=coalesce(q->'branches'->>(a#>>'{}'),dest);end if;
  end loop;
  if dest='submit' then exit;elsif dest='next' then i:=i+1;
  else
   select ordinality::int-1 into i from jsonb_array_elements(sections) with ordinality x(value,ordinality) where x.value->>'id'=dest;
   if i is null then raise exception '分岐先がありません';end if;
  end if;
 end loop;
 if exists(select 1 from jsonb_object_keys(answers) k where not(result ? k)) then raise exception '未表示の質問の回答が含まれています';end if;
 return result;
end $$;
create or replace function link_base_forms_private.public_sections(sections jsonb)
returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(s.value||jsonb_build_object('questions',(select coalesce(jsonb_agg(q.value-'correct'-'feedback' order by q.ordinality),'[]') from jsonb_array_elements(s.value->'questions') with ordinality q(value,ordinality))) order by s.ordinality),'[]')
 from jsonb_array_elements(sections) with ordinality s(value,ordinality)
$$;
create or replace function link_base_forms_private.grade(f link_base_forms_private.forms,r link_base_forms_private.responses,details boolean)
returns jsonb language plpgsql set search_path='' as $$
declare s jsonb;q jsonb;a jsonb;k jsonb;p int;got numeric;total int:=0;score numeric:=0;pending int:=0; breakdown jsonb:='{}';g jsonb;
begin
 for s in select value from jsonb_array_elements(f.sections) loop
  for q in select value from jsonb_array_elements(s->'questions') loop
   if not(r.answers ? (q->>'id')) then continue;end if;
   p:=coalesce((q->>'points')::int,0);total:=total+p;a:=r.answers->(q->>'id');g:=r.grades->(q->>'id');
   if g is not null then got:=(g->>'points')::numeric;
   elsif a='null' or p=0 then got:=0;
   elsif not(q ? 'correct') or q->'correct'='null' then got:=0;pending:=pending+1;
   else
    k:=link_base_forms_private.answer_value(q||'{"required":true}',q->'correct');
    if q->>'type'='short' then got:=case when lower(a#>>'{}')=lower(k#>>'{}') then p else 0 end;
    else got:=case when a=k then p else 0 end;end if;
   end if;
   score:=score+got;
   if details then breakdown:=breakdown||jsonb_build_object(q->>'id',jsonb_build_object('title',q->>'title','points',got,'max',p,'correct',q->'correct','feedback',coalesce(g->>'feedback',q->>'feedback','')));end if;
  end loop;
 end loop;
 return jsonb_build_object('score',score,'total',total,'pending',pending,'details',breakdown);
end $$;
create or replace function link_base_forms_private.visible_grade(f link_base_forms_private.forms,r link_base_forms_private.responses)
returns jsonb language plpgsql set search_path='' as $$
declare g jsonb; d jsonb;
begin
 if not coalesce((f.settings->>'quiz')::boolean,false) or not r.released then return null;end if;
 g:=link_base_forms_private.grade(f,r,coalesce((f.settings->>'showCorrect')::boolean,false));
 if not coalesce((f.settings->>'showScore')::boolean,true) then
  select coalesce(jsonb_object_agg(key,value-'points'-'max'),'{}') into d from jsonb_each(g->'details');
  g:=(g-'score'-'total')||jsonb_build_object('details',d);
 end if;
 return g;
end $$;
-- The only privileged entry point is in a non-exposed schema. Explicit signed
-- claims are checked for every operation; no user-supplied browser_id is accepted.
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
  insert into link_base_forms_private.forms(title,body,sections,settings)
  values(btrim(payload->>'title'),coalesce(payload->>'body',''),sections,settings) returning * into f;
  return jsonb_build_object('id',f.id);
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
-- Explicitly restrict helper execution and expose only an invoker wrapper.
revoke all on all functions in schema link_base_forms_private from public,anon,authenticated;
grant usage on schema link_base_forms_private to authenticated;
grant execute on function link_base_forms_private.api(text,jsonb) to authenticated;
create or replace function public.link_base_forms_api(operation text,payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a jsonb;b jsonb;
begin
 if operation='list_all' then
  a:=link_base_forms_private.api('list','{}');b:=public.link_base_broadcast_api('list','{}');
  return jsonb_build_object('version',2,'items',(select coalesce(jsonb_agg(value order by value->>'created_at' desc),'[]') from jsonb_array_elements(a||b)));
 end if;
 return link_base_forms_private.api(operation,payload);
end $$;
revoke all on function public.link_base_forms_api(text,jsonb) from public,anon;
grant execute on function public.link_base_forms_api(text,jsonb) to authenticated;
commit;
