begin;

-- Preserve the configured Auth hook endpoint while retiring guest signup.
create or replace function public.verify_guest_signup(event jsonb)
returns jsonb
language sql
set search_path = ''
as $$
  select case
    when (event->'user'->>'is_anonymous')::boolean is true then
      jsonb_build_object('error', jsonb_build_object(
        'http_code', 403, 'message', 'Anonymous sign-in is disabled.'
      ))
    else '{}'::jsonb
  end;
$$;

revoke insert on public.guest_verifications from service_role;

commit;
