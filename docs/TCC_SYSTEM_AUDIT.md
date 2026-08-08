# TCC System Audit

> Historical audit note: read `docs/TCC_PRODUCT_RULES.md` before interpreting this document. This audit predates the canonical product rules and is retained as historical evidence, not as current product truth.

## Superseded Volume Interpretation

The earlier statement that only `Done` results count as completed volume and that `Fail` contributes zero is superseded. `Fail` represents an attempted workout result and may include real performed work. Current volume reporting must distinguish target success/failure from attempted and performed load; where per-set data is unavailable, set-equivalent estimates must be labelled as such.

Date: 2026-07-29  
Scope: current TCC repository at `/Users/nazov1907/Documents/Gym Trainer` after commit `bee5557c34dc236dd8b2eee7b080ef020bc3af18`.

## Executive summary

TCC is a client-only Next.js app for a fixed weekly recomposition programme. The current implementation is intentionally simple: programme data is seeded in TypeScript, workout results and check-ins are stored in browser `localStorage`, and JSON/CSV export is available from the browser. There is no database, no authentication, no server-side API, no AI model call, no Google Health/Fitbit integration, and no real exercise media system.

Current strengths:

- The programme structure and exercise definitions are explicit in `data/seed.ts`.
- The latest progression revision has moved workout logging to low-interaction `Done` / `Fail`.
- A per-exercise progression map now exists in `AppState.progression`.
- Existing state is migrated through `normalizeState()` without intentionally wiping sessions, metrics, photos, notes, or target weights.
- JSON backup preserves the whole client state object.

Current production risks:

- All user data is browser-local. Refresh survives, but device changes, browser storage clearing, private browsing, and some browser quota policies can lose data unless JSON backup is used.
- Check-in photos are stored as base64 data URLs in `localStorage`; this is quota-heavy, not cross-device, and has no explicit consent workflow for future AI processing.
- Weekly Volume Audit still reports planned template sets, not completed weekly training.
- The coach feature is not AI. It is a deterministic local text generator plus a clipboard export prompt.
- Exercise visuals remain SVG/stylised icons, not real movement demonstrations.
- Google Health and Fitbit data access are absent.
- There are no automated tests in the repository.
- Local shell reads of larger source files and `git status --short` repeatedly hung during this audit, likely due local filesystem/Git metadata state. This did not prevent source inspection of `lib/types.ts` and `lib/training.ts`, but it is an operational risk before large future changes.

## Architecture summary

Evidence:

- `package.json`: Next.js 14 app with React 18, TypeScript, Tailwind, lucide icons. Scripts: `dev`, `dev:phone`, `build`, `start`, `lint`. No test script.
- `app/page.tsx`: single client component (`"use client"`) containing the primary UI, localStorage persistence, backup/restore, workout flow, check-ins, dashboard, settings, and SVG exercise illustrations.
- `lib/types.ts`: shared TypeScript model for workouts, exercises, metrics, sessions, and progression.
- `lib/training.ts`: pure-ish helper logic for date handling, calories, progression, weekly volume, coach review, body-fat estimate, CSV export.
- `data/seed.ts`: static programme templates and default settings/metrics.
- `public/sw.js`: simple service worker caching app shell resources.
- `public/icons/icon.svg`: only static icon asset found.

Storage:

- Main storage key: `tcc-state-v1` in browser `localStorage`.
- Current workout cursor key: `tcc-workout-cursor-v1`.
- No server-side persistence, database, auth, or API route found.

## Current behaviour matrix

