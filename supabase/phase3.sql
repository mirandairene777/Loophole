begin;

create table public.ai_audits (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null unique references public.systems on delete cascade,
  loopholes jsonb not null check (jsonb_typeof(loopholes) = 'array' and jsonb_array_length(loopholes) = 5),
  defense_questions jsonb not null default '[]' check (
    jsonb_typeof(defense_questions) = 'array' and jsonb_array_length(defense_questions) in (0, 3)
  ),
  created_at timestamptz not null default now()
);

alter table public.ai_audits enable row level security;
revoke all on public.ai_audits from public, anon, authenticated;
grant select on public.ai_audits to anon, authenticated;
grant insert (system_id, loopholes, defense_questions),
  update (system_id, loopholes, defense_questions) on public.ai_audits to authenticated;

create policy "Read published AI audits" on public.ai_audits for select to anon, authenticated using (true);
create policy "Creators insert their AI audits" on public.ai_audits for insert to authenticated
  with check (exists (
    select 1 from public.systems s where s.id = ai_audits.system_id and s.user_id = (select auth.uid())
  ));
create policy "Creators update their AI audits" on public.ai_audits for update to authenticated
  using (exists (
    select 1 from public.systems s where s.id = ai_audits.system_id and s.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.systems s where s.id = ai_audits.system_id and s.user_id = (select auth.uid())
  ));

create function public.stamp_ai_audit() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.system_id <> old.system_id then
    raise sqlstate '22023' using message = 'An audit belongs to its original system.';
  end if;
  new.created_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.stamp_ai_audit() from public, anon, authenticated;
create trigger stamp_ai_audit before update on public.ai_audits
  for each row execute function public.stamp_ai_audit();

create table public.ai_audit_requests (
  system_id uuid primary key references public.systems on delete cascade,
  started_at timestamptz not null
);
alter table public.ai_audit_requests enable row level security;
revoke all on public.ai_audit_requests from public, anon, authenticated;

create function public.reserve_ai_audit(target_system_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.systems s where s.id = target_system_id and s.user_id = auth.uid()
  ) then
    return false;
  end if;

  insert into public.ai_audit_requests as previous (system_id, started_at)
  values (target_system_id, clock_timestamp())
  on conflict (system_id) do update set started_at = excluded.started_at
    where previous.started_at <= excluded.started_at - interval '45 seconds';
  return found;
end;
$$;
revoke all on function public.reserve_ai_audit(uuid) from public, anon, authenticated;
grant execute on function public.reserve_ai_audit(uuid) to authenticated;

create function public.ai_community_context(target_system_id uuid)
returns table(system_title text, category text, content text, upvotes bigint)
language sql stable set search_path = '' as $$
  with similar_systems as (
    select candidate.id, candidate.title,
      2 * (select count(*) from (
        select lower(btrim(value)) from unnest(candidate.tech_stack) tag(value) where btrim(value) <> ''
        intersect
        select lower(btrim(value)) from unnest(target.tech_stack) tag(value) where btrim(value) <> ''
      ) as shared_tech)
      + (select count(*) from (
        select lower(btrim(value)) from unnest(candidate.feedback_needed) tag(value) where btrim(value) <> ''
        intersect
        select lower(btrim(value)) from unnest(target.feedback_needed) tag(value) where btrim(value) <> ''
      ) as shared_feedback) as similarity
    from public.systems target
    join public.systems candidate on candidate.id <> target.id
    where target.id = target_system_id
  )
  select left(s.title, 100), f.category, left(f.content, 900), votes.total
  from similar_systems s
  join public.feedback f on f.system_id = s.id
  cross join lateral (
    select count(*) as total from public.feedback_upvotes u where u.feedback_id = f.id
  ) as votes
  where s.similarity > 0 and f.is_verified and f.category in ('Logic Loophole', 'Security Gap')
  order by votes.total desc, s.similarity desc, f.created_at desc, f.id
  limit 5;
$$;
revoke all on function public.ai_community_context(uuid) from public, anon, authenticated;
grant execute on function public.ai_community_context(uuid) to authenticated;

commit;
