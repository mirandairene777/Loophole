begin;

alter table public.systems
  add column architecture_type text not null default 'Full-Stack with Database'
    check (architecture_type in (
      'Frontend / Static Only', 'Full-Stack with Database',
      'Game / Interactive Build', 'API / Backend Service'
    ));

grant select (architecture_type) on public.systems to anon, authenticated;
grant insert (architecture_type) on public.systems to authenticated;

alter table public.ai_audits
  add column readiness_score int not null default 75 check (readiness_score between 0 and 100),
  add column verdict_summary text check (char_length(btrim(verdict_summary)) between 1 and 800),
  add column url_scan_notes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(url_scan_notes) = 'object'),
  drop constraint ai_audits_loopholes_check,
  add constraint ai_audits_loopholes_check check (
    jsonb_typeof(loopholes) = 'array' and jsonb_array_length(loopholes) <= 5
  );

grant insert (readiness_score, verdict_summary, url_scan_notes),
  update (readiness_score, verdict_summary, url_scan_notes)
  on public.ai_audits to authenticated;

commit;
