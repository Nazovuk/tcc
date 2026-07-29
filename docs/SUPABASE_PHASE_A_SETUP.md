# Supabase Phase A Setup

Phase A adds identity and a profile row only. It does not upload `tcc-state-v1`, workout history, body metrics, photos, or Google Health data.

## 1. Create and migrate the project

1. Create a Supabase project.
2. Open the SQL Editor and apply `supabase/migrations/20260729190000_phase_a_profiles.sql`.
3. In Table Editor, confirm `public.profiles` has RLS enabled. The four policies must each use `auth.uid() = user_id`.

## 2. Configure Google sign-in

1. In Supabase Authentication, enable the Google provider.
2. Create a Google OAuth web client and enter its client ID and secret in Supabase. This is standard identity sign-in only; do not request Google Health scopes.
3. In Supabase Authentication URL Configuration, set Site URL to `https://gym-trainer-transformation.vercel.app`.
4. Add these Redirect URLs exactly:
   - `https://gym-trainer-transformation.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback`
   - `http://127.0.0.1:3000/auth/callback`

The application sends users to `/auth/callback?next=/?tab=settings`; the query string is not part of the allow-list URL.

## 3. Configure Vercel and local development

Add these Production and Preview environment variables in Vercel, then redeploy:

```text
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is the canonical browser key. During transition only, TCC also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY` when it contains a valid `sb_publishable_...` key or a legacy Supabase JWT with `role: anon`; do not set both public-key variables. Replace the alias with the canonical name after confirming sign-in.

`SUPABASE_SERVICE_ROLE_KEY` is used only by the server-side account-deletion route. Its absence does not disable normal Google sign-in. Never put it in a `NEXT_PUBLIC_` variable, browser code, or client configuration. For local development, add the same values to an uncommitted `.env.local` file.

## 4. Verify Phase A

1. Open Settings -> Account and sign in with Google.
2. Confirm the callback returns to Settings and a single profile row is created.
3. Sign out, refresh, and sign in again to verify cookie session restoration.
4. With a second test user, verify neither user can select, update, or delete the other user's `profiles` row.
5. Test Delete TCC cloud account using a disposable account. This deletes the Supabase profile/Auth user but intentionally preserves browser-local TCC data.

Until all variables and the Google provider are configured, production truthfully stays in Local-only mode and does not render a non-functional sign-in action.

## Phase B boundary

Any cloud upload must use an explicit migration flow, per-user ownership checks, schema versioning, and a user-visible confirmation. Do not add data synchronisation or Google Health consent to Phase A.
