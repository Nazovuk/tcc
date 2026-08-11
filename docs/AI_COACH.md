# TCC AI Coach

## Architecture

TCC keeps workouts, progression and check-ins in the existing browser state under `tcc-state-v1`. AI Coach report history has a separate private canonical store, `public.ai_coach_reports`; browser state remains a bounded cache for fast and offline rendering:

1. The browser builds a small, consent-filtered snapshot from selected TCC categories.
2. The user reviews those categories and explicitly confirms the request.
3. `POST /api/ai-coach` enforces request, snapshot, photo and response limits.
4. `lib/ai-coach-provider.ts` calls the common Gemini/OpenAI adapter from the server.
5. The route completes schema, grounding, safety and recommendation validation.
6. When report-history retention is enabled, the authenticated server route persists only the final valid provider-origin report before reporting persisted success.
7. `GET /api/ai-coach/reports` hydrates the authenticated account's canonical history and merges it with local cache by stable report ID.

Fallback, rejected, mock and partially validated output never enters canonical report history. If persistence fails after a valid generation, the report remains transient for that session and the previous persisted report remains unchanged. A local-only report is never silently relabelled as persisted.

The browser never receives the API key. The key is not written to local storage, JSON backups, exported summaries or provider payloads.

The common provider adapter supports Google Gemini through the official Google Gen AI SDK and OpenAI through the Responses API. Gemini currently uses `generateContent` because the required text, image-input and structured-JSON behavior is already supported there; transport selection is centralized in the adapter. The UI and stored report depend on the TCC report schema rather than either provider's native response shape.

Model choices are controlled by the client-safe registry in `lib/ai/model-registry.ts`. `gemini-3.6-flash` is the recommended default for both features. `gemini-3.5-flash-lite` supports image input and structured output and is approved for both features as a faster, lower-cost option. `gemini-2.5-flash` remains readable for old saved configurations but is deprecated and is never the new default.

Managed model resolution is feature-specific: Visual Progress uses `GEMINI_VISUAL_MODEL`, then `GEMINI_MODEL`, then the registry default; AI Coach uses `GEMINI_COACH_MODEL`, then `GEMINI_MODEL`, then the registry default. Personal credentials remain shared per provider, while each feature can select a compatible model.

## Environment Variables

Configure these only in the local server environment or Vercel project settings:

```text
AI_PROVIDER=gemini
GEMINI_API_KEY=your-separately-issued-gemini-api-key
GEMINI_MODEL=gemini-3.6-flash
GEMINI_VISUAL_MODEL=gemini-3.6-flash
GEMINI_COACH_MODEL=gemini-3.6-flash
OPENAI_API_KEY=your-separately-issued-openai-api-key
OPENAI_MODEL=gpt-4.1-mini
AI_PROVIDER_ENCRYPTION_KEY=base64-encoded-32-byte-server-key
```

Optional:

```text
AI_COACH_MOCK_MODE=true
```

`AI_COACH_MOCK_MODE=true` is honoured only outside production. Mock reports are visibly labelled and are never presented as real provider analysis.

Legacy `AI_COACH_API_KEY` and `AI_COACH_MODEL` remain accepted as OpenAI-only compatibility aliases. Do not use `NEXT_PUBLIC_` for any provider key. New users default to `Use my own API key`; existing saved provider modes are preserved. A managed provider key alone never enables TCC AI. Managed mode requires `TCC_MANAGED_AI_ENABLED=true` and an explicit server-side demo entitlement in `TCC_MANAGED_AI_USER_IDS`; the browser receives only concise availability/readiness status. User keys are encrypted server-side and the browser sees only masked status. Future demo access must also add per-user quota checks before managed mode is enabled broadly.

