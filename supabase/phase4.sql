begin;

alter table public.systems
  add column sandbox_index_url text,
  add column schema_or_flow text check (char_length(schema_or_flow) <= 12000),
  add column is_private boolean not null default false;

create index systems_public_feed_idx on public.systems (created_at desc, id desc) where not is_private;

-- Discovery and direct links continue using public fields. Only the owner's audit can read the raw schema.
revoke select on public.systems from public, anon, authenticated;
grant select (id, user_id, title, tagline, description, live_demo_url, thumbnail_url,
  tech_stack, feedback_needed, collab_open, created_at, sandbox_index_url, is_private)
  on public.systems to anon, authenticated;
grant insert (sandbox_index_url, schema_or_flow, is_private) on public.systems to authenticated;

create function public.get_owned_system_schema(target_system_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.schema_or_flow from public.systems s
  where s.id = target_system_id and s.user_id = (select auth.uid());
$$;
revoke all on function public.get_owned_system_schema(uuid) from public, anon, authenticated;
grant execute on function public.get_owned_system_schema(uuid) to authenticated;

-- Unlisted systems should not supply examples to other projects' public audits.
create or replace function public.ai_community_context(target_system_id uuid)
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
    join public.systems candidate on candidate.id <> target.id and not candidate.is_private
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

insert into storage.buckets (id, name, public, file_size_limit)
values ('system-sandboxes', 'system-sandboxes', true, 52428800);

create policy "Public sandbox asset reads" on storage.objects
  for select using (bucket_id = 'system-sandboxes');

create policy "Upload own sandbox assets" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'system-sandboxes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] ~ '^\d{13}-[0-9a-f-]{36}$'
  );

create policy "Delete own sandbox assets" on storage.objects
  for delete to authenticated using (
    bucket_id = 'system-sandboxes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
