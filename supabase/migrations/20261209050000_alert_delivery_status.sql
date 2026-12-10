begin;

alter table public.billing_monitors
  add column last_delivery_status text check (last_delivery_status in ('sending', 'sent', 'rejected', 'uncertain')),
  add column last_delivery_reason text check (last_delivery_reason in ('rate_limited', 'destination_rejected', 'delivery_unconfirmed')),
  add column last_delivery_at timestamptz;

commit;
