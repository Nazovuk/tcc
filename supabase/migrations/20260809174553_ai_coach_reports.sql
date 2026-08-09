-- Canonical, private AI Coach report history. Browser roles have no direct access;
-- authenticated TCC server routes enforce ownership before using service_role.
create table if not exists public.ai_coach_reports (
  user_id uuid not null references auth.users(id) on delete cascade,
  report_id text not null,
  generated_at timestamptz not null,
  provider text not null,
  model text not null,
  prompt_id text not null,
  prompt_version integer not null,
  schema_version integer not null,
  report_origin text not null default 'provider',
  evidence_fingerprint text not null,
  report_payload jsonb not null,
  payload_sha256 text not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, report_id),
  constraint ai_coach_reports_id_check check (length(report_id) between 1 and 160),
  constraint ai_coach_reports_provider_check check (provider in ('gemini', 'openai')),
  constraint ai_coach_reports_origin_check check (report_origin = 'provider'),
  constraint ai_coach_reports_versions_check check (prompt_version > 0 and schema_version > 0),
  constraint ai_coach_reports_payload_check check (jsonb_typeof(report_payload) = 'object'),
  constraint ai_coach_reports_sha256_check check (payload_sha256 ~ '^[a-f0-9]{64}$')
);

create index if not exists ai_coach_reports_user_generated_idx
  on public.ai_coach_reports(user_id, generated_at desc, report_id);

alter table public.ai_coach_reports enable row level security;

revoke all privileges on table public.ai_coach_reports from public, anon, authenticated;
revoke all privileges on table public.ai_coach_reports from service_role;

grant select, insert, delete
on table public.ai_coach_reports
to service_role;
