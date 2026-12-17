-- Additive migration; all subscription material is isolated from public clients.
begin;
create schema link_base_push;
revoke all on schema link_base_push from public,anon,authenticated;
grant usage on schema link_base_push to service_role;
create table link_base_push.config(
  singleton boolean primary key default true check(singleton),
  worker_secret text not null default encode(extensions.gen_random_bytes(32),'hex'),
  vapid_public text,
  vapid_private text
);
insert into link_base_push.config default values;
create table link_base_push.subscriptions(
  id uuid primary key default gen_random_uuid(),
  role_name text not null,
  channel text not null,
  identity text not null,
  endpoint text not null check(length(endpoint)<=2048),
  p256dh text not null,
  auth_key text not null,
  revoke_hash bytea not null unique,
  expires_at timestamptz not null,
  unique(endpoint,role_name,channel),
  check((role_name='admin' and channel in ('staff','personal') and identity~'^mbx-[0-9a-f]{64}$') or
        (role_name='visitor' and channel='personal' and identity~'^[A-Za-z0-9_-]{8,100}$'))
);
create index push_recipient on link_base_push.subscriptions(role_name,channel,identity,expires_at);
create table link_base_push.outbox(
  id bigint generated always as identity primary key,
  subscription_id uuid not null references link_base_push.subscriptions(id) on delete cascade,
  message_seq bigint not null,
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '5 minutes',
  unique(subscription_id,message_seq)
);
create index push_due on link_base_push.outbox(available_at,id);
create table link_base_push.revoked(
  revoke_hash bytea primary key,
  expires_at timestamptz not null default now()+interval '25 hours'
);
alter table link_base_push.config enable row level security;
alter table link_base_push.subscriptions enable row level security;
alter table link_base_push.outbox enable row level security;
alter table link_base_push.revoked enable row level security;
revoke all on all tables in schema link_base_push from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema link_base_push to service_role;
grant usage,select on all sequences in schema link_base_push to service_role;

-- PostgREST validates the signed, short-lived chat JWT. No caller-supplied identity.
create function public.link_base_push_identity(role_arg text,channel_arg text)
returns text language sql stable security invoker set search_path='' as $$
 select case
 when coalesce(auth.jwt()->>'link_core_writer','') !~ '^[0-9a-f]{64}$' then null
 when role_arg='admin' and channel_arg in ('staff','personal')
 and (auth.jwt()->'link_core_topics') ? 'lc-chat-direct-admin'
 and coalesce(auth.jwt()->>'link_core_staff_mailbox','') ~ '^mbx-[0-9a-f]{64}$'
 and (auth.jwt()->'link_core_topics') ? ('lc-chat-staff-'||(auth.jwt()->>'link_core_staff_mailbox'))
 then auth.jwt()->>'link_core_staff_mailbox'
 when role_arg='visitor' and channel_arg='personal'
 and not coalesce((auth.jwt()->'link_core_topics') ? 'lc-chat-direct-admin',false)
 and coalesce(auth.jwt()->>'link_core_visitor_browser','') ~ '^[A-Za-z0-9_-]{8,100}$'
 and (auth.jwt()->'link_core_topics') ? ('lc-chat-direct-vb_'||(auth.jwt()->>'link_core_visitor_browser'))
 then auth.jwt()->>'link_core_visitor_browser'
 else null end
$$;
revoke all on function public.link_base_push_identity(text,text) from public,anon,authenticated;
grant execute on function public.link_base_push_identity(text,text) to authenticated;
create function public.link_base_push_public_key() returns text
language sql stable security invoker set search_path='' as $$
 select vapid_public from link_base_push.config where singleton
