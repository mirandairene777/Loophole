begin;

alter table public.workspaces
  drop constraint workspaces_plan_check,
  add constraint workspaces_plan_check check (plan in ('free', 'indie', 'pro')),
  add column paddle_customer_id text,
  add column paddle_subscription_id text unique,
  add column paddle_event_at timestamptz;

create function public.apply_loophole_paddle_subscription(
  p_workspace uuid, p_owner uuid, p_customer text, p_subscription text,
  p_status text, p_plan text, p_event_at timestamptz
) returns void language plpgsql set search_path = '' as $$
begin
  update public.workspaces w
  set paddle_customer_id = p_customer, paddle_subscription_id = p_subscription,
      subscription_status = p_status, plan = p_plan, paddle_event_at = p_event_at
  where w.id = p_workspace and w.owner_id = p_owner
    and (w.paddle_event_at is null or w.paddle_event_at < p_event_at
      or (w.paddle_event_at = p_event_at and p_status = 'canceled' and w.subscription_status <> 'canceled'))
    and (w.paddle_subscription_id is null
      or (w.paddle_subscription_id = p_subscription and w.paddle_customer_id = p_customer
        and (w.subscription_status <> 'canceled' or p_status = 'canceled'))
      or (w.paddle_subscription_id <> p_subscription and w.subscription_status = 'canceled' and p_plan <> 'free'))
    and (w.stripe_subscription_id is null or w.subscription_status in ('inactive', 'canceled', 'incomplete_expired')
      or w.paddle_subscription_id is not null);

  if found and p_plan <> 'pro' then
    update public.billing_monitors set schedule_enabled = false, check_claim_id = null, check_claim_expires_at = null
    where workspace_id = p_workspace and schedule_enabled;
  end if;
end;
$$;

revoke all on function public.apply_loophole_paddle_subscription(uuid, uuid, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_loophole_paddle_subscription(uuid, uuid, text, text, text, text, timestamptz)
  to service_role;

create or replace function public.save_loophole_snapshot(
  p_workspace uuid, p_actor uuid, p_name text, p_type text, p_summary jsonb, p_critical int, p_overage numeric
) returns uuid language plpgsql set search_path = '' as $$
declare snapshot_id uuid;
begin
  if not exists (select 1 from public.workspaces w where w.id = p_workspace and w.plan in ('indie', 'pro') for share)
    or not exists (select 1 from public.workspace_members m where m.workspace_id = p_workspace and m.user_id = p_actor)
  then return null; end if;
  insert into public.project_snapshots (workspace_id, project_name, snapshot_type, summary_json, critical_count, projected_overage_usd, created_by)
  values (p_workspace, p_name, p_type, p_summary, p_critical, p_overage, p_actor) returning id into snapshot_id;
  return snapshot_id;
end;
$$;

commit;
