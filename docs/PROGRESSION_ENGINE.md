# Progression Engine

Before changing or auditing progression behaviour, read `docs/TCC_PRODUCT_RULES.md`.

Date: 2026-07-29

## User interaction

The workout card only asks for one result per exercise:

- `Done`
- `Fail`

`Done` means the user completed every prescribed working set at or above the lower end of the listed repetition range with acceptable form. TCC does not currently record per-set repetitions, so this is a trusted user confirmation rather than an independently verified result.

## Stored state

Each exercise stores progression state in `AppState.progression[exercise.id]`:

- `currentTargetWeightKg`
- `lastConfirmedLoadKg`
- `previousAttemptedLoadKg`
- `consecutiveDoneCount`
- `consecutiveFailCount`
- `requiredSuccesses`
- `loadIncrementKg`
- `progressionMode`
- `equipmentType`
- `minimumLoadKg`
- `maximumLoadKg`
- `availableLoadsKg`
- `lastAttemptDate`
- `lastProgressionDate`
- `lastDeloadDate`
- `deloadUntilDate`
- `outcomeHistory`
- `newlyIncreased`
- `nextSessionPlan`
- `tempoProgressionCount`
- `progressionReason` is stored with each recorded result so target changes remain auditable.

Existing `tcc-state-v1` localStorage data is migrated by filling missing fields with safe defaults while preserving target weights, sessions, check-ins, photos, notes and previous deload dates.

## State transitions

For eligible loaded exercises:

- First `Done` at a load keeps the same target and shows `Confirmed 1/2`.
- Second consecutive `Done` schedules the next configured load for the next occurrence of that exercise.
- The completed session keeps its attempted load in history; only the next target changes.
- Saturday low-fatigue pump exercises require 4 consecutive `Done` results.
- Increases use the exercise's configured `progressionRule.incrementKg`.
- Load is capped only where that exercise has an authored `maximumWeightKg`, such as Saturday dumbbells. Machines without an authored maximum are not given an inferred ceiling.
- When load cannot increase because of a cap, TCC records an internal quality/tempo progression without requiring extra user input.

## Equipment-specific progression

Progression is configured from each active exercise, not one global increment:

- Barbell upper body: small fixed jumps from the exercise rule, usually 2.5 kg.
- Barbell lower body: lower-body barbell jumps from the exercise rule, usually 2.5 kg.
- Dumbbell pairs: dumbbell-pair loading with small jumps and known Saturday caps where relevant.
- Cable stack: cable-stack loading using the exercise's cable increment.
- Plate-loaded machine: larger machine-compatible jumps, such as leg press.
- Selectorised machine: selector-stack compatible jumps for stable machine work.
- Bodyweight, assisted bodyweight, mobility, rehabilitation and cardio: no automatic load increase.
- Saturday capped dumbbell work: no increase beyond two 10 kg dumbbells; once capped, progression is tracked internally as quality/tempo progress.

An authored maximum below an already confirmed working load is treated as invalid configuration. TCC retains normal progression and records an `invalid_explicit_maximum` decision reason rather than silently reducing the target.

## Failures

If the first attempt at a newly increased load is marked `Fail`:

- The next target returns to the last confirmed load.
- The failed attempt remains in history.
- The previously confirmed progression is preserved.

If a confirmed load fails:

- First isolated `Fail`: retry the same load.
- Second consecutive `Fail`: reduce by one valid configured increment, or roughly 5% when no fixed increment exists.
- The last known successful baseline is preserved even when the next target is reduced.
- Three failures in the latest four exercise attempts: start an automatic exercise deload.

## Automatic deload

Automatic deload begins when:

- An exercise records 3 failure events in its latest 4 attempts.
- The programme records 5 Fail results within 14 days.
- At least 6 weeks have passed since the latest deload and recent performance is declining.

There is no calendar-week deload trigger: `isDeloadWeek` is a display-era helper and is not part of the active decision flow. Body-measurement plateau detection is also a dashboard signal, not a load-reset rule.

Deload behavior:

- The requested load reduction is 10%, resolved to the closest lower physically reachable equipment load (respecting exact load lists and minimum load). If no lower reachable load exists, the current load is retained. Existing historical loads are never rewritten.
- Displayed sets are reduced by 40%.
- Deload lasts 7 calendar days inclusive.
- Counters reset.
- No progression occurs during the deload.
- After the deload, the reduced target remains the working target.

## Undo

Each result stores the previous exercise progression and a full previous progression snapshot. `Undo Last` restores:

- Exercise history for the undone result.
- Workout completion state.
- Exercise target load.
- Counters.
- Program-level progression changes, including program deload effects.

## Known limitations

- TCC still does not record per-set reps, pain, or actual set quality.
- Exercise equipment metadata is inferred from current exercises rather than fully authored per exercise.
- Available load ladders are not yet modelled for every machine/cable/dumbbell.
- TCC remains local-first, with localStorage as the offline application cache and optional authenticated Cloud Sync for durable user-owned records. The product rules above remain authoritative for workout and progression semantics.
