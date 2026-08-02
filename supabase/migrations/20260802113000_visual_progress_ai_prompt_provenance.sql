-- Additive provenance for Visual Progress AI reports. Existing reports remain readable as legacy.
alter table public.visual_progress_ai_reports
  add column if not exists prompt_id text,
  add column if not exists prompt_version integer;

drop index if exists public.visual_progress_ai_reports_pair_unique;
drop index if exists public.visual_progress_ai_reports_provenance_unique;
create index if not exists visual_progress_ai_reports_provenance_idx
  on public.visual_progress_ai_reports(
    user_id,
    baseline_check_in_id,
    comparison_check_in_id,
    analysed_views,
    provider,
    model,
    coalesce(prompt_id, 'legacy'),
    coalesce(prompt_version, 0),
    schema_version,
    created_at desc
  );
