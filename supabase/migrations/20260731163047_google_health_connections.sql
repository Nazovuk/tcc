-- Google Health credentials are encrypted and are accessible only to trusted server code.
create table if not exists public.google_health_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_refresh_token text not null,
  encryption_iv text not null,
  encryption_auth_tag text not null,
  encryption_version integer not null default 1 check (encryption_version = 1),
  granted_scopes text[] not null default '{}',
  connected_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  last_verified_at timestamptz,
  token_status text not null default 'active' check (token_status in ('active', 'reconnect-required'))
);

alter table public.google_health_connections enable row level security;

-- This project does not auto-expose new tables. The browser receives no grants or policies.
revoke all privileges on table public.google_health_connections from anon, authenticated, public;
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.google_health_connections to service_role;

create or replace function public.set_google_health_connections_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

drop trigger if exists google_health_connections_set_updated_at on public.google_health_connections;
create trigger google_health_connections_set_updated_at
before update on public.google_health_connections
for each row execute function public.set_google_health_connections_updated_at();
