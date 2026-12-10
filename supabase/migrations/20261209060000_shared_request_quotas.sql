begin;

create table public.request_quota_windows (
  bucket text primary key,
  expires_at timestamptz not null,
  request_count int not null check (request_count > 0)
);
alter table public.request_quota_windows enable row level security;
revoke all on public.request_quota_windows from public, anon, authenticated, service_role;

create function public.take_loophole_request_quota(p_limits jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  bucket_limit record;
  checked_at timestamptz := clock_timestamp();
begin
  for bucket_limit in select key, value::int as ceiling from jsonb_each_text(p_limits) order by key loop
    insert into public.request_quota_windows as existing (bucket, expires_at, request_count)
    values (bucket_limit.key, checked_at + interval '1 minute', 1)
    on conflict (bucket) do update
      set request_count = case when existing.expires_at <= checked_at then 1 else existing.request_count + 1 end,
          expires_at = greatest(existing.expires_at, case when existing.expires_at <= checked_at then excluded.expires_at end)
      where existing.expires_at <= checked_at or existing.request_count < bucket_limit.ceiling;
    if not found then
      raise sqlstate 'LQ001';
    end if;
  end loop;
  return true;
exception when sqlstate 'LQ001' then
  -- Roll back charges to earlier buckets when a later bucket rejects the request.
  return false;
end;
$$;

create function public.prune_loophole_request_quotas()
returns void language sql security definer set search_path = '' as $$
  delete from public.request_quota_windows where expires_at < now() - interval '1 day';
$$;
revoke all on function public.take_loophole_request_quota(jsonb), public.prune_loophole_request_quotas() from public, anon, authenticated;
grant execute on function public.take_loophole_request_quota(jsonb), public.prune_loophole_request_quotas() to service_role;

commit;
