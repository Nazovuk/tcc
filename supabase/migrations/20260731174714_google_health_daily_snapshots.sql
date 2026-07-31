create table if not exists public.google_health_daily_snapshots (
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  time_zone text not null check (length(trim(time_zone)) > 0),
  steps integer check (steps is null or steps >= 0),
  sleep_minutes integer check (sleep_minutes is null or sleep_minutes >= 0),
  resting_heart_rate numeric check (resting_heart_rate is null or resting_heart_rate between 20 and 250),
  sleep_session_count integer not null default 0 check (sleep_session_count >= 0),
  sleep_stages_available boolean,
  source text not null default 'google-health' check (source = 'google-health'),
  synced_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, snapshot_date)
);

alter table public.google_health_daily_snapshots enable row level security;
revoke all privileges on table public.google_health_daily_snapshots from anon, authenticated, public;
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.google_health_daily_snapshots to service_role;

create or replace function public.set_google_health_daily_snapshots_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin new.updated_at = timezone('utc'::text, now()); return new; end;
$$;
drop trigger if exists google_health_daily_snapshots_set_updated_at on public.google_health_daily_snapshots;
create trigger google_health_daily_snapshots_set_updated_at before update on public.google_health_daily_snapshots
for each row execute function public.set_google_health_daily_snapshots_updated_at();