| Area | File/function/component | What code does | What UI implies | Status | Risks / correction |
|---|---|---|---|---|---|
| Exercise cards | `app/page.tsx` `ExerciseCard` | Shows exercise name, note, SVG icon, target weight, sets, reps, compact status, `Done`, `Fail`, last performance | A guided workout card | Implemented, minimal | No real media; no explicit Done definition in UI yet. Add accessible explanation. |
| Exercise visuals | `app/page.tsx` `ExerciseIllustration` and inline SVG helpers | Chooses stylised SVG based on exercise name/type | Exercise-specific visual guidance | Placeholder-only | Replace with licensed/original thumbnails and modal demos. |
| Workout completion | `app/page.tsx` `recordResult` | Logs one `ExerciseSessionResult` per exercise; workout complete when logged result count >= exercise count | Workout is complete after all exercise buttons logged | Implemented | Duplicate taps replace the same exercise result but can still advance/alter progression again; needs guard/test. |
| Done / Fail | `app/page.tsx` `recordResult`; `lib/types.ts` `ResultStatus` | New input type is only `"done" | "failed"`; old `tooEasy/tooHard` remain only as legacy history statuses | Done/Fail are the only training actions | Implemented for UI; semantics partial | Done is not independently verified because reps are not recorded. UI should define Done honestly. |
| Target weight | `lib/training.ts` `effectiveTargetWeight`; `AppState.progression` | Current load comes from progression state, falling back to seed target | Target is current working load | Implemented | Migration depends on saved template target weights; backup should be schema-versioned. |
| Progressive overload | `lib/training.ts` `applyProgressionResult` | Counts consecutive Done/Fail; increases after threshold; reduces after failures; deloads after failure patterns | Automatic progression | Implemented, but simple | Current model does not store last confirmed load, previous attempted load, or full outcome history as requested for next design phase. |
| Successful counters | `ExerciseProgressionState.consecutiveDoneCount` | Incremented once per exercise-level Done | Successful sessions | Implemented | Per exercise, not per set. No rep verification. |
| Previous performance | `app/page.tsx` `getLastPerformance` | Finds latest logged result by exercise ID | Shows last target/status/next | Implemented | History uses localStorage only. |
| Undo Last | `app/page.tsx` `undoLastAction` | Restores `previousProgression`, target weight, removes last session result, marks session incomplete | Undo reverses last logged action | Partially implemented | Program-level deload affecting other exercises may not be fully reversed because only the last exercise progression snapshot is stored. Needs tests. |
| Weekly Volume Audit | `lib/training.ts` `weeklySetTotals`, `muscleSetTotals`, `volumeAudit` | Counts planned template sets for non-optional templates only; cardio counts as 1; `superset-arms` credits triceps extra | Green/Good suggests weekly volume is acceptable | Partially implemented/misleading | Does not use completed workouts, failures, week boundaries, partial sessions, or indirect contributions. |
| Coach review | `lib/training.ts` `coachReview`; `app/page.tsx` dashboard/export | Generates deterministic local recommendations; export copies text for external ChatGPT | Coach/AI style advice | Partial; no real AI | Rename/export honestly until server-side AI exists. |
| Coach Export | `app/page.tsx` export prompt builder | Copies programme/check-in/session summary text to clipboard/download | May imply AI analysis | Clipboard/export only | No API call, no response storage, photos only referenced/instructed manually. |
| Check-ins | `app/page.tsx` `MetricsScreen`, `addMetric` | Stores weight, waist, optional body measurements, notes and photos in local state | Body tracking | Implemented locally | No cloud sync; photo storage is quota-heavy. |
| Photos | `BodyMetric.photoFront/photoSide/photoBack`; `resizePhoto` | Compresses images client-side to max side 900px and stores base64 data URLs | Progress photos | Display/storage only | No EXIF audit guarantee; no AI analysis; no explicit deletion/privacy workflow beyond replacing metric fields. |
| Body trends | `lib/training.ts` `navyBodyFatEstimate`, `plateauDetected`, `waistProgress` | Computes simple waist progress, Navy estimate when neck exists, plateau from last 3 waist values plus consistency | Progress analytics | Implemented but basic | Weight averages absent; no trend confidence. |
| AI / LLM | no API route/env/model package found | None | Some copy references ChatGPT/coach | Absent | Add server-only provider abstraction and label fallback export clearly. |
| Google/Fitbit/Health | source search found no integration code | None | Settings copy previously mentioned future integrations | Absent | Build PoC before product integration. |
| Local backup | `exportBackup`, `restoreBackup`, `exportCsv` | JSON exports whole AppState; CSV exports body metrics only | Backup/restore | Implemented | No schema version; no validation; restore can throw if invalid JSON. |
| Auth/server infra | repo files | None | None | Absent | Required before AI/Health server-side flows. |