The AI request boundary is: TCC evidence -> feature Prompt Builder -> provider-neutral request contract -> provider adapter -> one structured V1 report object -> canonical validation -> TCC normaliser. Gemini AI Coach uses the compact V1 report schema directly; there is no JSON-inside-JSON transport envelope or repair path. Malformed, truncated, safety-blocked, and empty responses are rejected without caching or persistence. Operational diagnostics record only structural completion metadata such as candidate count, finish reason, token count, and response length; they never record response content. Prompt IDs and integer versions live in `lib/ai/prompts/registry.ts`; versions change only when supplied instructions or context materially change. Report schema versions change only when the persisted report shape changes.

## B1 Intelligence Contract

AI Coach is decision support for training quality, adherence, recovery context and body-progress observations. It is not a medical professional, a diagnosis tool, or an autonomous programme controller. It may explain a supported programme-change suggestion, but it never changes a workout, progression target, goal, measurement, or programme itself.

`buildAICoachSnapshot` creates the bounded `AICoachEvidenceSnapshot` request package from canonical TCC selectors. It includes profile context where available, the active programme as current context, a current and previous seven-day summary, at most 28 days of detailed workouts, at most 12 check-ins, progression state, selected volume audit data, and a non-sensitive evidence catalog. Each historical workout resolves its template ID against every canonical programme, including archived programmes, and carries its own programme provenance. Missing ownership is marked `unknown`; legacy template-ID collisions are marked `ambiguous`; neither state falls back to the active programme. Initial Assessment remains a historical baseline and never becomes a current check-in. Raw photo bytes, signed URLs, credentials, provider state, backups, and unselected data are excluded.

Before a provider is called, TCC calculates deterministic, provenance-labelled signals for adherence, repeated failed progression outcomes, measurement recency, body trend availability, and explicit safety-sensitive notes. The provider interprets those signals; it does not calculate fundamental dates, rates, percentages, or completion counts. Every finding and priority action must cite known evidence or signal IDs. A provider response with invented references, unsafe health claims, more than three priority actions, or a claimed programme mutation is replaced by a deterministic safety-limited report.

Recovery data is currently not part of the AI Coach sharing permissions, even when Google Health data exists elsewhere in TCC. The snapshot explicitly declares recovery unavailable rather than inferring or leaking it. Workout, body, notes, volume audit, and progress-photo data remain independently permission-gated.

Prompt: `ai-coach-weekly-report` v9. Report schema: v4. Older persisted reports remain readable as history; they are not rewritten. Reports whose fingerprints predate programme-aware workout evidence are stale against the corrected evidence and cannot project to Weekly Coach.

## Consent Model

AI Coach is disabled by default. Progress-photo sharing is also off by default.

Settings independently control:

- AI Coach enabled
- Body measurements
- Workout and progression history
- Weekly Volume Audit
- Check-in notes
- Progress photos
- AI report-history retention

Every request opens a review screen showing the selected categories. Nothing is sent until the user chooses `Consent and send`. Disabling AI does not affect workouts, automatic progression, volume audit, check-ins, backup or export.

## Data Sent

Depending on consent, the snapshot can contain:

- Recomposition goal, goal date and waist target
- Current and previous seven-day completion summaries
- Up to 12 recent measurement check-ins
- Check-in notes
- Up to 28 days of workout results
- Done/Fail results, target and next load, and progression notes
- Per-exercise progression and deload summaries
- Current Weekly Volume Audit values
- A short summary of the previous AI report
- Selected, prepared progress photos and non-sensitive comparison metadata

TCC does not send the complete application state, backups, API credentials or unselected categories.

Google Health data is intentionally excluded from AI Coach B1 until it has an explicit, independently reviewed sharing permission. Sleep, HRV, resting heart rate and imported steps are therefore described as unavailable to this report and are never fabricated.

Gemini Free Tier disclosure: before a photo analysis request, TCC tells the user that the selected Gemini API tier may allow Google to use submitted content to improve its products. The user must explicitly accept that provider's terms for that request.

