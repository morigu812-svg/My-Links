-- Per-device explicit consent for message text in Web Push notifications.
-- Apply after chat-push.sql. Existing subscriptions stay generic by default.
alter table link_base_push.subscriptions add column show_preview boolean not null default false;

create or replace function public.link_base_push_register(role_arg text,channel_arg text,identity_arg text,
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
   return jsonb_build_object('expiresAt',8640000000000000::bigint,'showPreview',existing.show_preview);
  end if;
  delete from link_base_push.subscriptions where id=existing.id;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(role_arg||':'||channel_arg||':'||identity_arg,2));
 if (select count(*) from link_base_push.subscriptions where role_name=role_arg and channel=channel_arg and identity=identity_arg and expires_at>now())>=12
  then raise exception 'too many active devices';end if;
 insert into link_base_push.subscriptions(role_name,channel,identity,endpoint,p256dh,auth_key,revoke_hash,expires_at)
 values(role_arg,channel_arg,identity_arg,endpoint_arg,key_arg,auth_arg,hashed,deadline);
 return jsonb_build_object('expiresAt',8640000000000000::bigint,'showPreview',false);
end
$$;

create function public.link_base_push_set_preview(role_arg text,channel_arg text,identity_arg text,revoke_arg text,show_arg boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare enabled boolean;
begin
 if revoke_arg is null or revoke_arg !~ '^[0-9a-f]{64}$' or show_arg is null then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended(revoke_arg,0));
 update link_base_push.subscriptions set show_preview=show_arg
 where revoke_hash=extensions.digest(revoke_arg,'sha256') and role_name=role_arg and channel=channel_arg
 and identity=identity_arg and expires_at>now()
 returning show_preview into enabled;
 if not found then return null;end if;
 return jsonb_build_object('showPreview',enabled);
end
$$;
revoke all on function public.link_base_push_set_preview(text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.link_base_push_set_preview(text,text,text,text,boolean) to service_role;

-- Only plain bounded message text; never copy attachment names, file IDs or binary data.
create function link_base_push.format_preview(body_arg text,mime_arg text,file_arg text,image_arg boolean)
returns text language sql immutable security invoker set search_path='' as $$
 with cleaned as (select btrim(regexp_replace(left(coalesce(body_arg,''),3000),'[[:cntrl:][:space:]]+',' ','g')) as content)
 select case
 when content ~* '^\[HTML:' then 'HTMLファイルが送信されました。'
 when length(content)>180 then left(content,180)||'…'
 when content<>'' then content
 when coalesce(image_arg,false) or coalesce(mime_arg,'') like 'image/%' then '画像が送信されました。'
 when coalesce(file_arg,'')<>'' then '添付ファイルが送信されました。'
 else null end from cleaned
$$;
revoke all on function link_base_push.format_preview(text,text,text,boolean) from public,anon,authenticated;
grant execute on function link_base_push.format_preview(text,text,text,boolean),link_base_push.matches(text,text,text,text,text,text,text) to service_role;

-- Recheck recipient and consent against the original message at dispatch time.
-- Outbox stores only IDs; an opted-out or deleted message yields no preview.
create or replace function public.link_base_push_claim() returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 delete from link_base_push.outbox where expires_at<=now() or attempts>=4;
 delete from link_base_push.subscriptions where expires_at<=now();
 delete from link_base_push.outbox q where not exists(select 1 from public.link_core_chat m where m.seq=q.message_seq);
 with picked as (
 select q.id from link_base_push.outbox q join link_base_push.subscriptions s on s.id=q.subscription_id
 join public.link_core_chat m on m.seq=q.message_seq
 where q.available_at<=now() and q.expires_at>now() and q.attempts<4 and s.expires_at>now()
 and link_base_push.matches(m.kind,m.sender,m.recipient,m.author,s.role_name,s.channel,s.identity)
 order by q.id limit 20 for update of q skip locked
 ), claimed as (
 update link_base_push.outbox q set attempts=q.attempts+1,available_at=now()+interval '60 seconds'
 from picked p where q.id=p.id returning q.id,q.subscription_id,q.attempts,q.message_seq
 )
 select coalesce(jsonb_agg(jsonb_build_object('job',c.id,'attempt',c.attempts,'role',s.role_name,'channel',s.channel,
 'endpoint',s.endpoint,'p256dh',s.p256dh,'auth',s.auth_key,
 'preview',case when s.show_preview then link_base_push.format_preview(m.body,m.file_mime,m.file_name,m.has_image) else null end)), '[]'::jsonb) into result
 from claimed c join link_base_push.subscriptions s on s.id=c.subscription_id
 join public.link_core_chat m on m.seq=c.message_seq
 where s.expires_at>now() and link_base_push.matches(m.kind,m.sender,m.recipient,m.author,s.role_name,s.channel,s.identity);
 return result;
end
$$;
revoke all on function public.link_base_push_claim() from public,anon,authenticated;
grant execute on function public.link_base_push_claim() to service_role;
