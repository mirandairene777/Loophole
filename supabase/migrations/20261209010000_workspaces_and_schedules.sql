begin;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  plan text not null default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  subscription_status text not null default 'inactive',
  stripe_event_created bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  primary key (workspace_id, user_id)
);

create table public.project_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_name text not null check (char_length(project_name) between 1 and 120),
  snapshot_type text not null check (snapshot_type in ('rls_audit', 'billing_forecast')),
  summary_json jsonb not null,
  critical_count int not null default 0 check (critical_count >= 0),
  projected_overage_usd numeric not null default 0 check (projected_overage_usd >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index workspace_members_user_idx on public.workspace_members (user_id);
create index project_snapshots_history_idx on public.project_snapshots (workspace_id, created_at desc);

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.project_snapshots enable row level security;

create policy "Read owned workspace" on public.workspaces
  for select to authenticated using (auth.uid() = owner_id);
create policy "Read own membership" on public.workspace_members
  for select to authenticated using (auth.uid() = user_id);
create policy "Read own snapshots" on public.project_snapshots
  for select to authenticated using (auth.uid() = created_by);

alter table public.billing_monitors
  add column workspace_id uuid references public.workspaces(id) on delete cascade,
  add column encrypted_pat text,
  add column schedule_enabled boolean not null default false,
  add column check_interval_hours int not null default 6 check (check_interval_hours in (6, 12, 24)),
  add column last_checked_at timestamptz,
  add column last_status text check (last_status in ('safe', 'watch', 'critical_breach', 'error')),
  add column manual_baseline jsonb,
  add column check_claim_id uuid,
  add column check_claim_expires_at timestamptz,
  add column alert_reserved_at timestamptz,
  drop constraint billing_monitors_user_id_project_ref_key,
  add constraint billing_monitors_workspace_project_key unique (workspace_id, project_ref);

create index billing_monitors_due_idx on public.billing_monitors (last_checked_at) where schedule_enabled;

-- Shared history and every paid write go through membership-checked server routes.
-- Monitor grants deliberately exclude all browser access, including the vault.
revoke all on public.workspaces, public.workspace_members, public.project_snapshots, public.billing_monitors from public, anon, authenticated;
grant all on public.workspaces, public.workspace_members, public.project_snapshots, public.billing_monitors to service_role;

create function public.create_loophole_workspace(p_owner uuid, p_name text)
returns uuid language plpgsql set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.workspaces (owner_id, name) values (p_owner, p_name) returning id into new_id;
  insert into public.workspace_members (workspace_id, user_id, role) values (new_id, p_owner, 'owner');
  return new_id;
end;
$$;

create function public.save_loophole_snapshot(
  p_workspace uuid, p_actor uuid, p_name text, p_type text, p_summary jsonb, p_critical int, p_overage numeric
) returns uuid language plpgsql set search_path = '' as $$
declare snapshot_id uuid;
begin
  if not exists (select 1 from public.workspaces w where w.id = p_workspace and w.plan = 'pro' for share)
    or not exists (select 1 from public.workspace_members m where m.workspace_id = p_workspace and m.user_id = p_actor)
  then return null; end if;
  insert into public.project_snapshots (workspace_id, project_name, snapshot_type, summary_json, critical_count, projected_overage_usd, created_by)
  values (p_workspace, p_name, p_type, p_summary, p_critical, p_overage, p_actor) returning id into snapshot_id;
  return snapshot_id;
end;
$$;

create function public.configure_loophole_monitor(
  p_workspace uuid, p_owner uuid, p_ref text, p_name text, p_plan text, p_threshold int,
  p_webhook text, p_pat text, p_interval int, p_baseline jsonb
) returns uuid language plpgsql set search_path = '' as $$
declare
  monitor_id uuid;
  saved_pat text;
begin
  if not exists (select 1 from public.workspaces w where w.id = p_workspace and w.owner_id = p_owner and w.plan = 'pro' for share)
  then return null; end if;
  if p_pat is null then
    select encrypted_pat into saved_pat from public.billing_monitors
    where workspace_id = p_workspace and project_ref = p_ref for update;
    if saved_pat is null then return null; end if;
  end if;
  insert into public.billing_monitors (
    workspace_id, user_id, project_ref, project_name, plan_tier, alert_threshold_pct, webhook_url,
    encrypted_pat, schedule_enabled, check_interval_hours, manual_baseline
  ) values (p_workspace, p_owner, p_ref, p_name, p_plan, p_threshold, p_webhook, coalesce(p_pat, saved_pat), true, p_interval, p_baseline)
  on conflict (workspace_id, project_ref) do update set
    project_name = excluded.project_name, plan_tier = excluded.plan_tier, alert_threshold_pct = excluded.alert_threshold_pct,
    webhook_url = excluded.webhook_url, encrypted_pat = excluded.encrypted_pat, schedule_enabled = true,
    check_interval_hours = excluded.check_interval_hours, manual_baseline = excluded.manual_baseline,
    last_checked_at = null, last_status = null, check_claim_id = null, check_claim_expires_at = null
  returning id into monitor_id;
  return monitor_id;
end;
$$;

create function public.claim_loophole_monitors(p_limit int)
returns setof public.billing_monitors language sql set search_path = '' as $$
  with due as (
    select m.id from public.billing_monitors m join public.workspaces w on w.id = m.workspace_id
    where w.plan = 'pro' and m.schedule_enabled and m.encrypted_pat is not null
      and (m.check_claim_expires_at is null or m.check_claim_expires_at <= now())
      and (m.last_checked_at is null or m.last_checked_at <= now() - make_interval(hours => m.check_interval_hours))
    order by m.last_checked_at nulls first, m.id
    limit greatest(0, least(p_limit, 40))
    for update of m skip locked
  )
  update public.billing_monitors m set check_claim_id = gen_random_uuid(), check_claim_expires_at = now() + interval '5 minutes'
  from due where m.id = due.id returning m.*;
$$;

create function public.reserve_loophole_alert(p_id uuid, p_claim uuid)
returns boolean language sql set search_path = '' as $$
  with reserved as (
    update public.billing_monitors m set alert_reserved_at = now()
    from public.workspaces w where m.id = p_id and m.check_claim_id = p_claim and m.check_claim_expires_at > now()
      and m.workspace_id = w.id and w.plan = 'pro' and m.schedule_enabled
      and (m.last_alerted_at is null or m.last_alerted_at <= now() - interval '24 hours')
      and (m.alert_reserved_at is null or m.alert_reserved_at <= now() - interval '24 hours')
    returning m.id
  ) select exists (select 1 from reserved);
$$;

create function public.apply_loophole_subscription(
  p_workspace uuid, p_customer text, p_subscription text, p_status text, p_is_pro boolean, p_event_created bigint
) returns void language plpgsql set search_path = '' as $$
begin
  update public.workspaces w set stripe_subscription_id = p_subscription, subscription_status = p_status,
    plan = case when p_is_pro then 'pro' else 'free' end, stripe_event_created = p_event_created
  where w.id = p_workspace and w.stripe_customer_id = p_customer and w.stripe_event_created <= p_event_created
    and not (w.stripe_subscription_id is not distinct from p_subscription and w.subscription_status = 'canceled' and p_status <> 'canceled')
    and (w.stripe_subscription_id is null or w.stripe_subscription_id = p_subscription
      or w.subscription_status in ('canceled', 'incomplete_expired'));
  if found and not p_is_pro then
    update public.billing_monitors set schedule_enabled = false, check_claim_id = null, check_claim_expires_at = null
    where workspace_id = p_workspace and schedule_enabled;
  end if;
end;
$$;

revoke all on function public.create_loophole_workspace(uuid, text) from public, anon, authenticated;
revoke all on function public.save_loophole_snapshot(uuid, uuid, text, text, jsonb, int, numeric) from public, anon, authenticated;
revoke all on function public.configure_loophole_monitor(uuid, uuid, text, text, text, int, text, text, int, jsonb) from public, anon, authenticated;
revoke all on function public.claim_loophole_monitors(int) from public, anon, authenticated;
revoke all on function public.reserve_loophole_alert(uuid, uuid) from public, anon, authenticated;
revoke all on function public.apply_loophole_subscription(uuid, text, text, text, boolean, bigint) from public, anon, authenticated;
grant execute on function public.create_loophole_workspace(uuid, text) to service_role;
grant execute on function public.save_loophole_snapshot(uuid, uuid, text, text, jsonb, int, numeric) to service_role;
grant execute on function public.configure_loophole_monitor(uuid, uuid, text, text, text, int, text, text, int, jsonb) to service_role;
grant execute on function public.claim_loophole_monitors(int) to service_role;
grant execute on function public.reserve_loophole_alert(uuid, uuid) to service_role;
grant execute on function public.apply_loophole_subscription(uuid, text, text, text, boolean, bigint) to service_role;

commit;
