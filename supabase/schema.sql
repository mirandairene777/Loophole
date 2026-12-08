begin;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique,
  full_name text,
  role_tag text not null default 'CS/IT Student',
  avatar_url text,
  loophole_points int not null default 0,
  created_at timestamptz not null default now()
);

create table public.systems (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  title text not null,
  tagline text not null,
  description text not null,
  live_demo_url text,
  thumbnail_url text,
  tech_stack text[] not null default '{}',
  feedback_needed text[] not null default '{}',
  collab_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references public.systems on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  category text not null check (category in ('Logic Loophole', 'Security Gap', 'UI Suggestion', 'Collab Offer')),
  content text not null,
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create index systems_created_idx on public.systems (created_at desc);
create index systems_user_idx on public.systems (user_id);
create index feedback_system_idx on public.feedback (system_id, created_at);
create index feedback_user_idx on public.feedback (user_id);

alter table public.profiles enable row level security;
alter table public.systems enable row level security;
alter table public.feedback enable row level security;

revoke all on public.profiles, public.systems, public.feedback from anon, authenticated, public;
grant select on public.profiles, public.systems, public.feedback to anon, authenticated;
grant update (username, full_name, role_tag, avatar_url) on public.profiles to authenticated;
grant insert (user_id, title, tagline, description, live_demo_url, thumbnail_url, tech_stack, feedback_needed, collab_open) on public.systems to authenticated;
grant insert (system_id, user_id, category, content) on public.feedback to authenticated;

create policy "Public profiles" on public.profiles for select using (true);
create policy "Edit own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "Public systems" on public.systems for select using (true);
create policy "Post own systems" on public.systems for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Public feedback" on public.feedback for select using (true);
create policy "Post own feedback" on public.feedback for insert to authenticated
  with check ((select auth.uid()) = user_id and not is_verified);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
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

revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.verify_loophole(feedback_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
begin
  update public.feedback f
  set is_verified = true
  from public.systems s
  where f.id = feedback_id and f.system_id = s.id
    and s.user_id = auth.uid() and f.user_id <> s.user_id
    and not f.is_verified
  returning f.user_id into recipient;

  if not found then
    return false;
  end if;

  update public.profiles
  set loophole_points = loophole_points + 10
  where id = recipient;
  return true;
end;
$$;

revoke all on function public.verify_loophole(uuid) from public, anon, authenticated;
grant execute on function public.verify_loophole(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('system-thumbnails', 'system-thumbnails', true, 4194304,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

create policy "Public thumbnail reads" on storage.objects for select
  using (bucket_id = 'system-thumbnails');
create policy "Upload own thumbnails" on storage.objects for insert to authenticated
  with check (bucket_id = 'system-thumbnails' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own thumbnails" on storage.objects for delete to authenticated
  using (bucket_id = 'system-thumbnails' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
