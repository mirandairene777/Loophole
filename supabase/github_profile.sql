begin;

alter table public.profiles add column if not exists website_url text;
grant update (website_url) on public.profiles to authenticated;

alter table public.systems add column if not exists updated_at timestamptz;
grant select (updated_at) on public.systems to anon, authenticated;

create or replace function public.stamp_system_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists stamp_system_update on public.systems;
create trigger stamp_system_update before update on public.systems
  for each row when (old.* is distinct from new.*)
  execute function public.stamp_system_update();

commit;
