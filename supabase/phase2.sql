begin;

create table public.feedback_upvotes (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  unique (feedback_id, user_id)
);

create table public.collab_requests (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references public.systems on delete cascade,
  sender_id uuid not null references public.profiles on delete cascade,
  role_offered text not null check (role_offered in ('Frontend', 'Backend', 'UI/UX', 'QA Tester')),
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  contact_link text check (char_length(contact_link) <= 2048 and contact_link ~ '^https://[^[:space:]]+$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);

create index feedback_upvotes_user_idx on public.feedback_upvotes (user_id);
create index collab_requests_system_idx on public.collab_requests (system_id, created_at desc);
create index collab_requests_sender_idx on public.collab_requests (sender_id);
create unique index collab_requests_active_idx on public.collab_requests (system_id, sender_id)
  where status in ('pending', 'accepted');
create index profiles_leaderboard_idx on public.profiles (loophole_points desc, id);
create index feedback_verified_author_idx on public.feedback (user_id, created_at desc)
  where is_verified;

alter table public.feedback_upvotes enable row level security;
alter table public.collab_requests enable row level security;

revoke all on public.feedback_upvotes, public.collab_requests from public, anon, authenticated;
grant select on public.feedback_upvotes to anon, authenticated;
grant insert (feedback_id, user_id), delete on public.feedback_upvotes to authenticated;
grant select on public.collab_requests to authenticated;
grant insert (system_id, sender_id, role_offered, message, contact_link),
  update (status) on public.collab_requests to authenticated;

create policy "Public upvote reads" on public.feedback_upvotes
  for select to anon, authenticated using (true);
create policy "Add own upvotes" on public.feedback_upvotes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Remove own upvotes" on public.feedback_upvotes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Send own offer to open systems" on public.collab_requests
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and status = 'pending'
    and exists (
      select 1 from public.systems s
      where s.id = system_id and s.collab_open and s.user_id <> (select auth.uid())
    )
  );
create policy "Participants read collaboration requests" on public.collab_requests
  for select to authenticated using (
    sender_id = (select auth.uid())
    or exists (select 1 from public.systems s where s.id = system_id and s.user_id = (select auth.uid()))
  );
create policy "Owners decide pending collaboration requests" on public.collab_requests
  for update to authenticated using (
    status = 'pending'
    and exists (select 1 from public.systems s where s.id = system_id and s.user_id = (select auth.uid()))
  ) with check (
    status in ('accepted', 'declined')
    and exists (select 1 from public.systems s where s.id = system_id and s.user_id = (select auth.uid()))
  );

-- Broadcast invalidation signals. Clients read the latest rows through RLS.
create policy "Receive own Loophole collaboration updates" on realtime.messages
  for select to authenticated using (
    extension = 'broadcast'
    and topic = (select realtime.topic())
    and starts_with((select realtime.topic()), 'loophole:collab:' || (select auth.uid())::text || ':')
  );

create function public.notify_feedback_upvote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  item_id uuid;
  target_system uuid;
begin
  if tg_op = 'DELETE' then
    item_id := old.feedback_id;
  else
    item_id := new.feedback_id;
  end if;

  select f.system_id into target_system from public.feedback f where f.id = item_id;
  if found then
    perform realtime.send('{}'::jsonb, 'changed', 'loophole:votes:' || target_system::text, false);
  end if;
  return null;
end;
$$;

create function public.notify_collab_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
begin
  select s.user_id into owner_id from public.systems s where s.id = new.system_id;
  perform realtime.send('{}'::jsonb, 'changed',
    'loophole:collab:' || new.sender_id::text || ':' || new.system_id::text, true);
  perform realtime.send('{}'::jsonb, 'changed',
    'loophole:collab:' || owner_id::text || ':' || new.system_id::text, true);
  return null;
end;
$$;

revoke all on function public.notify_feedback_upvote(), public.notify_collab_request()
  from public, anon, authenticated;

create trigger notify_feedback_upvote after insert or delete on public.feedback_upvotes
  for each row execute function public.notify_feedback_upvote();
create trigger notify_collab_request after insert or update of status on public.collab_requests
  for each row execute function public.notify_collab_request();

commit;
