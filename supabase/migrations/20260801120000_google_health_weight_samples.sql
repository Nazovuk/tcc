create table if not exists public.google_health_weight_samples (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_record_key text not null,
  measured_at timestamptz not null,
  local_date date not null,
  time_zone text not null check (length(trim(time_zone)) > 0),
  weight_kg numeric not null check (weight_kg > 0 and weight_kg < 1000),
  source_platform text,
  source_recording_method text,
  imported_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, source_record_key)
);

alter table public.google_health_weight_samples enable row level security;
revoke all privileges on table public.google_health_weight_samples from anon, authenticated, public;
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.google_health_weight_samples to service_role;

create or replace function public.set_google_health_weight_samples_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin new.updated_at = timezone('utc'::text, now()); return new; end;
$$;
drop trigger if exists google_health_weight_samples_set_updated_at on public.google_health_weight_samples;
create trigger google_health_weight_samples_set_updated_at before update on public.google_health_weight_samples
for each row execute function public.set_google_health_weight_samples_updated_at();
