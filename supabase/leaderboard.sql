begin;

-- Phase 4 replaced table-level SELECT on public.systems with column grants so
-- schema_or_flow stays private. PostgREST count embeds need table-level access,
-- so the leaderboard counts run inside a definer function instead.
create function public.get_leaderboard()
returns table (
  id uuid,
  username text,
  full_name text,
  role_tag text,
  avatar_url text,
  loophole_points int,
  systems_count bigint,
  verified_count bigint
)
language sql stable security definer set search_path = '' as $$
  select
    p.id, p.username, p.full_name, p.role_tag, p.avatar_url, p.loophole_points,
    (select count(*) from public.systems s
      where s.user_id = p.id and not s.is_private) as systems_count,
    (select count(*) from public.feedback f
      where f.user_id = p.id and f.is_verified
        and f.category in ('Logic Loophole', 'Security Gap')) as verified_count
  from public.profiles p
  order by p.loophole_points desc, p.id
  limit 50;
$$;

revoke all on function public.get_leaderboard() from public, anon, authenticated;
grant execute on function public.get_leaderboard() to anon, authenticated;

commit;
