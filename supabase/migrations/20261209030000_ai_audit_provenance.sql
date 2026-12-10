begin;

alter table public.ai_audits add column server_generated boolean not null default false;

revoke insert, update, delete, truncate on table public.ai_audits from public, anon, authenticated;
-- Table-level revokes do not remove the older column-level grants.
revoke insert (system_id, loopholes, defense_questions, readiness_score, verdict_summary, url_scan_notes),
  update (system_id, loopholes, defense_questions, readiness_score, verdict_summary, url_scan_notes)
  on table public.ai_audits from public, anon, authenticated;
drop policy if exists "Creators insert their AI audits" on public.ai_audits;
drop policy if exists "Creators update their AI audits" on public.ai_audits;
grant select, insert, update on table public.ai_audits to service_role;

commit;
