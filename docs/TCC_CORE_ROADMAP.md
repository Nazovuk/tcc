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
- M4A.1 - Header Home Navigation and AI Summary Polish
- M4B - Body Detail Density
- Strength Hover and Tooltip Parity

The technical release is PASS at `702e1ec2a27bae672f92823a67c88870e0e0b272`.
Public release verification remains partially unclaimed and is tracked below;
it is not a V1.2 product defect. The approved privacy contact is
`hello.nazovai@gmail.com`.

## Current Product State

| Area | Status | Current implementation | Release note |
|---|---|---|---|
| Profile | Done | Canonical user profile with responsive Settings editor and avatar support. | Owner production smoke remains part of release closure. |
| Units | Done | Metric canonical storage with effective kg/lb and cm/in display preferences. | No separate unit system is introduced. |
| Initial Assessment / baseline | Done | Canonical `AppState.initialAssessment`, separate from dated body check-ins and used as historical baseline. | Cloud coverage is an independent domain. |
| Equipment environments | Done | Canonical reusable equipment profiles with Settings management and programme/template references. | Manufacturer-specific catalogues are deferred. |
| Programme management | Done | Canonical multi-programme library, setup, exercise/day configuration, stable IDs and review/save flow. | Hard delete and activation history remain deferred. |
| Programme lifecycle | Done | Explicit active programme, switch, archive and restore safeguards; inactive history remains resolvable. | Controlled two-device convergence still requires owner QA. |
| Body and check-ins | Done | Baseline, dated check-ins, measurement history, private progress-photo metadata and Body management flows. | Physical camera/private-photo QA remains a release gate. |
| Analytics | Done | Strength, Body, Volume and Consistency interpretation surfaces use canonical history and programme boundaries. | Standalone Volume surface is deferred. |
| Cloud Sync | Done | Authenticated server-backed state, domain revisions, RPC mutation boundary, queue replay and tombstone protection. | Two-device scenarios need explicit owner verification. |
| Google Health | Done | Web-first OAuth connection, encrypted server-side refresh token, authenticated v4 sync and stored normalized health snapshots. | Device and reconnect QA remains outstanding where not performed. |
| AI Coach | Done | Consent-gated, provider-neutral, grounded V1 reports with private persistence, provenance, stale/current gating and cache behavior. | No background generation; owner should verify the existing production account without Analyse Again. |
| Weekly Coach | Done | Today projection of only the latest valid, current, persisted, provider-origin report. | Stale reports remain history-visible but do not project advice. |
| Cross-device persistence | Done | Cloud state and append-only records preserve domain ownership, stable IDs, history and conflict handling. | Controlled same-account two-device QA remains a closure activity. |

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

## Release Verification - OUTSTANDING

The remaining work is verification rather than new product behavior:

- authenticated owner production smoke across Today, Plan, Progress, Body and Settings;
- real iOS Safari/PWA and Android Chrome QA, including safe areas, camera input and session retention;
- OAuth/session recovery checks without exposing credentials;
- private-photo access/upload checks using disposable QA media;
- bounded same-account two-device Cloud Sync scenarios, including stale-domain and tombstone cases;
- safe backup/restore smoke in a disposable or recoverable environment;
- final security/privacy confirmation for RLS, RPC grants, server-only credentials and private media.

The privacy contact blocker is resolved. Authenticated owner, physical-device,
two-device, session-recovery, private-photo and disposable backup/restore
checks remain partially unclaimed until completed by the owner.

The automated Playwright suite is Chromium-based and cannot substitute for
those physical-device and authenticated-account checks. No V1.2 feature work
should begin as part of this closure activity.