$$;
create function public.link_base_push_worker_key(secret_arg text,public_arg text,private_arg text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if secret_arg is null or length(secret_arg)<>64 then return null;end if;
 update link_base_push.config set vapid_public=public_arg,vapid_private=private_arg
 where singleton and worker_secret=secret_arg and vapid_public is null;
 select jsonb_build_object('publicKey',vapid_public,'privateKey',vapid_private) into result
 from link_base_push.config where singleton and worker_secret=secret_arg;
 return result;
end
$$;
create function public.link_base_push_register(role_arg text,channel_arg text,identity_arg text,
 endpoint_arg text,key_arg text,auth_arg text,revoke_arg text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare existing link_base_push.subscriptions; hashed bytea;
 -- Store real infinity; existing clients require a finite expiresAt in milliseconds.
 deadline timestamptz:='infinity'::timestamptz;
begin
 if endpoint_arg is null or length(endpoint_arg)>2048 or endpoint_arg !~ '^https://' or
 key_arg is null or key_arg !~ '^B[A-Za-z0-9_-]{86}$' or
 auth_arg is null or auth_arg !~ '^[A-Za-z0-9_-]{22}$' or
 revoke_arg is null or revoke_arg !~ '^[0-9a-f]{64}$' then raise exception 'invalid subscription';end if;
 hashed:=extensions.digest(revoke_arg,'sha256');
 perform pg_advisory_xact_lock(hashtextextended(revoke_arg,0));
 if exists(select 1 from link_base_push.revoked where revoke_hash=hashed) then raise exception 'revoked subscription';end if;
 perform pg_advisory_xact_lock(hashtextextended(endpoint_arg,1));
 select * into existing from link_base_push.subscriptions where endpoint=endpoint_arg
 and role_name=role_arg and channel=channel_arg for update;
 if found then
  if existing.expires_at>now() and (existing.revoke_hash<>hashed or existing.identity<>identity_arg)
   then raise exception 'subscription already registered';end if;
  if existing.identity=identity_arg and existing.revoke_hash=hashed then
   update link_base_push.subscriptions set expires_at=deadline,p256dh=key_arg,auth_key=auth_arg where id=existing.id;
   return jsonb_build_object('expiresAt',8640000000000000::bigint);
  end if;
  delete from link_base_push.subscriptions where id=existing.id;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(role_arg||':'||channel_arg||':'||identity_arg,2));
 if (select count(*) from link_base_push.subscriptions where role_name=role_arg and channel=channel_arg and identity=identity_arg and expires_at>now())>=12
  then raise exception 'too many active devices';end if;
 insert into link_base_push.subscriptions(role_name,channel,identity,endpoint,p256dh,auth_key,revoke_hash,expires_at)
 values(role_arg,channel_arg,identity_arg,endpoint_arg,key_arg,auth_arg,hashed,deadline);
 return jsonb_build_object('expiresAt',8640000000000000::bigint);
end
$$;
create function public.link_base_push_revoke(revoke_arg text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare hashed bytea;
begin
 if revoke_arg is null or revoke_arg !~ '^[0-9a-f]{64}$' then return false;end if;
 hashed:=extensions.digest(revoke_arg,'sha256');
 perform pg_advisory_xact_lock(hashtextextended(revoke_arg,0));
 -- Only a real subscription capability may create a tombstone. Random
 -- unauthenticated revoke requests cannot grow the revoked table.
 delete from link_base_push.subscriptions where revoke_hash=hashed;
 if found then
  insert into link_base_push.revoked(revoke_hash) values(hashed) on conflict do nothing;
 end if;
 return true;
end
$$;
create function link_base_push.matches(kind_arg text,sender_arg text,recipient_arg text,author_arg text,
 role_arg text,channel_arg text,identity_arg text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select case
 when kind_arg='staff' then role_arg='admin' and channel_arg='staff'
 and sender_arg~'^mbx-[0-9a-f]{64}$' and identity_arg<>sender_arg and (recipient_arg='' or recipient_arg=identity_arg)
 when kind_arg='direct' and author_arg='管理者' then role_arg='visitor' and channel_arg='personal' and recipient_arg='vb_'||identity_arg
 when kind_arg='direct' and author_arg='利用者' then role_arg='admin' and channel_arg='personal' and recipient_arg~'^vb_[A-Za-z0-9_-]{8,100}$'
 else false end
$$;
create function public.link_base_push_claim() returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 delete from link_base_push.outbox where expires_at<=now() or attempts>=4;
 delete from link_base_push.subscriptions where expires_at<=now();
 with picked as (
 select q.id from link_base_push.outbox q join link_base_push.subscriptions s on s.id=q.subscription_id
 where q.available_at<=now() and q.expires_at>now() and q.attempts<4 and s.expires_at>now()
 order by q.id limit 20 for update of q skip locked
 ), claimed as (
 update link_base_push.outbox q set attempts=q.attempts+1,available_at=now()+interval '60 seconds'
 from picked p where q.id=p.id returning q.id,q.subscription_id,q.attempts
 )
 select coalesce(jsonb_agg(jsonb_build_object('job',c.id,'attempt',c.attempts,'role',s.role_name,'channel',s.channel,
 'endpoint',s.endpoint,'p256dh',s.p256dh,'auth',s.auth_key)), '[]'::jsonb) into result
 from claimed c join link_base_push.subscriptions s on s.id=c.subscription_id;
 return result;
end
$$;
create function public.link_base_push_finish(job_arg bigint,attempt_arg integer,outcome_arg text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare sub uuid;
begin
 select subscription_id into sub from link_base_push.outbox where id=job_arg and attempts=attempt_arg for update;
 if not found then return false;end if;
 if outcome_arg='gone' then delete from link_base_push.subscriptions where id=sub;
 elsif outcome_arg='retry' then update link_base_push.outbox set available_at=now()+interval '60 seconds' where id=job_arg;
 else delete from link_base_push.outbox where id=job_arg;
 end if;return true;
end
$$;
revoke all on function public.link_base_push_public_key(),public.link_base_push_worker_key(text,text,text),
 public.link_base_push_register(text,text,text,text,text,text,text),public.link_base_push_revoke(text),
 public.link_base_push_claim(),public.link_base_push_finish(bigint,integer,text) from public,anon,authenticated;
grant execute on function public.link_base_push_public_key(),public.link_base_push_worker_key(text,text,text),
 public.link_base_push_register(text,text,text,text,text,text,text),public.link_base_push_revoke(text),
 public.link_base_push_claim(),public.link_base_push_finish(bigint,integer,text) to service_role;
create function link_base_push.wake() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform net.http_post(url:='https://bskmgytpfhmjhrclcohf.supabase.co/functions/v1/link-base-chat-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-lb-push-secret',worker_secret),
 body:='{"action":"dispatch"}'::jsonb,timeout_milliseconds:=30000)
 from link_base_push.config where singleton;
end
$$;
-- Private trigger: no message content leaves the database and push failure cannot block chat.
create function link_base_push.enqueue() returns trigger language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if new.kind not in ('staff','direct') or current_setting('link_core.import',true)='on'
 or new.created_at<now()-interval '5 minutes' then return null;end if;
 insert into link_base_push.outbox(subscription_id,message_seq)
 select s.id,new.seq from link_base_push.subscriptions s where s.expires_at>now()
 and link_base_push.matches(new.kind,new.sender,new.recipient,new.author,s.role_name,s.channel,s.identity)
 on conflict do nothing;
 get diagnostics n=row_count;
 if n>0 then begin perform link_base_push.wake();exception when others then null;end;end if;
 return null;
exception when others then raise warning 'LINK BASE push enqueue failed';return null;
end
$$;
revoke all on function link_base_push.enqueue(),link_base_push.wake(),link_base_push.matches(text,text,text,text,text,text,text) from public,anon,authenticated;
create trigger link_base_chat_push_enqueue after insert on public.link_core_chat for each row execute function link_base_push.enqueue();
select cron.schedule('link-base-chat-push-retry','* * * * *',
 $job$select link_base_push.wake() where exists(select 1 from link_base_push.outbox where available_at<=now() and expires_at>now() and attempts<4)$job$);
select cron.schedule('link-base-chat-push-cleanup','17 * * * *',
 $job$delete from link_base_push.outbox where expires_at<=now() or attempts>=4;delete from link_base_push.subscriptions where expires_at<=now();delete from link_base_push.revoked where expires_at<=now()$job$);
commit;