## A. Status and progressive overload

Code-confirmed from `lib/types.ts` and `lib/training.ts`.

- `Status` currently means a single exercise-level outcome stored as `ExerciseSessionResult.status`.
- New status inputs are only `done` and `failed`.
- Legacy values `tooEasy` and `tooHard` remain in the type model only so existing logs can still display.
- The successful-session counter is `ExerciseProgressionState.consecutiveDoneCount`.
- It increments once per exercise when `recordResult("done")` calls `applyProgressionResult()`.
- Success is counted per exercise session, not per set and not per whole workout.
- `Done` does not require any recorded repetition result.
- The displayed rep range (`Exercise.targetReps`) is text only. It is not parsed by the algorithm.
- Current thresholds:
  - Saturday pump exercises: 4 consecutive Done results.
  - Non-Saturday compound exercises: 3 consecutive Done results.
  - Other eligible isolation/core loaded exercises: 2 consecutive Done results.
- Success must be consecutive at the exercise level because a Fail resets `consecutiveDoneCount` to 0.
- Next load is calculated from `progress.currentTargetWeightKg + exercise.progressionRule.incrementKg`, then capped by `maxAvailableWeight()` for selected Saturday dumbbell pump exercises.
- Increments are exercise-specific because they come from `data/seed.ts` `progressionRule.incrementKg`.
- The increase is not percentage-based except deloads, which use 10%.
- Available load awareness is partial:
  - Saturday Bulgarian Split Squat pump and Dumbbell Romanian Deadlift pump are capped at 20 kg total.
  - Saturday Single-Leg Calf Raise pump is capped at 10 kg.
  - Cable stacks, machine plates, dumbbell pair availability, barbell plate rounding, and minimum loads are not modelled.
- First Fail:
  - `consecutiveFailCount += 1`.
  - `consecutiveDoneCount = 0`.
  - Weight stays the same.
- Second consecutive Fail:
  - Target drops by one configured increment.
  - Done/fail counters reset.
- Third failure event in latest 4 sessions for the exercise:
  - Automatic deload starts for that exercise by reducing current target by 10%, resetting counters, and setting `deloadUntilDate` to 7 calendar days inclusive.
- Program-level deload:
  - `shouldStartProgramDeload()` triggers when 5 Fail results are found within 14 days, or when at least 42 days have passed since latest deload and recent performance is declining.
  - `app/page.tsx` applies this across eligible loaded exercises.
- Fail does not explicitly revert to the last confirmed weight because the current state does not store `lastConfirmedLoad`.
- A single poor session does not reduce load, but two consecutive failures can reduce below a previously validated load because there is no confirmed baseline guard.
- Progression persists after refresh via `localStorage`.
- Progression survives deployment if the browser origin and localStorage remain intact.
- Progression does not survive logout/device change because there is no auth account or remote persistence.
- Progression is included in JSON backup/restore because `exportBackup()` serializes the full state.
- Duplicate taps risk:
  - Existing result for the same exercise is filtered out of the session result list, so history for that date/exercise is replaced.
  - However, tapping `Done` twice can call the progression engine twice unless the UI prevents it. This can corrupt counters/targets. Recommended correction: disable logging buttons for completed exercise until undo, or make recordResult idempotent by restoring prior result's `previousProgression` before recalculating.
