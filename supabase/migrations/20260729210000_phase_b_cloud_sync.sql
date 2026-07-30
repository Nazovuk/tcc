-- Phase B: user-owned TCC workout/body data. Apply manually before enabling migration UI.
-- Browser clients use the authenticated publishable key; service role is never required for sync.

create table if not exists public.cloud_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  migration_status text not null default 'not_started' check (migration_status in ('not_started', 'complete')),
  cloud_schema_version integer not null default 1,
  state_payload jsonb not null default '{}'::jsonb,
  last_successful_sync_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.workout_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  template_id text not null,
  workout_date date not null,
  readiness jsonb not null default '{}'::jsonb,
  completed boolean not null default false,
  session_payload jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  schema_version integer not null default 1,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint workout_sessions_user_client_id_key unique (user_id, client_id),
  constraint workout_sessions_id_user_id_key unique (id, user_id)
);

create table if not exists public.exercise_results (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  client_result_id text not null,
  exercise_id text not null,
  legacy_exercise_id text,
  result_status text not null check (result_status in ('done', 'failed', 'tooEasy', 'tooHard')),
  target_weight_kg numeric not null,
  next_weight_kg numeric not null,
  completed_at timestamptz not null,
  result_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint exercise_results_user_client_result_id_key unique (user_id, client_result_id),
  constraint exercise_results_session_owner_fkey foreign key (session_id, user_id)
    references public.workout_sessions(id, user_id) on delete cascade
);

create table if not exists public.body_measurements (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  source text not null default 'manual_tcc',
  measured_at timestamptz not null,
  local_date date not null,
  timezone text not null default 'UTC',
  weight_kg numeric,
  waist_cm numeric,
  neck_cm numeric,
  chest_cm numeric,
  thigh_cm numeric,
  notes text,
  photo_metadata jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint body_measurements_user_client_id_key unique (user_id, client_id)
);

create table if not exists public.tcc_tombstones (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('workout_session', 'exercise_result', 'body_measurement')),
  client_entity_id text not null,
  deleted_at timestamptz not null default timezone('utc'::text, now()),
  unique (user_id, entity_type, client_entity_id)
);

create index if not exists workout_sessions_user_date_idx on public.workout_sessions(user_id, workout_date);
create index if not exists exercise_results_user_completed_idx on public.exercise_results(user_id, completed_at);
create index if not exists body_measurements_user_measured_idx on public.body_measurements(user_id, measured_at);

alter table public.cloud_user_state enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.exercise_results enable row level security;
alter table public.body_measurements enable row level security;
alter table public.tcc_tombstones enable row level security;

-- New tables are not automatically exposed/granted in this Supabase project.
-- RLS remains the owner-enforcement layer; anon receives no Phase B table access.
grant usage on schema public to authenticated;
revoke all privileges on table public.cloud_user_state, public.workout_sessions, public.exercise_results, public.body_measurements, public.tcc_tombstones from anon, public;
grant select, insert, update, delete on table public.cloud_user_state, public.workout_sessions, public.exercise_results, public.body_measurements, public.tcc_tombstones to authenticated;
-- No sequence grants are needed: all primary keys are client-generated UUIDs.

do $$
declare table_name text;
begin
  foreach table_name in array array['cloud_user_state', 'workout_sessions', 'exercise_results', 'body_measurements', 'tcc_tombstones'] loop
    execute format('drop policy if exists %I on public.%I', table_name || '_select_own', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_insert_own', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_update_own', table_name);
    execute format('drop policy if exists %I on public.%I', table_name || '_delete_own', table_name);
    execute format('create policy %I on public.%I for select to authenticated using (auth.uid() = user_id)', table_name || '_select_own', table_name);
    execute format('create policy %I on public.%I for insert to authenticated with check (auth.uid() = user_id)', table_name || '_insert_own', table_name);
    execute format('create policy %I on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', table_name || '_update_own', table_name);
    execute format('create policy %I on public.%I for delete to authenticated using (auth.uid() = user_id)', table_name || '_delete_own', table_name);
  end loop;
end $$;

create or replace function public.set_phase_b_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin new.updated_at = timezone('utc'::text, now()); return new; end; $$;

drop trigger if exists cloud_user_state_set_updated_at on public.cloud_user_state;
create trigger cloud_user_state_set_updated_at before update on public.cloud_user_state for each row execute function public.set_phase_b_updated_at();
drop trigger if exists workout_sessions_set_updated_at on public.workout_sessions;
create trigger workout_sessions_set_updated_at before update on public.workout_sessions for each row execute function public.set_phase_b_updated_at();
drop trigger if exists exercise_results_set_updated_at on public.exercise_results;
create trigger exercise_results_set_updated_at before update on public.exercise_results for each row execute function public.set_phase_b_updated_at();
drop trigger if exists body_measurements_set_updated_at on public.body_measurements;
create trigger body_measurements_set_updated_at before update on public.body_measurements for each row execute function public.set_phase_b_updated_at();

-- RLS verification (run as two authenticated test users):
-- select * from public.workout_sessions; -- must only return the current user's rows.
-- update public.body_measurements set notes = 'x' where user_id <> auth.uid(); -- must affect zero rows.
