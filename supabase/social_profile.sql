begin;

alter table public.profiles add column if not exists bio text;
alter table public.profiles alter column avatar_url drop default;
alter table public.profiles drop constraint if exists profiles_avatar_preset_check;
alter table public.profiles add constraint profiles_avatar_preset_check check (
  avatar_url is null or avatar_url similar to
    'preset:(terminal|bug|cpu|shield|code|bot|rocket|sparkles|blocks|braces|database|gamepad):(emerald|blue|purple|amber|rose|cyan)'
) not valid;
update public.profiles set avatar_url = null where avatar_url is not null and avatar_url not similar to
  'preset:(terminal|bug|cpu|shield|code|bot|rocket|sparkles|blocks|braces|database|gamepad):(emerald|blue|purple|amber|rose|cyan)';
alter table public.profiles validate constraint profiles_avatar_preset_check;

-- Replace the installed signup trigger function without changing guest usernames.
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

alter table public.profiles enable row level security;
grant update (avatar_url, full_name, username, role_tag, bio) on public.profiles to authenticated;
drop policy if exists "Edit own profile" on public.profiles;
create policy "Edit own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists follows_following_idx on public.follows (following_id, follower_id);
alter table public.follows enable row level security;
revoke all on public.follows from public, anon, authenticated;
grant select on public.follows to anon, authenticated;
grant insert (follower_id, following_id), delete on public.follows to authenticated;

drop policy if exists "Public follows" on public.follows;
create policy "Public follows" on public.follows for select using (true);
drop policy if exists "Add own follows" on public.follows;
create policy "Add own follows" on public.follows for insert to authenticated
  with check ((select auth.uid()) = follower_id);
drop policy if exists "Remove own follows" on public.follows;
create policy "Remove own follows" on public.follows for delete to authenticated
  using ((select auth.uid()) = follower_id);

alter table public.systems enable row level security;
grant update (title, tagline, description, live_demo_url, collab_open), delete on public.systems to authenticated;
drop policy if exists "Edit own systems" on public.systems;
create policy "Edit own systems" on public.systems for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Delete own systems" on public.systems;
create policy "Delete own systems" on public.systems for delete to authenticated
  using ((select auth.uid()) = user_id);

commit;
