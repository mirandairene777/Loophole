create table public.billing_monitors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_ref text not null check (char_length(project_ref) between 1 and 64),
  project_name text not null check (char_length(project_name) between 1 and 120),
  plan_tier text not null check (plan_tier in ('free', 'pro')),
  alert_threshold_pct integer not null default 80 check (alert_threshold_pct between 50 and 95),
  webhook_url text not null check (char_length(webhook_url) between 1 and 2048),
  last_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, project_ref)
);

alter table public.billing_monitors enable row level security;

revoke all on public.billing_monitors from anon, public;
grant select, insert, update, delete on public.billing_monitors to authenticated;

create policy "Read own billing monitors" on public.billing_monitors
  for select to authenticated using (auth.uid() = user_id);
create policy "Create own billing monitors" on public.billing_monitors
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Update own billing monitors" on public.billing_monitors
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Delete own billing monitors" on public.billing_monitors
  for delete to authenticated using (auth.uid() = user_id);
