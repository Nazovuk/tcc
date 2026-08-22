# TCC Core Roadmap

This document describes the current TCC product foundation and the remaining
deliberate follow-up work. Product semantics are defined by
`docs/TCC_PRODUCT_RULES.md`; the historical system review remains in
`docs/TCC_SYSTEM_AUDIT.md` and is not current product truth.

## V1.2 Product Scope - COMPLETE

The bounded V1.2 product scope is complete:

- M1 - Compact Workout Experience
- M2 - One-Day Workout Reschedule
- M2.1 - Interactive Week Navigator
- M3 - Training Activity
- M4A - Progress Overview and AI Hierarchy
- M4A.1 - Header Home Navigation and AI Review Polish
- M4B - Body Detail Density
- Strength Hover and Tooltip Parity
- Privacy contact closure
- Account avatar hardening and fallback
- Backup filename polish

The technical release is PASS at `06186087fd34bf92e8b6987a2a5088a97f3ee2f6`.
The approved privacy contact is `hello.nazovai@gmail.com`.

## V1.2 Release Closure - PASS WITH ACCEPTED UNCLAIMED QA

`TCC V1.2 PRODUCT SCOPE: CLOSED`

`TCC V1.2 TECHNICAL RELEASE: PASS`

`TCC V1.2 RELEASE CLOSURE: PASS WITH ACCEPTED UNCLAIMED QA`

### Verified PASS gates

- Product scope and technical release.
- Owner authenticated production smoke.
- Physical iOS Safari/PWA and Chrome desktop QA.
- Same-account two-device Cloud Sync convergence.
- OAuth/session recovery.
- Account avatar fallback.
- Private-photo lifecycle.
- Backup export integrity and date-stamped filename UX.
- Automated backup/restore compatibility.
- CI Quality and Browser (`48/48`).
- Dependency audit (`0 vulnerabilities`).
- Vercel production deployment READY with HTTP 200.
- Privacy contact resolution.

### Accepted UNCLAIMED QA

- Physical Android Chrome.
- Production owner backup save-dialog verification for the filename.
- Actual disposable restore execution.

Automated restore compatibility is PASS. Real disposable restore execution was
not performed. No known data-integrity defect exists, and no feature work
remains in V1.2.

## Current Product State

| Area | Status | Current implementation | Release note |
|---|---|---|---|
| Profile | Done | Canonical user profile with responsive Settings editor and avatar support. | Owner production smoke PASS; Android Chrome remains unclaimed. |
| Units | Done | Metric canonical storage with effective kg/lb and cm/in display preferences. | No separate unit system is introduced. |
| Initial Assessment / baseline | Done | Canonical `AppState.initialAssessment`, separate from dated body check-ins and used as historical baseline. | Cloud coverage is an independent domain. |
| Equipment environments | Done | Canonical reusable equipment profiles with Settings management and programme/template references. | Manufacturer-specific catalogues are deferred. |
| Programme management | Done | Canonical multi-programme library, setup, exercise/day configuration, stable IDs and review/save flow. | Hard delete and activation history remain deferred. |
| Programme lifecycle | Done | Explicit active programme, switch, archive and restore safeguards; inactive history remains resolvable. | Controlled two-device convergence PASS. |
| Body and check-ins | Done | Baseline, dated check-ins, measurement history, private progress-photo metadata and Body management flows. | iOS/PWA, private-photo and desktop closure QA PASS; Android Chrome remains unclaimed. |
| Analytics | Done | Strength, Body, Volume and Consistency interpretation surfaces use canonical history and programme boundaries. | Standalone Volume surface is deferred. |
| Cloud Sync | Done | Authenticated server-backed state, domain revisions, RPC mutation boundary, queue replay and tombstone protection. | Same-account two-device convergence PASS. |
| Google Health | Done | Web-first OAuth connection, encrypted server-side refresh token, authenticated v4 sync and stored normalized health snapshots. | OAuth/session recovery and owner closure smoke PASS. |
| AI Coach | Done | Consent-gated, provider-neutral, grounded V1 reports with private persistence, provenance, stale/current gating and cache behavior. | Owner authenticated production smoke PASS; no background generation. |
| Weekly Coach | Done | Today projection of only the latest valid, current, persisted, provider-origin report. | Stale reports remain history-visible but do not project advice. |
| Cross-device persistence | Done | Cloud state and append-only records preserve domain ownership, stable IDs, history and conflict handling. | Same-account two-device convergence PASS. |

## Canonical Ownership

| Data | Canonical owner |
|---|---|
| User profile and units | TCC `AppState` / profile domain |
| Equipment profiles | TCC `AppState.equipmentProfiles` / equipment domain |
| Programmes and templates | TCC `AppState.programmes[]` and `activeProgrammeId` |
| Workout logs and exercise results | Canonical sessions/results with stable client identities |
| Progression | TCC `AppState.progression`, reconciled from completed history |
| Initial Assessment | TCC `AppState.initialAssessment` |
| Ongoing body check-ins | TCC `AppState.bodyMeasurements` and canonical body rows |
| Progress photos | Body check-in photo metadata; private photo access is server-controlled where enabled |
| Google Health observations | Server-managed Google Health tables; never silently overwrite TCC-owned measurements |
| AI Coach reports | Private `public.ai_coach_reports` rows plus bounded browser cache |

## Deferred / Future

These are intentional future follow-ups, not missing foundations for the
completed V1.2 scope:

- hard delete for programmes and other retained historical domains;
- activation-history semantics and richer lifecycle history;
- a standalone Volume analytics surface;
- manufacturer-specific equipment libraries and exact catalogue metadata;
- a deterministic recovery/readiness model and additional health interpretation;
- broader AI Coach, Visual Progress and adaptive-programming expansion;
- e1RM, muscle-map, RIR/RPE, superset and timed-exercise expansion;
- legacy dialog modernization;
- background health/AI generation and autonomous programme changes.

## Release Verification - ACCEPTED UNCLAIMED ONLY

The only accepted unclaimed closure checks are:

- Physical Android Chrome.
- Production owner backup save-dialog verification for the filename.
- Actual disposable restore execution.

These are not known product defects. The privacy contact blocker is resolved,
automated restore compatibility is PASS, and no V1.2 feature work remains.

The automated Playwright suite is Chromium-based and cannot substitute for
physical Android QA, the production owner save-dialog check or actual
disposable restore execution. Do not create V1.3 scope as part of this
closure activity.
