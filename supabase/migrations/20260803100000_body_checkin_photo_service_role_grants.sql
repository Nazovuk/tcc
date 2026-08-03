-- Trusted server routes read and update body check-ins while handling private photos.
-- Browser roles and existing RLS policies remain unchanged.
grant usage on schema public to service_role;
grant select, insert, update, delete
on table public.body_measurements
to service_role;
