-- Run after the existing broadcasts/approval SQL and the additive forms SQL.
-- All test rows are in an isolated CI database, never production.
begin;
set local role authenticated;
do $$
declare
 staff jsonb:='{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111","link_core_topics":["lc-chat-public","lc-chat-direct-admin"]}';
 reviewer jsonb:='{"role":"authenticated","sub":"22222222-2222-4222-8222-222222222222","link_core_topics":["lc-chat-public"],"link_base_reviewer":true}';
 visitor jsonb:='{"role":"authenticated","sub":"33333333-3333-4333-8333-333333333333","link_core_topics":["lc-chat-public"],"link_core_visitor_browser":"visitor-abc"}';
 visitor2 jsonb:='{"role":"authenticated","sub":"44444444-4444-4444-8444-444444444444","link_core_topics":["lc-chat-public"],"link_core_visitor_browser":"visitor-def"}';
 form jsonb; answer jsonb; response jsonb; replay jsonb; d jsonb; key text; response_key text; legacy_key text; denied boolean;
 definition jsonb:='[
 {"id":"a","title":"Start","next":"next","questions":[
 {"id":"short","title":"Short","type":"short","required":true,"points":2,"correct":"Yes","validation":{"minLength":2}},
 {"id":"multi","title":"Multi","type":"checkbox","required":true,"options":["A","B","C"],"validation":{"minSelect":2,"maxSelect":2},"points":3,"correct":["A","B"]},
 {"id":"grid","title":"Grid","type":"grid","required":true,"rows":["r1","r2"],"columns":["A","B"],"uniqueColumns":true},
 {"id":"checkgrid","title":"Checkgrid","type":"checkboxgrid","required":true,"rows":["r1"],"columns":["A","B"]},
 {"id":"date","title":"Date","type":"date","required":true},
 {"id":"time","title":"Time","type":"time","required":true},
 {"id":"duration","title":"Duration","type":"duration","required":true},
 {"id":"rating","title":"Rating","type":"rating","required":true,"min":1,"max":5},
 {"id":"scale","title":"Scale","type":"scale","required":true,"min":0,"max":10},
 {"id":"dropdown","title":"Dropdown","type":"dropdown","required":true,"options":["A","B"]},
 {"id":"optional","title":"Optional","type":"paragraph","required":false},
 {"id":"route","title":"Route","type":"choice","required":true,"options":["skip","continue"],"branches":{"skip":"submit"}}
 ]},
 {"id":"b","title":"Second","next":"submit","questions":[{"id":"required","title":"Required","type":"paragraph","required":true}]}
 ]';
 config jsonb:='{"multiple":false,"edit":true,"quiz":true,"manualRelease":true,"showScore":true,"showCorrect":true}';
begin
 assert not has_table_privilege('authenticated','link_base_forms_private.forms','SELECT');
 assert not has_table_privilege('authenticated','link_base_forms_private.responses','SELECT');
 perform set_config('request.jwt.claims',staff::text,true);
 d:=public.link_base_broadcast_api('publish','{"kind":"notice","title":"Old notice","body":"legacy"}');legacy_key:=d->>'id';
 form:=public.link_base_forms_api('publish',jsonb_build_object('title','Survey test','body','Description','sections',definition,'settings',config));key:=form->>'id';
 denied:=false;begin perform public.link_base_forms_api('approve',jsonb_build_object('id',key));exception when others then denied:=true;end;assert denied,'staff must not approve';
 perform set_config('request.jwt.claims',visitor::text,true);
 denied:=false;begin perform public.link_base_forms_api('get',jsonb_build_object('id',key));exception when others then denied:=true;end;assert denied,'pending form hidden';
 denied:=false;begin perform public.link_base_forms_api('publish',jsonb_build_object('title','Visitor','sections',definition,'settings',config));exception when others then denied:=true;end;assert denied,'visitor cannot publish';
 perform set_config('request.jwt.claims',reviewer::text,true);
 assert public.link_base_forms_api('approve',jsonb_build_object('id',key))='true';
 assert public.link_base_broadcast_api('approve',jsonb_build_object('id',legacy_key))='true';
 perform set_config('request.jwt.claims',visitor::text,true);
 d:=public.link_base_forms_api('list_all','{}');assert d->>'version'='2';assert jsonb_array_length(d->'items')=2,'legacy notice and new form both returned';
 d:=public.link_base_forms_api('get',jsonb_build_object('id',key));assert not (d->'sections'->0->'questions'->0 ? 'correct'),'answer key must be hidden';
 answer:='{"short":"yes","multi":["B","A"],"grid":{"r1":"A","r2":"B"},"checkgrid":{"r1":["B","A"]},"date":"2028-02-29","time":"23:59","duration":"1:30:00","rating":5,"scale":0,"dropdown":"B","route":"skip"}';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer-'short'));exception when others then denied:=true;end;assert denied,'required answer';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer||'{"route":"continue"}'));exception when others then denied:=true;end;assert denied,'branch required';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer||'{"required":"hidden"}'));exception when others then denied:=true;end;assert denied,'unvisited answer rejected';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer||'{"multi":["A","A"]}'));exception when others then denied:=true;end;assert denied,'duplicate choice rejected';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer||'{"grid":{"r1":"A","r2":"A"}}'));exception when others then denied:=true;end;assert denied,'duplicate grid column rejected';
 response:=public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer));response_key:=response->>'id';
 assert not(response ? 'grade'),'manual release';
 replay:=public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','answers',answer));assert replay->>'id'=response_key,'idempotent retry';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','answers',answer));exception when others then denied:=true;end;assert denied,'one response';
 denied:=false;begin perform public.link_base_forms_api('results',jsonb_build_object('id',key));exception when others then denied:=true;end;assert denied,'visitor cannot read results';
 perform set_config('request.jwt.claims',visitor2::text,true);
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'responseId',response_key,'requestId','cccccccc-cccc-4ccc-8ccc-cccccccccccc','answers',answer));exception when others then denied:=true;end;assert denied,'cross-browser edit denied';
 perform set_config('request.jwt.claims',visitor::text,true);
 d:=public.link_base_forms_api('answer',jsonb_build_object('id',key,'responseId',response_key,'requestId','dddddddd-dddd-4ddd-8ddd-dddddddddddd','answers',answer));assert d->>'id'=response_key,'own edit';
 perform set_config('request.jwt.claims',staff::text,true);
 d:=public.link_base_forms_api('results',jsonb_build_object('id',key));assert d->>'total'='1';assert d->'rows'->0->'grade'->>'score'='5';
 d:=public.link_base_forms_api('grade',jsonb_build_object('id',key,'responseId',response_key,'grades','{}'::jsonb,'release',true));assert d->>'score'='5';
 perform set_config('request.jwt.claims',reviewer::text,true);assert public.link_base_forms_api('close',jsonb_build_object('id',key))='true';
 perform set_config('request.jwt.claims',visitor::text,true);d:=public.link_base_forms_api('get',jsonb_build_object('id',key));assert d->'grade'->>'score'='5';assert d->>'accepting'='false';
 denied:=false;begin perform public.link_base_forms_api('answer',jsonb_build_object('id',key,'requestId','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','answers',answer));exception when others then denied:=true;end;assert denied,'closed form denied';
 perform set_config('request.jwt.claims',visitor2::text,true);denied:=false;begin perform public.link_base_forms_api('get',jsonb_build_object('id',key));exception when others then denied:=true;end;assert denied,'closed form only visible to own respondent';
 raise notice 'PASS: actual PostgreSQL authorization, legacy coexistence, branch validation, answers, replay, cross-browser edit, quiz and close';
end $$;
rollback;
