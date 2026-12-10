begin;

create or replace function public.save_loophole_snapshot(
  p_workspace uuid, p_actor uuid, p_name text, p_type text, p_summary jsonb, p_critical int, p_overage numeric
) returns uuid language plpgsql set search_path = '' as $$
declare snapshot_id uuid;
begin
  perform 1 from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = p_actor
  for share;
  if not found then return null; end if;

  insert into public.project_snapshots (workspace_id, project_name, snapshot_type, summary_json, critical_count, projected_overage_usd, created_by)
  values (p_workspace, p_name, p_type, p_summary, p_critical, p_overage, p_actor)
  returning id into snapshot_id;
  return snapshot_id;
end;
$$;

drop function public.apply_loophole_paddle_subscription(uuid, uuid, text, text, text, text, timestamptz);
drop function public.apply_loophole_subscription(uuid, text, text, text, boolean, bigint);
drop function public.configure_loophole_monitor(uuid, uuid, text, text, text, int, text, text, int, jsonb);
drop function public.claim_loophole_monitors(int);
drop function public.reserve_loophole_alert(uuid, uuid);

update public.billing_monitors
set schedule_enabled = false, encrypted_pat = null, check_claim_id = null, check_claim_expires_at = null
where schedule_enabled or encrypted_pat is not null or check_claim_id is not null or check_claim_expires_at is not null;

commit;
