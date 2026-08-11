# TCC Core Roadmap

## 1. User Profile, Equipment Profiles and Initial Assessment
- Status: In Progress
- Scope: Persistent profile, unit preferences, equipment environments, baseline body assessment, and programme-context links.
- Dependencies: Existing `AppState`, `BodyMetric`, local persistence and cloud-state payload compatibility.
- Acceptance criteria: Profile and baseline create canonical persisted data; Home and Gym profiles support user-specific constraints; legacy state remains intact.
- Implemented files: `lib/types.ts`, `lib/state-migration.ts`, `app/page.tsx` (Phase 1A schema and migration).
- Tests: Existing body lifecycle, state migration, progression and Strength selector tests; Phase 1-focused tests pending.
- Known limitations: Phase 1B UI and baseline workflow are not implemented. Existing programme `maximumWeightKg` remains occurrence metadata.
- Next action: Phase 1B Settings profile/equipment editors and idempotent initial BodyMetric assessment.

### Sprint 2 - Profile Editor
- Planning: Complete
- Implementation: Complete
- Validation: Complete
- Release: Complete
- Next sprint: Sprint 3 - Units Editor (Planning)

## Source Of Truth
| Data | Canonical owner |
|---|---|
| User profile | TCC |
| Equipment profiles | TCC |
| Programme | TCC |
| Workout logs | TCC |
| Exercise history | TCC |
| Progression state | TCC |
| Body measurements | TCC |
| Progress photos | TCC |
| Steps | Health Connect in Phase 3 |
| Sleep | Health Connect in Phase 3 |
| Heart rate | Health Connect in Phase 3 |
| Active and total calories | Reconciled health-data layer in Phases 3–4 |

Internal equipment load constraints and profile height use kilograms and centimetres. Future imported records retain source metadata and never silently overwrite manual records.

## 2. Programme Management and Programme Builder
- Status: In Progress
- Scope: Canonical multi-programme creation/editing, exercise occurrences, training-context links and lifecycle integrity.
- Dependencies: Phase 1 equipment profiles and canonical exercise/context model.
- Acceptance criteria: Build, switch, archive, restore and safely assign equipment contexts without rewriting history.
- Implemented files: `lib/types.ts`, `lib/programme.ts`, `lib/history-continuity.ts`, `lib/cloud-sync.ts`, `components/programme-library.tsx`, `components/programme-hub.tsx`, `app/page.tsx`.
- Tests: Programme foundation, library, lifecycle integrity, history continuity, Cloud Sync and Progress experience coverage.
- Known limitations: Hard delete, AI workout provenance and activation-history semantics remain deferred. Historical-only Volume records without canonical muscle/set metadata remain conservatively unresolved rather than inferred.
- Next action: Validate controlled multi-device switch/archive/restore convergence while preserving cross-programme historical analytics.

## 3. Google Health Connect integration and health-data reconciliation
- Status: Not Started
- Scope: Authenticated health ingestion, source precedence and reconciliation.
- Dependencies: Phase 1 user profile, units and consent model.
- Acceptance criteria: Health records reconcile without overwriting canonical training/body history.
- Implemented files: None.
- Tests: None.
- Known limitations: No health data integration is active.
- Next action: Establish data consent and reconciliation contract after Phase 2.

## 4. Today 2.0 with unified real daily activity and training data
- Status: Not Started
- Scope: Daily training, activity and recovery summary.
- Dependencies: Phase 3 reconciliation.
- Acceptance criteria: Today shows real unified data while preserving workout execution.
- Implemented files: None.
- Tests: None.
- Known limitations: Today is workout-led only.
- Next action: Design after Phase 3 data is available.

## 5. AI Coach using training, body, activity and recovery data
- Status: Not Started
- Scope: Contextual coaching insights and safety boundaries.
- Dependencies: Phases 1-4.
- Acceptance criteria: Insights use persisted, consented data with transparent provenance.
- Implemented files: Existing AI Coach foundation only.
- Tests: Existing AI Coach foundation tests only.
- Known limitations: No unified context inputs.
- Next action: Define insight contracts after real data foundations are validated.
