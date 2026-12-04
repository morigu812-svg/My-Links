begin;

create table if not exists public.link_base_emoji_broadcast (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  emoji text not null default '',
  screens text[] not null default '{}',
  check (char_length(emoji) <= 32 and emoji !~ '[[:cntrl:][:space:]<>]'),
  check (cardinality(screens) <= 3 and screens <@ array['visitor', 'admin', 'games']::text[]),
  check (not enabled or (emoji <> '' and cardinality(screens) > 0))
);

insert into public.link_base_emoji_broadcast (singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.link_base_emoji_broadcast enable row level security;
revoke all on public.link_base_emoji_broadcast from public, anon, authenticated;
grant select on public.link_base_emoji_broadcast to anon, authenticated;
grant update (enabled, emoji, screens) on public.link_base_emoji_broadcast to authenticated;

drop policy if exists emoji_broadcast_read on public.link_base_emoji_broadcast;
create policy emoji_broadcast_read on public.link_base_emoji_broadcast
  for select to anon, authenticated using (true);

drop policy if exists emoji_broadcast_admin_update on public.link_base_emoji_broadcast;
create policy emoji_broadcast_admin_update on public.link_base_emoji_broadcast
  for update to authenticated
  using (coalesce((select auth.jwt())->'link_core_topics' ? 'lc-chat-direct-admin', false))
  with check (coalesce((select auth.jwt())->'link_core_topics' ? 'lc-chat-direct-admin', false));

commit;
