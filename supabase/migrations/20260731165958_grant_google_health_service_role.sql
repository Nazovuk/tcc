-- Corrective grant for installations where the initial connection migration was already applied.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.google_health_connections to service_role;