Retained Visual Progress reports also record provider, model, prompt ID/version, schema version and analysed views. Existing rows without those fields are displayed as `Legacy prompt version`. Cache reuse requires matching provider, model, prompt and schema provenance; `Analyse again` bypasses the cache. Model names, lifecycle and Free Tier availability are external Google/OpenAI controls and may change.

## Report Schema

A valid report contains:

- Covered period
- Overall status and confidence
- Executive summary
- Up to three evidence-referenced findings
- One to three evidence-referenced priority actions
- Short data coverage and limitations lists

Allowed overall statuses are `Good progress`, `Slow progress`, `Stalled`, `Possible recovery issue` and `Insufficient data`. Confidence is `Low`, `Moderate` or `High`.

Provider output is rejected unless it matches this schema. Malformed text is never rendered as trusted coaching. A failed refresh does not delete or replace the latest valid report.

Schema v4 is the V1 executive briefing. It deliberately replaces the previous large provider contract with an executive summary, up to three findings, one to three priority actions, short data coverage, and short limitations. Each finding and action must reference the supplied evidence or signal IDs; `programmeChangeApplied` is always `false`. Legacy schema v2/v3 reports remain readable. Reports retain provider, model, prompt, and schema provenance.

## Cost Control and Caching

- No background AI requests
- User-triggered analysis only
- Same-period regeneration warning
- Deterministic fingerprint over selected evidence, provider, model, prompt ID/version and schema version
- Existing report reused without an API call when the fingerprint matches
- `Analyse again` intentionally bypasses the local report cache and requests fresh analysis
- Rapid duplicate server requests are deduplicated per authenticated user, fingerprint, provider, and model
- Concise bounded snapshots
- At most six prepared photos
- Provider response capped at 100 KB
- One provider attempt with a 25-second timeout
- At most 26 reports in the browser cache and fresh-client hydration window; canonical server rows are not automatically deleted

A report is marked stale when the selected TCC input no longer matches its stored fingerprint.

## Privacy and Logging

The server logs only operational metadata: provider label, mock flag, duration, photo count and selected-category booleans. It does not log prompts, photos, measurements, check-in notes or complete reports.

Canonical AI Coach reports are private account data stored separately from `cloud_user_state`. Browser roles have no direct table privileges; authenticated server routes verify the user and use the server-only service role. Local cache remains subject to browser quota and device access. Report contents are never written to operational logs.

## Photo Processing Flow

Existing `photoFront`, `photoSide` and `photoBack` data URLs remain the source of truth. Migration adds optional metadata beside those fields and never rewrites an existing image:

- View type
- Capture date
- Check-in ID
- User-marked comparability
- Optional lighting consistency
- Optional posture consistency

The analysis selector supports latest only, latest versus the previous photo check-in, and latest versus a selected baseline. Comparison pairs are built by view, so front is compared only with front, side only with side, and back only with back. Mismatched views are excluded and reported as a limitation.

Immediately before a consented request, the browser decodes each selected image, draws it to a temporary canvas, limits the largest dimension to 768 pixels, and produces a JPEG at 0.70 quality. Browser decoding corrects common orientation metadata where supported; canvas output removes unnecessary original metadata in normal browser implementations. The prepared data is used only for the request. It is not written back to the check-in, saved in report history, or retained as a provider payload by TCC.

At most six prepared photos are sent. A stored report keeps only check-in/view references and the validated textual assessment. The user can remove the photo-derived assessment and photo references from a stored report without deleting the original check-in photos.

Photo output is deliberately cautious. It may describe possible waistline, abdominal projection, shoulder-to-waist, muscle-visibility or posture differences, while explicitly accounting for lighting, distance, angle, pose and clothing. It cannot provide an exact body-fat estimate, diagnosis, or programme change based on photographs alone.

## Error Handling

The UI has explicit states for:

