begin;

create table if not exists public.system_stars (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references public.systems(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (system_id, user_id)
);

create index if not exists system_stars_user_id_idx on public.system_stars (user_id);

alter table public.system_stars enable row level security;
revoke all on public.system_stars from public, anon, authenticated;
grant select on public.system_stars to anon, authenticated;
grant insert (system_id, user_id), delete on public.system_stars to authenticated;

drop policy if exists "Public stars" on public.system_stars;
create policy "Public stars" on public.system_stars for select using (true);

drop policy if exists "Add own stars" on public.system_stars;
create policy "Add own stars" on public.system_stars for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Remove own stars" on public.system_stars;
create policy "Remove own stars" on public.system_stars for delete to authenticated
  using ((select auth.uid()) = user_id);

commit;