- `Undo Last`:
  - Restores the last exercise's previous progression snapshot.
  - Removes the last result and marks workout incomplete.
  - It may not fully reverse a program-level deload that changed multiple exercises, because only one exercise's previous progression is stored in the result.

Recommended correction for Phase 2:

- Add `lastConfirmedLoad`, `previousAttemptedLoad`, `requiredSuccesses`, `loadIncrement`, `progressionMode`, `equipmentType`, `minimumLoad`, `maximumLoad`, `availableLoads`, and per-exercise `outcomeHistory`.
- Make `recordResult` idempotent.
- Store enough undo metadata to reverse global derived changes.
- Add unit tests for every transition.

## B. Weekly Volume Audit

Code-confirmed from `lib/training.ts`:

- `muscleSetTotals(template)` counts planned target sets in a workout template.
- `weeklySetTotals(templates)` filters out `template.optional` and sums planned template totals.
- Saturday is marked optional, so its new lower-body pump sets are excluded from the displayed weekly audit if `optional: true` remains on the template.
- Values are planned sets, not completed sets.
- Incomplete, failed, skipped, and undone exercises still count if they are in a non-optional template.
- Warm-up sets are not modelled and do not count.
- Indirect work is not generally counted.
- Compound secondary muscles receive zero credit except `superset-arms`, which adds triceps sets to a biceps-tagged exercise.
- No fractional secondary set system exists.
- Weekly boundaries and timezone are not handled for volume audit because the audit is programme-template based, not session-history based.
- Frequency is based on distinct planned templates containing a muscle group, not actual completed sessions.
- Target ranges are hard-coded in `weeklyVolumeTargets`.
- Target ranges are not personalised by age, recovery, calorie deficit, adherence, priority muscles, sleep, or body-composition trend.
- A green `Good` state only means planned direct set count falls between the hard-coded min and max. It is not evidence of completed recoverable volume.

Scientific review:

- The current programme philosophy prioritises recomposition, waist reduction, consistency, and joint health for a 47-year-old. It should not blindly chase high-volume bodybuilding targets.
- Evidence supports resistance training during fat loss to preserve lean mass; energy deficits can impair lean-mass gains while strength may be less impaired. Murphy and Koehler's meta-analysis reported lean mass gains were impaired under energy deficit and that an approximately 500 kcal/day deficit prevented lean-mass gains in their regression. Source: https://pubmed.ncbi.nlm.nih.gov/34623696/
- For older adults, recent systematic review evidence suggests lower resistance-training volumes can improve lean mass and hypertrophy, while higher volume may be more relevant for strength outcomes. This supports a recoverability-first audit rather than defaulting all muscles to 16-20 sets. Source: https://pubmed.ncbi.nlm.nih.gov/39405023/
- The weekly audit should be reframed around completed direct sets, indirect-equivalent sets, frequency, adherence, and recovery context.

Recommended correction:

- Create explicit exercise muscle-contribution metadata: primary, secondary, contribution fraction, notes.
- Compute planned and completed volume separately.
- Use completed session history for the primary audit.
- Mark insufficient completed data instead of green when no workouts are logged.
- Add week-boundary handling using local timezone-aware dates.

## C. Coach Export and AI

Current state:

- Coach Export merely creates text from local state and copies/downloads it.
- It does not open ChatGPT or another service.
- It sends no data to an AI model.
- It stores and analyses no AI response.
- It includes metrics and session summaries, not a complete structured data model.
- It does not upload photos. It references photo presence and instructs the user to attach photos manually.
- No server-side endpoint, API key, provider abstraction, or model integration exists.

Misleading UI risk:

- Terms like "coach" and ChatGPT-oriented export can imply AI exists in-app. It does not.

Recommended correction:

- Rename current feature to "Copy data for external coach".
- Add a real server-side AI coach later with explicit consent, environment variables, validation, rate limits, cost controls, and stored weekly analysis.

## D. Check-in photos

Current state:

