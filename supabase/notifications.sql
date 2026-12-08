begin;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  actor_name text not null check (char_length(btrim(actor_name)) between 1 and 120),
  type text not null check (type in (
    'new_loophole', 'loophole_verified', 'collab_request', 'collab_accepted'
  )),
  message text not null check (char_length(btrim(message)) between 1 and 500),
  link text not null check (link ~ '^/'),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where not is_read;

alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

create policy "Read own notifications" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Mark own notifications read" on public.notifications
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Formats the trigger actor: @handle for real accounts, display name for guests.
create function public.notification_actor(profile_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p.username is not null and not starts_with(p.username, 'guest_') then '@' || p.username
    else coalesce(nullif(btrim(p.full_name), ''), p.username, 'A builder')
  end
  from public.profiles p
  where p.id = profile_id;
$$;
revoke all on function public.notification_actor(uuid) from public, anon, authenticated;

create function public.notify_new_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  system_title text;
  actor text;
begin
  select s.user_id, left(s.title, 100) into recipient, system_title
  from public.systems s where s.id = new.system_id;

  if recipient is null or recipient = new.user_id then
    return null;
  end if;

  actor := public.notification_actor(new.user_id);
  insert into public.notifications (user_id, actor_name, type, message, link)
  values (
    recipient,
    actor,
    'new_loophole',
    actor || case
      when new.category in ('Logic Loophole', 'Security Gap') then ' found a '
      else ' left a '
    end || new.category || ' on ' || system_title,
    '/system/' || new.system_id
  );
  return null;
end;
$$;
revoke all on function public.notify_new_feedback() from public, anon, authenticated;

create function public.notify_loophole_verified() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  system_title text;
  actor text;
begin
  if not new.is_verified or old.is_verified then
    return null;
  end if;

  select s.user_id, left(s.title, 100) into owner, system_title
  from public.systems s where s.id = new.system_id;

  -- The feedback author is the recipient; the system owner verified it.
  if owner is null or owner = new.user_id then
    return null;
  end if;

  actor := public.notification_actor(owner);
  insert into public.notifications (user_id, actor_name, type, message, link)
  values (
    new.user_id,
    actor,
    'loophole_verified',
    actor || ' verified your ' || new.category || ' on ' || system_title || '. +10 pts earned!',
    '/system/' || new.system_id
  );
  return null;
end;
$$;
revoke all on function public.notify_loophole_verified() from public, anon, authenticated;

create function public.notify_collab_request_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  system_title text;
  actor text;
begin
  select s.user_id, left(s.title, 100) into recipient, system_title
  from public.systems s where s.id = new.system_id;

  if recipient is null or recipient = new.sender_id then
    return null;
  end if;

  actor := public.notification_actor(new.sender_id);
  insert into public.notifications (user_id, actor_name, type, message, link)
  values (
    recipient,
    actor,
    'collab_request',
    actor || ' wants to collaborate on ' || system_title,
    '/system/' || new.system_id
  );
  return null;
end;
$$;
revoke all on function public.notify_collab_request_created() from public, anon, authenticated;

create function public.notify_collab_request_accepted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  system_title text;
  actor text;
begin
  if new.status <> 'accepted' or old.status = 'accepted' then
    return null;
  end if;

  select s.user_id, left(s.title, 100) into owner, system_title
  from public.systems s where s.id = new.system_id;

  if owner is null or owner = new.sender_id then
    return null;
  end if;

  actor := public.notification_actor(owner);
  insert into public.notifications (user_id, actor_name, type, message, link)
  values (
    new.sender_id,
    actor,
    'collab_accepted',
    actor || ' accepted your collab request on ' || system_title,
    '/system/' || new.system_id
  );
  return null;
end;
$$;
revoke all on function public.notify_collab_request_accepted() from public, anon, authenticated;

create trigger notify_new_feedback after insert on public.feedback
  for each row execute function public.notify_new_feedback();

create trigger notify_loophole_verified after update of is_verified on public.feedback
  for each row when (new.is_verified and not old.is_verified)
  execute function public.notify_loophole_verified();

create trigger notify_collab_request_created after insert on public.collab_requests
  for each row execute function public.notify_collab_request_created();

create trigger notify_collab_request_accepted after update of status on public.collab_requests
  for each row when (new.status = 'accepted' and old.status <> 'accepted')
  execute function public.notify_collab_request_accepted();

commit;
