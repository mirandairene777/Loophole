begin;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  guest_name text;
begin
  if new.is_anonymous or new.email is null then
    guest_name := 'Guest Builder #' || upper(substr(new.id::text, 1, 4));
    insert into public.profiles (id, username, full_name, role_tag)
    values (new.id, 'guest_' || substr(new.id::text, 1, 6), guest_name, 'Guest Builder')
    on conflict (username) do nothing;

    -- The six-character username can collide. Keep signup available with a unique suffix.
    if not found then
      insert into public.profiles (id, username, full_name, role_tag)
      values (new.id, 'guest_' || replace(new.id::text, '-', ''), guest_name, 'Guest Builder');
    end if;

    return new;
  end if;

  insert into public.profiles (id, username, full_name)
  values (
    new.id,
    coalesce(nullif(left(regexp_replace(lower(coalesce(
      new.raw_user_meta_data->>'user_name', new.raw_user_meta_data->>'preferred_username',
      split_part(new.email, '@', 1), ''
    )), '[^a-z0-9_]', '', 'g'), 24), ''), 'member') || '_' || replace(new.id::text, '-', ''),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name')
  );
  return new;
end;
$$;

grant delete on public.feedback to authenticated;

create policy "System creators remove feedback" on public.feedback
  for delete to authenticated using (
    exists (
      select 1 from public.systems s
      where s.id = feedback.system_id and s.user_id = (select auth.uid())
    )
  );

create table public.feedback_cooldowns (
  user_id uuid primary key references public.profiles on delete cascade,
  last_posted_at timestamptz not null
);

alter table public.feedback_cooldowns enable row level security;
revoke all on public.feedback_cooldowns from public, anon, authenticated;

create function public.enforce_feedback_cooldown() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Let the feedback insert policy reject mismatched identities.
  if auth.uid() is not null and auth.uid() <> new.user_id then
    return new;
  end if;

  -- The unique user row serializes concurrent inserts and survives moderation deletes.
  insert into public.feedback_cooldowns as cooldown (user_id, last_posted_at)
  values (new.user_id, clock_timestamp())
  on conflict (user_id) do update set last_posted_at = excluded.last_posted_at
    where cooldown.last_posted_at <= excluded.last_posted_at - interval '20 seconds';

  if not found then
    raise sqlstate 'PT429' using message = 'Wait 20 seconds between feedback comments.';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_feedback_cooldown() from public, anon, authenticated;

create trigger enforce_feedback_cooldown before insert on public.feedback
  for each row execute function public.enforce_feedback_cooldown();

insert into public.feedback_cooldowns (user_id, last_posted_at)
select user_id, max(created_at) from public.feedback
where created_at > statement_timestamp() - interval '20 seconds'
group by user_id;

commit;
