# Visual Progress AI

Visual Progress AI is a separate, user-triggered photo comparison flow. TCC remains the source of truth for measurements, workouts and strength calculations; the provider only returns cautious observations about visible differences.

## Architecture

The browser sends only the two owned check-in IDs, explicit consent flags and sanitized numeric context to `POST /api/visual-progress/analyse`. The server authenticates the Supabase user, verifies both check-ins and their private `visualPhotos` metadata, downloads only matched Front/Side/Back objects from the private `body-checkin-photos` bucket, and sends them to the configured vision provider. Browser code never receives a provider key, private storage bytes or a provider payload.

The common server-only adapter supports Google Gemini and OpenAI:

- managed Gemini: `GEMINI_API_KEY`, `GEMINI_VISUAL_MODEL`, `GEMINI_MODEL` (defaults to `gemini-3.6-flash`)
- managed OpenAI: `OPENAI_API_KEY`, `OPENAI_MODEL` (defaults to `gpt-4.1-mini`)
- legacy OpenAI aliases: `AI_COACH_API_KEY`, `AI_COACH_MODEL`
- signed-in users may use encrypted BYOK credentials through `/api/ai-provider`

The browser never receives provider credentials. TCC does not silently switch away from the selected provider when it is unavailable.

Visual Progress uses the registered `visual-progress-comparison` prompt at version 1 and report schema version 1. Prompt construction is isolated in `lib/ai/prompts/visual-progress.ts`; provider adapters receive a neutral request contract and contain no product prompt. The Gemini adapter uses `generateContent` with inline server-fetched image bytes, structured JSON output and no deprecated sampling parameters.

The provider request uses `store: false`, low-detail image input and a strict JSON schema. Upload preparation already limits stored capture images to a maximum 1600-pixel dimension. Reports contain only validated structured text and check-in references; they never contain photo bytes, signed URLs or private storage paths.

## Consent and retention

`Visual Progress AI` and `Progress photos` are separate Settings controls and are off by default. Each analysis also requires an explicit confirmation dialog. `Retain AI report history` controls whether the validated report is stored in `visual_progress_ai_reports`; when disabled, the report is returned for the current session only. `Analyse again` bypasses the matching cached report.

## Supabase

Apply `supabase/migrations/20260801223000_visual_progress_ai_reports.sql` in the Supabase SQL Editor. It creates a user-owned report table with RLS enabled and no browser-role privileges. The trusted server routes use the service-role client after authentication and ownership checks. Account deletion removes the reports and private photo objects.

Also apply the later corrective migration `supabase/migrations/20260802113000_visual_progress_ai_prompt_provenance.sql`. It adds nullable prompt provenance fields and replaces the cache uniqueness key without editing the already-applied historical migration. Rows created before this migration remain valid and are shown as legacy prompt versions.

## Provider limitations

If the selected provider is unavailable, the UI reports `AI provider not configured` or `Provider needs attention` and sends no photos. Gemini 3.5 Flash-Lite is capability-approved for image and structured output but remains an optional lower-cost choice; Gemini 3.6 Flash is the default. Provider errors, timeouts and invalid structured responses leave check-ins unchanged. Gemini photo analysis displays a Free Tier data-use disclosure before consent. This feature does not estimate exact body fat, circumference, weight or muscle mass and is not a medical assessment.
