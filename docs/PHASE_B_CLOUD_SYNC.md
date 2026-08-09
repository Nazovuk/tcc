# Phase B Cloud Migration and Sync

## Manual prerequisite

Apply `supabase/migrations/20260729210000_phase_b_cloud_sync.sql` in the configured Supabase project before exposing a working migration control. Until the tables can be queried, TCC keeps Phase B unavailable and continues local-only tracking.

## Data model and authority

`workout_sessions`, `exercise_results`, and `body_measurements` are normalised user-owned records. `cloud_user_state` contains durable settings, programme/template state, progression state, notes, deload history, and AI Coach preferences. It deliberately excludes backup reminders, temporary UI state, the workout cursor, and help counters. Body rows retain their full non-image canonical payload so optional check-in fields are not lost outside the typed columns.

Current TCC body data has typed columns for weight, waist, neck, chest, thigh, notes, local date/timestamp/timezone, and photo metadata. The stable row payload preserves the remaining canonical check-in fields, including body-fat percentage and bilateral measurements, without storing local image bytes.

`client_id` / `client_result_id` are user-scoped unique keys. Retry uses upsert, so a partial transfer can be safely repeated. Only after all batches succeed is `cloud_user_state.migration_status` set to `complete`.

## Conflict policy

- Completed workout/results are append-oriented and deduplicated by durable client identity. A retry uses `ignoreDuplicates`, so stale clients cannot rewrite a completed historical row.
- Measurements coexist by durable client identity; no same-date merge occurs. A hydrated row may be edited only when its server `updated_at` still matches; a body tombstone always wins over a stale edit.
- Mutable `cloud_user_state` is written only through `apply_cloud_state_patch`. The database assigns a revision per bounded domain, not from a device clock.
- Programme definitions and their active programme reference are one domain. Progression, profile, initial assessment, equipment profiles, body goal, visual baseline, AI preferences, notes, deload dates, and each top-level setting are separate domains.
- `initial-assessment` owns only `AppState.initialAssessment`; `equipment-profiles` owns only `AppState.equipmentProfiles`. Missing keys in older cloud rows preserve the current compatible local value until a legitimate domain write initializes its server revision.
- A stale write to the same domain is rejected deterministically as `server-wins`; an independent stale-domain change may still apply. The client hydrates the server result after either outcome.
- Progression is reconciled from canonical completed history after hydration; template defaults never override completed next-weight evidence.
- Tombstones prevent an offline device from resurrecting an intentionally deleted Body check-in.
- Conflict telemetry contains only domain category, stale/winning revision, and resolution. It never contains notes, measurements, photos, reports, or account identifiers.

## Offline behaviour

TCC retains the existing localStorage application state as its offline cache. A small IndexedDB queue stores mutation identifiers, changed state domains, and server revisions observed before the local batch, never Supabase tokens. Sync retries the current local state after connectivity returns; append upserts, tombstones, and domain compare-and-set keep replay deterministic. Unknown legacy queue entries are retained for backup and refresh rather than being uploaded blindly.

## Photos

Base64/browser-local check-in photos are not uploaded. Safe photo metadata is synced with body measurements, while the original images remain on their originating device. Bundled exercise media remains application content and is never uploaded.
