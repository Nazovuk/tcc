# Google Health Connection

## Weight import

Google Health weight uses the official v4 sample endpoint:

`GET https://health.googleapis.com/v4/users/me/dataTypes/weight/dataPoints`

The server filters `weight.sample_time.physical_time`, converts `weight.weight_grams` to canonical kilograms, hashes the provider data-point name before storage, and retains only the normalized observation metadata needed by TCC. Weight samples are stored in `google_health_weight_samples` with service-role-only access and are never placed in `AppState`, Cloud Sync payloads, or JSON backups. Manual check-ins and the initial assessment remain TCC-owned data; the Body and Progress views merge them with stored Google observations without rewriting either source.

Apply `supabase/migrations/20260801120000_google_health_weight_samples.sql` in the Supabase SQL editor before enabling production weight sync. The migration enables RLS, grants no access to `anon` or `authenticated`, and grants only the service role the table operations needed by server routes.

The first successful sync reads up to 90 days. Later syncs use an eight-day overlap and extend the window when either the daily snapshot or weight sample cursor is older. A disconnect removes authorization only; already imported weight observations remain available and are labelled as no longer updating until reconnection.

TCC's production Google Health connection is separate from ordinary Google sign-in and from the diagnostic proof routes.

## OAuth flow

`GET /api/google-health/connect` requires an existing TCC session, then starts Supabase Google OAuth with the four canonical Google Health scopes and offline consent parameters. The shared callback identifies the `google-health-connect` marker, requires a provider access token and refresh token, confirms all scopes through Google's token-info endpoint, encrypts the refresh token, and verifies the access token with Google Health identity.

The proof routes under `/api/google-health/test` remain isolated diagnostics. They use a one-time encrypted cookie and are not exposed by the Settings UI.

## Token lifecycle

Only the Google refresh token is retained. `GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY` is a base64-encoded 32-byte key and encrypts the token with AES-256-GCM using a fresh 96-bit IV and authentication tag for every write. Access tokens exist only in the server request that refreshes and verifies them.

`POST /api/google-health/test-connection` decrypts the refresh token, exchanges it at Google's token endpoint, calls the Health identity endpoint, and records a verification time. An `invalid_grant` response marks the connection as reconnect-required. No health records are stored.

`POST /api/google-health/disconnect` attempts revocation and always deletes the encrypted record, preserving the TCC/Supabase session.

## Database security

Apply `supabase/migrations/20260731163047_google_health_connections.sql` in the Supabase SQL Editor before deploying. The table has RLS enabled and all browser roles are explicitly revoked. Only server-side code using `SUPABASE_SERVICE_ROLE_KEY` accesses it after deriving the user ID from the authenticated Supabase session.

## Daily health snapshots

`google_health_daily_snapshots` is a separate server-managed record set. It stores only normalized daily steps, sleep minutes, resting heart rate, sleep-session count, timezone and sync timestamps. It is not copied into local TCC backups or cloud-state payloads. Apply `supabase/migrations/20260731174714_google_health_daily_snapshots.sql` before enabling sync.

The first foreground sync requests up to 90 calendar days. Later syncs use the newest stored date plus a seven-day overlap, capped at 90 days. Sleep is attributed to the calendar date on which its session ends in the Google Health timezone; valid sessions are summed for that date. Missing values remain `null`, never zero.

Today reads the stored snapshot for TCC's selected date. A snapshot older than six hours is marked as update-available; data remains visible. Disconnect preserves imported snapshots so historical Today views remain intact, but future syncing stops. A future privacy workflow can add explicit health-data deletion.

## Required server variables

- `GOOGLE_HEALTH_OAUTH_CLIENT_ID`
- `GOOGLE_HEALTH_OAUTH_CLIENT_SECRET`
- `GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Set these for Production and Preview only. Never expose them through `NEXT_PUBLIC_` variables, browser code, logs, or backups.

## Deployment and reconnects

Deploy only after the migration is applied and all four variables are present. A user whose Google refresh token is revoked sees a reconnect action. Future work may remove the temporary proof routes after the production connection has remained stable; no background sync or health-data persistence is part of this implementation.
