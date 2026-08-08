# Weekly Volume Audit Method

Date: 2026-07-29

## Purpose

The Weekly Volume Audit estimates whether the currently completed training week supports sustainable recomposition for a 47-year-old male in a fat-loss phase. It does not rewrite the programme automatically.

## Planned versus completed volume

Planned direct sets come from the active workout templates and show programme design intent.

Completed volume comes only from workout history in `AppState.sessions` for the selected local Monday-to-Sunday week. Planned but skipped work is not displayed as completed.

`Done` and `Fail` are different target outcomes, but `Fail` does not mean that no training occurred. A failed exercise may contribute performed work when that information is available. This audit currently reports exercise-level/set-equivalent volume because the session model does not store per-set repetitions or partial-set completion. Failed results therefore use the current documented fallback contribution and must not be described as successful target completion or as the prescribed load being performed.

Warm-up sets are not counted because they are not stored in the programme definition.

## Direct versus indirect sets

Each active exercise is assigned explicit muscle contribution coefficients in `exerciseContributions()`:

- Direct prime mover: `1.0` per completed working set.
- Secondary contribution: exercise-specific fractions based on movement mechanics.
- Uninvolved muscles: `0`.

Examples:

- Bench press: chest `1.0`, triceps `0.35`, shoulders `0.25`.
- Rows: back `1.0`, biceps `0.35`, shoulders/rear delts `0.2`.
- Pulldowns: back `1.0`, biceps `0.35`, shoulders `0.15`.
- Squat and lunge patterns: quads `1.0`, glutes `0.6` or exercise-specific, hamstrings lower fractional support.
- Romanian deadlift: hamstrings `1.0`, glutes `0.7`, core `0.15`.
- Arm superset: biceps `1.0` and triceps `1.0` because both movements are prescribed in the same set line.

## Effective-equivalent calculation

For each muscle:

`effective sets = completed direct sets + completed fractional indirect-equivalent sets`

The UI default shows the effective number. The details expansion shows planned direct sets, completed direct sets, indirect-equivalent sets and contributing exercises.

## Frequency calculation

Weekly frequency means distinct completed training exposures for that muscle during the selected week.

Multiple exercises for the same muscle in one session count as one exposure. Duplicate result rows for the same exercise in the same session are deduplicated before volume is calculated.

## Week and timezone handling

The audit uses local calendar week boundaries, Monday through Sunday. The date keys are built from local `Date` fields, not UTC serialization, so late-night local use does not shift a session into the wrong week.

## Target logic

Targets are configured per muscle rather than using a universal high-volume rule:

- Chest: 10-14 effective sets.
- Back: 12-16 effective sets.
- Shoulders: 8-14 effective sets.
- Biceps: 6-10 effective sets.
- Triceps: 6-10 effective sets.
- Quads: 10-14 effective sets.
- Hamstrings: 8-12 effective sets.
- Glutes: 8-14 effective sets.
- Calves: 8-12 effective sets.
- Core: 4-8 effective sets.

These ranges intentionally suit recomposition, a calorie deficit, existing football/cardio load, current adherence and longevity bias. Lower body and calves receive slightly more room because they are current priorities.

## State definitions

- `Insufficient completed data`: no completed lifting sets are logged in the selected week.
- `Low`: completed effective volume is below the target range.
- `On target`: completed effective volume is inside the target range.
- `High`: completed effective volume is above the range without enough warning evidence to label it excessive.
- `Potentially excessive`: volume is well above range and recent relevant failures are present.

## Recommendations

The app may recommend completing planned sessions before adding volume, avoiding extra work for on-target muscles, or watching recovery when high volume coincides with failures. Recommendations do not change the programme.

## Compatibility

The audit reads existing `tcc-state-v1` sessions, templates and progression state. It does not wipe or migrate workout history, completed sessions, check-ins, photos or backups. Unknown exercise IDs from older programme versions are ignored rather than crashing or inventing volume.

## Limitations

- The app records exercise-level `Done` or `Fail`, not per-set reps, partial-set counts, soreness or pain.
- A failed exercise remains an attempted training result. When per-set performance is unavailable, the audit uses its exercise-level/set-equivalent fallback and does not claim that the prescribed target or load was successfully completed. If actual performed load is recorded, it remains distinguishable in workout history.
- Historical programme changes are handled when the exercise ID still exists in the current programme. Retired unknown IDs are ignored.
- Effective-set fractions are practical estimates, not direct measurements of muscle stimulus.

## Evidence used

- Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. `J Sports Sci`. 2017. https://pubmed.ncbi.nlm.nih.gov/27433992/
- American College of Sports Medicine. Progression models in resistance training for healthy adults. `Med Sci Sports Exerc`. 2009. https://pubmed.ncbi.nlm.nih.gov/19204579/
- Radaelli R, Rech A, Molinari T, et al. Effects of resistance training volume on physical function, lean body mass and lower-body muscle hypertrophy and strength in older adults: systematic review and network meta-analysis. `Sports Med`. 2025. https://pubmed.ncbi.nlm.nih.gov/39405023/
- de Santana DA, Scolfaro PG, Marzetti E, Cavaglieri CR. Lower extremity muscle hypertrophy in response to resistance training in older adults: systematic review, meta-analysis, and meta-regression. `Exp Gerontol`. 2024. https://pubmed.ncbi.nlm.nih.gov/39579806/
