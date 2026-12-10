begin;

update public.billing_monitors set check_interval_hours = 24 where check_interval_hours <> 24;
alter table public.billing_monitors alter column check_interval_hours set default 24;

create or replace function public.claim_loophole_monitors(p_limit int)
returns setof public.billing_monitors language sql set search_path = '' as $$
  with due as (
    select m.id from public.billing_monitors m join public.workspaces w on w.id = m.workspace_id
    where w.plan = 'pro' and m.schedule_enabled and m.encrypted_pat is not null
      and (m.check_claim_expires_at is null or m.check_claim_expires_at <= now())
      and (m.last_checked_at is null or m.last_checked_at < date_trunc('day', now(), 'UTC'))
    order by m.last_checked_at nulls first, m.id
    limit greatest(0, least(p_limit, 40))
    for update of m skip locked
  )
  update public.billing_monitors m set check_claim_id = gen_random_uuid(), check_claim_expires_at = now() + interval '5 minutes'
  from due where m.id = due.id returning m.*;
$$;

commit;
