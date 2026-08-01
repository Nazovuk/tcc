alter table public.google_health_daily_snapshots
  add column if not exists sleep_session_minutes integer,
  add column if not exists sleep_asleep_minutes integer,
  add column if not exists sleep_awake_minutes integer,
  add column if not exists sleep_calculation_method text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'google_health_sleep_session_minutes_nonnegative') then
    alter table public.google_health_daily_snapshots
      add constraint google_health_sleep_session_minutes_nonnegative check (sleep_session_minutes is null or sleep_session_minutes >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'google_health_sleep_asleep_minutes_nonnegative') then
    alter table public.google_health_daily_snapshots
      add constraint google_health_sleep_asleep_minutes_nonnegative check (sleep_asleep_minutes is null or sleep_asleep_minutes >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'google_health_sleep_awake_minutes_nonnegative') then
    alter table public.google_health_daily_snapshots
      add constraint google_health_sleep_awake_minutes_nonnegative check (sleep_awake_minutes is null or sleep_awake_minutes >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'google_health_sleep_calculation_method_valid') then
    alter table public.google_health_daily_snapshots
      add constraint google_health_sleep_calculation_method_valid check (sleep_calculation_method is null or sleep_calculation_method in ('stages', 'session-interval', 'unavailable'));
  end if;
end $$;
