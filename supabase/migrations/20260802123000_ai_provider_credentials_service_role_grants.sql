-- Server-only access for encrypted AI provider credentials.
-- Browser roles remain denied; trusted server routes use service_role.

grant select, insert, update, delete
on table public.ai_provider_credentials
to service_role;
