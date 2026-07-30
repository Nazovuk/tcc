# Phase B Cloud Migration and Sync

## Manual prerequisite

Apply `supabase/migrations/20260729210000_phase_b_cloud_sync.sql` in the configured Supabase project before exposing a working migration control. Until the tables can be queried, TCC keeps Phase B unavailable and continues local-only tracking.

## Data model and authority

`workout_sessions`, `exercise_results`, and `body_measurements` are normalised user-owned records. `cloud_user_state` contains durable settings, programme/template state, progression state, notes, deload history, and AI Coach preferences. It deliberately excludes backup reminders, temporary UI state, the workout cursor, and help counters.

Current TCC body data has typed columns for weight, waist, neck, chest, thigh, notes, local date/timestamp/timezone, and photo metadata. The app does not persist a body-fat percentage: its Navy estimate is derived from waist, neck, and height, so no body-fat column is required in Phase B.

`client_id` / `client_result_id` are user-scoped unique keys. Retry uses upsert, so a partial transfer can be safely repeated. Only after all batches succeed is `cloud_user_state.migration_status` set to `complete`.

## Conflict policy

- Completed workout/results are append-oriented and deduplicated by durable client identity.
- Measurements coexist by durable client identity; no same-date merge occurs.
- Settings/template payload is last-write-wins by `updated_at` during an explicit successful sync.
- Progression is reconciled from canonical completed history after hydration; template defaults never override completed next-weight evidence.
- Tombstones are available for future durable deletes, preventing an offline device from resurrecting an intentionally deleted record.
- Conflicting edits to a mutable record are surfaced as a sync error until a deterministic retry completes; no silent cross-user merge occurs.

## Offline behaviour

TCC retains the existing localStorage application state as its offline cache. A small IndexedDB queue stores only mutation identifiers and user IDs, never Supabase tokens. Sync retries the current local snapshot after connectivity returns; upserts and unique constraints make replay idempotent.

## Photos

Base64/browser-local check-in photos are not uploaded. Safe photo metadata is synced with body measurements, while the original images remain on their originating device. Bundled exercise media remains application content and is never uploaded.
