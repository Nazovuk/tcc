# Visual Progress AI

Visual Progress AI is a separate, user-triggered photo comparison flow. TCC remains the source of truth for measurements, workouts and strength calculations; the provider only returns cautious observations about visible differences.

## Architecture

The browser sends only the two owned check-in IDs, explicit consent flags and sanitized numeric context to `POST /api/visual-progress/analyse`. The server authenticates the Supabase user, verifies both check-ins and their private `visualPhotos` metadata, downloads only matched Front/Side/Back objects from the private `body-checkin-photos` bucket, and sends them to the configured vision provider. Browser code never receives a provider key, private storage bytes or a provider payload.

The first adapter uses the existing OpenAI Responses API configuration:

- `AI_COACH_API_KEY` (server-only)
- `AI_COACH_BASE_URL` (optional, server-only)
- `AI_COACH_MODEL` (optional, defaults to `gpt-4.1-mini`)

The provider request uses `store: false`, low-detail image input and a strict JSON schema. Upload preparation already limits stored capture images to a maximum 1600-pixel dimension. Reports contain only validated structured text and check-in references; they never contain photo bytes, signed URLs or private storage paths.

## Consent and retention

`Visual Progress AI` and `Progress photos` are separate Settings controls and are off by default. Each analysis also requires an explicit confirmation dialog. `Retain AI report history` controls whether the validated report is stored in `visual_progress_ai_reports`; when disabled, the report is returned for the current session only. `Analyse again` bypasses the matching cached report.

## Supabase

Apply `supabase/migrations/20260801223000_visual_progress_ai_reports.sql` in the Supabase SQL Editor. It creates a user-owned report table with RLS enabled and no browser-role privileges. The trusted server routes use the service-role client after authentication and ownership checks. Account deletion removes the reports and private photo objects.

## Provider limitations

If no server provider key is configured, the UI reports `AI analysis is not configured` and sends no photos. Provider errors, timeouts and invalid structured responses leave check-ins unchanged. This feature does not estimate exact body fat, circumference, weight or muscle mass and is not a medical assessment.