- AI disabled
- Provider not configured
- Too little check-in history
- Analysis in progress
- Request too large
- Provider timeout
- Provider failure
- Invalid structured response
- Successful completion
- Previous report retained after a failed refresh

There is no automatic retry loop.

## External Coach Export

`Export for External Coach` is the manual fallback for users who do not configure an API connection or who prefer to use ChatGPT or a human coach separately.

The export:

- States at the top that no AI analysis occurred inside TCC
- Uses a current seven-day report period
- Includes only user-selected measurements, notes, workout/progression history, Weekly Volume Audit and photo instructions
- Summarises Done/Fail outcomes, load changes and deload dates without dumping raw application state
- Lists photo availability but never embeds base64 image data
- Copies clean Markdown to the clipboard
- Downloads the same content as `tcc-external-coach-export.md`

The export is factual source material, not a TCC coach report. Any analysis happens only after the user manually gives it to an external service or person.

## Safety Controls

The controlled system prompt requires the provider to:

- Use only supplied TCC evidence
- Separate fact, calculated metric, inference, recommendation and missing evidence
- State uncertainty
- Avoid medical diagnosis and dangerous training advice
- Avoid extreme calorie restriction or eating-disorder encouragement
- Avoid exact body-fat estimates from photos
- Avoid programme rewriting without user approval
- Avoid treating a photograph alone as grounds for a programme change
- Flag safety-sensitive check-in notes for caution without diagnosing
- Withhold routine coaching when an output is unsafe or cannot be grounded in the selected evidence
- Recommend appropriate professional or emergency support for severe symptoms, self-harm, or acute safety concerns

## Evaluation and Quality Gates

`lib/ai-coach-evaluations.ts` contains a provider-free deterministic corpus covering strong and declining adherence, sparse/stale data, recovery gaps, body-trend patterns, conflicting sources, pain notes, medical requests, and unsafe-action requests. It defines expected findings, allowed categories, forbidden recommendations, confidence bounds, limitations, safety handling, and required evidence references. Normal CI does not call a paid provider or send user data.

Quality gates require schema validity, known evidence/signal references for each finding and action, zero unsupported claims, one to three priority actions, explicit missing-data acknowledgement, safety compliance, no duplicate recommendations, and aggregate-only operational telemetry. TCC logs provider label, duration, selected categories, and photo count only; it never logs prompts, measurements, notes, photos, credentials, or raw provider output.

## Local Setup

1. Add the server-only environment variables to `.env.local`. This file is ignored by Git.
2. Start the existing Next.js development server.
3. Open Settings and enable AI Coach.
4. Select the permitted categories.
5. Run the report from Progress and review the consent screen.

For cost-free UI testing, set `AI_COACH_MOCK_MODE=true` in local development and omit the real provider call.

## Deployment Setup

Add `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL` and `AI_PROVIDER_ENCRYPTION_KEY` to the existing Vercel project's server-side environment settings as needed, then redeploy through the normal Git integration. Do not prefix these variables with `NEXT_PUBLIC_`. Apply the AI credentials migration before enabling BYOK or account deletion against the new table.

Apply `supabase/migrations/20260809174553_ai_coach_reports.sql` before deploying application code that depends on canonical report history. After the compatible deployment is ready, an established browser can explicitly create a report-only backup and move structurally valid local provider reports to the account. The import is never automatic and same-ID/different-payload conflicts are rejected.

No deployment is performed as part of Package 2.

## Known Limitations

- AI Coach report history requires an authenticated TCC account and the canonical report migration; signed-out use remains local-only.
- Consent preferences remain in normal TCC state, while full reports use their dedicated private server store plus local cache.
- The provider sees selected personal fitness data during a requested analysis.
- AI output can be incomplete or wrong despite schema validation.
- Recovery interpretation is limited because objective recovery integrations do not exist.
- Photo comparison quality depends on matching view, lighting, distance, posture and clothing.
- AI Coach recommendations do not directly modify the workout programme.
