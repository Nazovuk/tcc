-- Visual Progress Sprint 1: private, metadata-only photo references.
-- Image bytes are stored in a private Storage bucket and are never placed in AppState.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('body-checkin-photos', 'body-checkin-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']::text[])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

alter table public.body_measurements add column if not exists visual_photos jsonb;

-- The application server uses the service role after checking the signed-in user's ownership.
-- No browser-facing Storage policy or global Storage privilege change is made here.