- Photos are stored in `BodyMetric.photoFront`, `photoSide`, and `photoBack`.
- Photos are resized client-side to max side 900px before storage.
- They are stored as base64 data URLs inside browser `localStorage`.
- They survive refresh in the same browser.
- They do not survive device/browser changes unless JSON backup is exported/restored.
- They are included in JSON backup because the whole state is serialized.
- They are not included in CSV export.
- They are not uploaded anywhere.
- No computer-vision or AI analysis occurs.
- Photos are displayed as stored images.
- No automatic comparison occurs.
- There is no explicit consent for AI processing.
- EXIF removal is likely because the browser canvas/image-resize flow outputs a new image data URL, but this should be tested and documented rather than assumed for privacy compliance.
- Deletion semantics are weak: replacing/removing a metric field removes it from current state, but no separate deletion UI or tombstone/backup deletion flow exists.

Risks:

- `localStorage` has limited quota; base64 photos can exhaust it.
- JSON backup containing photos can be very large and sensitive.
- Future AI photo analysis must not reuse existing photo storage without explicit consent and retention terms.

Recommended correction:

- Add explicit photo deletion controls.
- Add consent and retention states before AI analysis.
- Strip EXIF through a tested image pipeline.
- Consider IndexedDB for local media, plus optional encrypted/server storage only with consent.

## E. Google Health feasibility

Official-source findings as of 2026-07-29:

- Google Health API v4 is now documented as a Google Cloud/OAuth API for health data. Setup requires a Google Cloud project, OAuth client, test users, selected scopes, and refresh-token handling. Source: https://developers.google.com/health/setup
- Newly created OAuth clients are unverified and capped at 100 users; supporting more than 100 users requires a third-party security review. Refresh tokens in Testing mode expire after 7 days; production mode is required for durable refresh tokens. Source: https://developers.google.com/health/setup
- Data point listing endpoint exists at `GET https://health.googleapis.com/v4/{parent=users/*/dataTypes/*}/dataPoints`; examples include `users/me/dataTypes/steps` and `users/me/dataTypes/weight`. Source: https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints/list
- OAuth scopes include activity/fitness, health metrics/measurements, location, nutrition, sleep, IRN, and ECG read-only scopes. Source: https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints/list
- Official data model includes steps, floors, heart rate, sleep, daily resting heart rate, daily HRV, exercise, weight, altitude, distance, body fat, active zone minutes, HRV, daily oxygen saturation, activity level, VO2 max, nutrition, and more. Source: https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints
- Google Health webhooks are supported for many requested data types, including steps, exercise, sleep, weight, heart rate, HRV, oxygen saturation, respiratory rate, distance, active zone minutes, and daily resting heart rate, subject to granted scopes. Source: https://developers.google.com/health/webhooks
- Google Health API rate limits are documented: 86.4M requests/day per project, 120,000/minute per project, 300/minute per user, and unverified apps capped at 250 QPS total and 100 users. Source: https://developers.google.com/health/rate-limits
- Google Fit APIs and Google Fit REST APIs are deprecated in 2026, and new developer signups ended May 1, 2024. Google states there is no alternative to the Fit REST API, and suggests Android Health APIs or Fitbit Web API depending on use case. Source: https://developer.android.com/health-and-fitness/guides/health-connect/migrate/fit-apis-end-of-service
- Health Connect remains Android-native/on-device and uses foreground/background/historical permissions. It is not directly callable by a web-only app without native Android infrastructure. Source: https://developer.android.com/health-and-fitness/health-connect/sync-data
- Fitbit Web API remains a platform-agnostic cloud API with OAuth, activities, body/weight, breathing rate, heart rate, HRV, SpO2, sleep, intraday, and subscriptions endpoints. Source: https://dev.fitbit.com/build/reference/web-api/explore/

Field feasibility matrix:

