create table public.subscriptions (
  subscription_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  price_id text not null,
  status text not null,
  expires_at timestamptz,
  occurred_at timestamptz not null
);
create index subscriptions_user on public.subscriptions(user_id);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from public, anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
create policy read_own on public.subscriptions for select to authenticated using (auth.uid() = user_id);

create function public.guard_subscription_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.occurred_at <= old.occurred_at or old.user_id <> new.user_id then return null; end if;
  return new;
end;
$$;
create trigger subscription_order before update on public.subscriptions
for each row execute function public.guard_subscription_update();
