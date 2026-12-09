begin;

create table public.guest_verifications (
  proof_hash text primary key,
  challenge_hash text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

alter table public.guest_verifications enable row level security;
revoke all on public.guest_verifications from public, anon, authenticated;
grant insert on public.guest_verifications to service_role;

-- Register this as the Supabase Before User Created hook. The guest proof is
-- issued only after Siteverify succeeds and can be claimed by only one signup.
create function public.verify_guest_signup(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proof text;
begin
  if (event->'user'->>'is_anonymous')::boolean is not true then
    return '{}'::jsonb;
  end if;

  proof := event->'user'->'user_metadata'->>'loophole_guest_proof';
  if proof ~ '^[a-f0-9]{64}$' then
    update public.guest_verifications
    set used_at = now()
    where proof_hash = encode(sha256(decode(proof, 'hex')), 'hex')
      and used_at is null and created_at > now() - interval '2 minutes';
    if found then return '{}'::jsonb; end if;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Complete guest verification before signing in.'
  ));
end;
$$;

revoke all on function public.verify_guest_signup(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.verify_guest_signup(jsonb) to supabase_auth_admin;

create function public.strip_guest_signup_proof()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - 'loophole_guest_proof';
  return new;
end;
$$;

revoke all on function public.strip_guest_signup_proof() from public, anon, authenticated;
grant execute on function public.strip_guest_signup_proof() to supabase_auth_admin;

create trigger strip_guest_signup_proof
before insert on auth.users
for each row when (new.is_anonymous is true)
execute function public.strip_guest_signup_proof();

create function public.cleanup_expired_guests()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count bigint := 0;
  deferred_count bigint := 0;
  guest_id uuid;
  affected bigint;
begin
  begin
    delete from auth.users
    where is_anonymous is true and created_at < now() - interval '24 hours';
    get diagnostics deleted_count = row_count;
  exception when foreign_key_violation then
    -- Legacy guest-owned records can block deletion. Keep those accounts
    -- available for ownership remediation and still clean up other guests.
    for guest_id in select id from auth.users
      where is_anonymous is true and created_at < now() - interval '24 hours'
    loop
      begin
        delete from auth.users where id = guest_id
          and is_anonymous is true and created_at < now() - interval '24 hours';
        get diagnostics affected = row_count;
        deleted_count := deleted_count + affected;
      exception when foreign_key_violation then
        deferred_count := deferred_count + 1;
      end;
    end loop;
  end;

  -- Keep even consumed proofs longer than Turnstile's five-minute validity so
  -- parallel or repeated Siteverify responses cannot create extra signups.
  delete from public.guest_verifications where created_at < now() - interval '10 minutes';
  return jsonb_build_object('deleted', deleted_count, 'deferred', deferred_count);
end;
$$;

revoke all on function public.cleanup_expired_guests() from public, anon, authenticated;
grant execute on function public.cleanup_expired_guests() to service_role;

alter table public.systems enable row level security;

-- Restrictive policies apply alongside all existing permissive ownership policies.
-- Keep reads unchanged and independently gate each write operation.
create policy "Systems require member insert" on public.systems as restrictive
  for insert to authenticated with check ((auth.jwt()->>'is_anonymous')::boolean is not true);
create policy "Systems require member update" on public.systems as restrictive
  for update to authenticated using ((auth.jwt()->>'is_anonymous')::boolean is not true)
  with check ((auth.jwt()->>'is_anonymous')::boolean is not true);
create policy "Systems require member delete" on public.systems as restrictive
  for delete to authenticated using ((auth.jwt()->>'is_anonymous')::boolean is not true);

create policy "Workspaces require member insert" on public.workspaces as restrictive
  for insert to authenticated with check ((auth.jwt()->>'is_anonymous')::boolean is not true);
create policy "Workspaces require member update" on public.workspaces as restrictive
  for update to authenticated using ((auth.jwt()->>'is_anonymous')::boolean is not true)
  with check ((auth.jwt()->>'is_anonymous')::boolean is not true);
create policy "Workspaces require member delete" on public.workspaces as restrictive
  for delete to authenticated using ((auth.jwt()->>'is_anonymous')::boolean is not true);

create policy "Billing monitors require member insert" on public.billing_monitors as restrictive
  for insert to authenticated with check ((auth.jwt()->>'is_anonymous')::boolean is not true);
create policy "Billing monitors require member update" on public.billing_monitors as restrictive
  for update to authenticated using ((auth.jwt()->>'is_anonymous')::boolean is not true)
  with check ((auth.jwt()->>'is_anonymous')::boolean is not true);
create policy "Billing monitors require member delete" on public.billing_monitors as restrictive
  for delete to authenticated using ((auth.jwt()->>'is_anonymous')::boolean is not true);

commit;