| Field | Google Health API v4 | Fitbit Web API | Current TCC | Status |
|---|---|---|---|---|
| Steps | Documented (`steps`) | Documented activity/time series/intraday | absent | Confirmed available via API, PoC required |
| Intraday steps | Google data point filters/page data likely support intervals; granularity must be proven | Intraday endpoint documented | absent | Available with restrictions; PoC required |
| Exercise sessions | Documented (`exercise`) | Activity log list documented | absent | Confirmed available via API, matching logic required |
| Exercise type | Google exercise model documented; exact mapping needs PoC | Fitbit activity logs include activity types | absent | Available with restrictions |
| Weight | Documented (`weight`) | Body weight logs documented | manual only | Confirmed available via API |
| Sleep | Documented (`sleep`) | Sleep endpoint documented | absent | Confirmed available via API |
| Heart rate | Documented (`heartRate`) | Heart rate endpoints documented | absent | Confirmed available via API |
| Resting heart rate | Documented (`dailyRestingHeartRate`) | Heart rate summary often includes resting HR; PoC required | absent | Confirmed/available with restrictions |
| HRV | Documented (`dailyHeartRateVariability`, `heartRateVariability`) | HRV endpoints documented | absent | Confirmed available via API |
| SpO2 | Documented (`dailyOxygenSaturation`, `oxygenSaturation`) | SpO2 endpoints documented | absent | Confirmed available via API |
| Breathing rate | Webhook docs mention daily respiratory rate and sleep respiratory summary | Breathing rate endpoints documented | absent | Confirmed available via API |
| Readiness | No official Google Health/Fitbit API evidence found in opened docs | Not confirmed in official Fitbit docs opened | absent | Confirmed unavailable/unverified |
| Active calories | Google data model/webhooks mention calories/AZM; Health Connect has active calories | Fitbit activity summary | estimated only | Available with restrictions |
| Distance | Documented (`distance`) | Activity endpoints documented | absent | Confirmed available via API |
| Heart-rate zones | Google webhooks mention daily/time in zones | Fitbit activity/heart rate zones documented in API explorer | absent | Available with restrictions |
| Vitafit-written weight | Not proven | Not proven | absent | Unverified until PoC |
| Apple Health-sourced data in Google Health | Not proven from docs opened | N/A | absent | Unverified until PoC |
| Duplicate/reconciled sources | Google provides reconcile endpoint and data source metadata; exact behavior needs PoC | Fitbit account-centric | absent | Available with restrictions |

Conclusion:

- A web-only TCC app can potentially integrate with Google Health API v4 through server-side OAuth and HTTPS API calls, but this requires Google Cloud setup, OAuth consent, scopes, privacy/security work, and likely verification before production scale.
- Health Connect direct access requires native Android infrastructure and cannot be completed by the current web-only app alone.
- A contained PoC is mandatory before UI integration.

## Privacy and security findings

- No server secrets exist in the current app.
- All sensitive user data is stored in browser localStorage, including photos.
- No authentication means no account isolation, cloud recovery, or cross-device sync.
- JSON backup may contain photos and all check-in/workout history; it should be treated as sensitive health/fitness data.
- No privacy policy, data deletion policy, AI consent record, OAuth redirect handling, token storage, or encrypted storage exists.
- Service worker caches only app shell files; it does not cache health/photo data directly.

## Recommended migrations

1. Add a versioned export schema such as `schemaVersion`.
2. Add explicit migration functions for `tcc-state-v1`.
3. Move photo blobs out of localStorage into IndexedDB or explicit user-controlled storage.
4. Add progression history with enough information to undo all derived changes.
5. Add provider-neutral health records only after PoC success.
6. Add clear import validation and error handling.

## Prioritised implementation plan

