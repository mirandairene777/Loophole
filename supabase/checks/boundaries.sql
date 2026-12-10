begin;

do $$
begin
  if not has_function_privilege('supabase_auth_admin', 'public.verify_guest_signup(jsonb)', 'execute') then
    raise exception 'Supabase Auth cannot call the signup hook';
  end if;
  if public.verify_guest_signup('{"user":{"is_anonymous":true}}') #>> '{error,http_code}' is distinct from '403' then
    raise exception 'Anonymous signup was not rejected';
  end if;
  if public.verify_guest_signup('{"user":{"is_anonymous":false}}') is distinct from '{}'::jsonb then
    raise exception 'Member signup requires no guest verification';
  end if;
end;
$$;

insert into auth.users (id, email, is_anonymous) values
  ('11111111-1111-4111-8111-111111111111', 'owner@example.test', false),
  ('22222222-2222-4222-8222-222222222222', 'outsider@example.test', false),
  ('33333333-3333-4333-8333-333333333333', null, true);

insert into public.systems (id, user_id, title, tagline, description)
values ('44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111', 'Fixture', 'Fixture', 'Fixture');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","is_anonymous":true}', true);
do $$
begin
  begin
    insert into public.systems (user_id, title, tagline, description)
    values ('33333333-3333-4333-8333-333333333333', 'Fixture', 'Fixture', 'Fixture');
    raise exception 'Guest publishing unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","is_anonymous":false}', true);
do $$
begin
  if not public.reserve_ai_audit('44444444-4444-4444-8444-444444444444') then
    raise exception 'Owner could not request their audit';
  end if;
  if has_any_column_privilege(current_user, 'public.ai_audits', 'insert')
    or has_any_column_privilege(current_user, 'public.ai_audits', 'update')
    or has_function_privilege(current_user, 'public.take_loophole_request_quota(jsonb)', 'execute') then
    raise exception 'A browser role retains privileged access';
  end if;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","is_anonymous":false}', true);
do $$
begin
  if public.reserve_ai_audit('44444444-4444-4444-8444-444444444444') then
    raise exception 'A non-owner could request an audit';
  end if;
end;
$$;

reset role;
set local role service_role;
do $$
declare
  owner_id constant uuid := '11111111-1111-4111-8111-111111111111';
  outsider_id constant uuid := '22222222-2222-4222-8222-222222222222';
  workspace_id uuid := public.create_loophole_workspace(owner_id, 'Fixture');
  monitor public.billing_monitors;
begin
  insert into public.ai_audits (system_id, loopholes, server_generated)
  values ('44444444-4444-4444-8444-444444444444', '[]', true);

  update public.workspaces set stripe_customer_id = 'cus_fixture' where id = workspace_id;
  perform public.apply_loophole_subscription(workspace_id, 'cus_fixture', 'sub_fixture', 'active', true, 100);
  if (select plan from public.workspaces where id = workspace_id) <> 'pro' then
    raise exception 'Stripe upgrade did not grant Pro';
  end if;
  if public.save_loophole_snapshot(workspace_id, owner_id, 'Fixture', 'billing_forecast', '{}', 0, 0) is null
    or public.save_loophole_snapshot(workspace_id, outsider_id, 'Fixture', 'billing_forecast', '{}', 0, 0) is not null then
    raise exception 'Workspace membership was not enforced';
  end if;
  perform public.configure_loophole_monitor(workspace_id, owner_id, 'fixture', 'Fixture', 'free', 80,
    'https://example.test/webhook', 'placeholder', 24, null);
  select * into strict monitor from public.claim_loophole_monitors(1);
  if not public.reserve_loophole_alert(monitor.id, monitor.check_claim_id) then
    raise exception 'Claimed monitor could not reserve an alert';
  end if;
  if public.reserve_loophole_alert(monitor.id, monitor.check_claim_id) then
    raise exception 'The same alert could be reserved twice';
  end if;
  update public.billing_monitors set last_checked_at = now(), check_claim_id = null, check_claim_expires_at = null
  where id = monitor.id;
  if exists (select 1 from public.claim_loophole_monitors(1)) then
    raise exception 'A monitor was claimed twice on the same UTC day';
  end if;
  perform public.apply_loophole_subscription(workspace_id, 'cus_fixture', 'sub_fixture', 'canceled', false, 200);
  perform public.apply_loophole_subscription(workspace_id, 'cus_fixture', 'sub_fixture', 'active', true, 150);
  if (select plan from public.workspaces where id = workspace_id) <> 'free' then
    raise exception 'A stale Stripe event restored Pro';
  end if;
  if (select schedule_enabled from public.billing_monitors where id = monitor.id) then
    raise exception 'Stripe downgrade left a monitor active';
  end if;

  perform public.apply_loophole_paddle_subscription(workspace_id, owner_id, 'ctm_fixture', 'sub_paddle', 'active', 'indie', '2026-12-10T00:01:00Z');
  if (select plan from public.workspaces where id = workspace_id) <> 'indie'
    or public.save_loophole_snapshot(workspace_id, owner_id, 'Fixture', 'billing_forecast', '{}', 0, 0) is null then
    raise exception 'Paddle Indie did not grant workspace history';
  end if;
  perform public.apply_loophole_paddle_subscription(workspace_id, owner_id, 'ctm_fixture', 'sub_paddle', 'active', 'pro', '2026-12-10T00:02:00Z');
  if (select plan from public.workspaces where id = workspace_id) <> 'pro' then
    raise exception 'Paddle Team did not grant Pro';
  end if;
  update public.billing_monitors set schedule_enabled = true where id = monitor.id;
  perform public.apply_loophole_paddle_subscription(workspace_id, owner_id, 'ctm_fixture', 'sub_paddle', 'past_due', 'free', '2026-12-10T00:03:00Z');
  perform public.apply_loophole_paddle_subscription(workspace_id, owner_id, 'ctm_fixture', 'sub_paddle', 'active', 'pro', '2026-12-10T00:02:00Z');
  if (select plan from public.workspaces where id = workspace_id) <> 'free'
    or (select schedule_enabled from public.billing_monitors where id = monitor.id) then
    raise exception 'Past-due Paddle subscription retained access or stale events restored it';
  end if;

  if not public.take_loophole_request_quota('{"b":1}') then
    raise exception 'First quota request was denied';
  end if;
  if public.take_loophole_request_quota('{"a":1,"b":1}') then
    raise exception 'A request passed with an exhausted quota';
  end if;
  if not public.take_loophole_request_quota('{"a":1}') then
    raise exception 'A rejected request consumed another bucket';
  end if;
  if public.take_loophole_request_quota('{"a":1}') then
    raise exception 'Shared quotas exceeded limits or charged a rejected request';
  end if;
end;
$$;

rollback;
