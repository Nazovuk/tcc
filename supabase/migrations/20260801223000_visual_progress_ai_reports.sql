-- Visual Progress AI Sprint A1: server-side, user-owned structured reports only.
create table if not exists public.visual_progress_ai_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  baseline_check_in_id text not null,
  comparison_check_in_id text not null,
  analysed_views text[] not null,
  provider text not null,
  model text not null,
  schema_version integer not null,
  structured_report jsonb not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  constraint visual_progress_ai_reports_pair_check check (baseline_check_in_id <> comparison_check_in_id)
);

create index if not exists visual_progress_ai_reports_user_created_idx on public.visual_progress_ai_reports(user_id, created_at desc);
create unique index if not exists visual_progress_ai_reports_pair_unique on public.visual_progress_ai_reports(user_id, baseline_check_in_id, comparison_check_in_id, schema_version);
alter table public.visual_progress_ai_reports enable row level security;
revoke all privileges on table public.visual_progress_ai_reports from anon, authenticated;

-- Browser roles receive no report or photo access. Trusted server routes use service role.