1. Audit documentation commit.
2. Progression engine hardening and unit tests.
3. UI explanation for Done/Fail semantics and idempotent logging.
4. Exercise media schema and asset pipeline documentation.
5. Initial real media asset set and mobile demo modal.
6. Weekly volume audit redesign using completed history and contribution metadata.
7. Server-side AI coach architecture with mocked tests.
8. Photo consent and optional analysis workflow.
9. Google Health PoC and documentation.
10. Provider-neutral health data layer.
11. Google Health/Fitbit integration if PoC succeeds.

## Files expected to change

- `docs/TCC_SYSTEM_AUDIT.md`
- `docs/PROGRESSION_ENGINE.md`
- `docs/VOLUME_AUDIT_METHOD.md`
- `docs/AI_COACH_ARCHITECTURE.md`
- `docs/PHOTO_ANALYSIS_PRIVACY.md`
- `docs/GOOGLE_HEALTH_POC.md`
- `docs/GOOGLE_HEALTH_INTEGRATION.md`
- `lib/types.ts`
- `lib/training.ts`
- `data/seed.ts`
- `app/page.tsx`
- test files to be introduced
- possible server/API route files for AI/Health phases
- `.env.example`

## Risks and rollback strategy

- Risk: localStorage migration bug could hide or overwrite training history. Rollback: keep old state shape readable and provide JSON backup before schema changes.
- Risk: photo storage changes can lose media. Rollback: retain import support for old base64 photo fields.
- Risk: automatic progression bugs can corrupt target weights. Rollback: store full outcome history and previous progression snapshot per log.
- Risk: Google OAuth scopes and verification block production. Rollback: leave core TCC fully functional without health integration.
- Risk: AI costs or failures degrade app. Rollback: keep coach export/manual fallback.

## Verification performed for this audit

Commands attempted or run:

- `rg --files`: completed, confirmed small repo file set.
- `find . -maxdepth 3 -type f ...`: completed, found no project tests; matches in `node_modules` only.
- `cat package.json`: completed; no test script found.
- `sed -n '1,220p' lib/types.ts`: completed.
- `sed -n '1,360p' lib/training.ts`: completed.
- Several large reads/searches of `app/page.tsx`, `data/seed.ts`, and `git status --short` hung and were stopped. This is recorded as an operational issue.

Checks still required after the audit document is written:

- `npx tsc --noEmit --pretty false`: attempted 2026-07-29. It produced no output after >35 seconds. Process inspection showed `npm exec tsc --noEmit --pretty false` and `node .../node_modules/.bin/tsc --noEmit --pretty false` alive but silent. Stopped to avoid a hanging process.
- `git diff --check`: attempted 2026-07-29. It produced no output after >35 seconds. Process inspection showed `/Applications/Xcode.app/.../git diff --check` alive but silent. Stopped to avoid a hanging process.
- `npm run lint`: not run after local file-read/git operations repeatedly hung. This should be retried after resolving the local filesystem/Git metadata issue.
- `npm run build`: not run in this audit step because TypeScript/diff checks already demonstrated a local command hang. Previous deployment build for commit `bee5557c34dc236dd8b2eee7b080ef020bc3af18` succeeded on Vercel, but that is not a substitute for this audit run.

No automated unit/integration tests currently exist in the project.

## Clear distinction: evidence, assumptions, unknowns

Evidence:

- Current type/progression/volume behavior was traced from `lib/types.ts` and `lib/training.ts`.
- App architecture and package scripts were confirmed from repository files.
- Google/Fitbit feasibility was checked against official documentation links above.

Assumptions:

- UI behavior described from `app/page.tsx` is based on prior direct inspection in this repository plus symbol-level command evidence. During this audit turn, direct reads of the large TSX file hung.
- Canvas-based image resizing likely strips EXIF, but this has not been proven with a fixture.

Unknowns requiring PoC:

- Exact Google Health API response fields for this user's account/device.
- Whether Fitbit Charge 6 data appears through Google Health API for all desired fields.
- Whether Vitafit-written weight appears in Google Health API.
- Whether Apple Health-sourced data appears through Google Health API.
- Exact production verification burden for the final requested scope set.
