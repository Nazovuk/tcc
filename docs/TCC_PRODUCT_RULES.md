# TCC Product Rules

This document is the canonical source of truth for stable TCC product semantics. Read it before changing or auditing product behaviour. If implementation, tests or older documentation disagree with these rules, report the conflict rather than silently redefining the product.

## Workout Results

- `Done` means the prescribed target was successfully completed.
- `Fail` means the prescribed target was not successfully completed. It does not mean the exercise was skipped, that no work was performed, or that volume is zero.
- A failed target may still have a lower reachable attempted load and a recorded performed/completed load.
- TCC distinguishes target outcome, attempted load, performed load where known, training volume and progression history.
- Failure history remains meaningful to progression. Repeated failures may reduce the next target where the current progression rules apply.

## Volume

- Volume represents actual performed work where that information exists.
- A failed target may contribute real training volume.
- Prescribed target load must not be silently presented as performed load.
- Where per-set performance is unavailable, the UI must describe the result as an exercise-level or set-equivalent estimate rather than a precise load-volume measurement.

## Progressive and Manual Modes

- Progressive mode lets TCC determine increase, hold, decrease and deload decisions; equipment intelligence resolves the physically reachable resulting load.
- Manual mode lets the user control target load. Automatic progression, regression and deload decisions are disabled.
- Manual workout history still records actual performance. Manual target changes must not create fake workout or progression history.

## Programme Lifecycle Integrity

- `AppState.programmes[]` owns authored programme, workout-template and exercise configuration. Runtime progression belongs only to `AppState.progression` and must not rewrite authored target loads.
- The active programme is selected explicitly by `activeProgrammeId` and must exist without being archived. Missing, unresolved or archived IDs do not silently activate another programme.
- Programme, workout-template and exercise IDs are stable and globally unique within their respective identity classes. Existing IDs are never regenerated to resolve a collision.
- Progression remains keyed by globally unique exercise ID and is preserved for every canonical programme, including inactive and archived programmes.
- Archived programmes remain canonical for future restore and historical resolution, but cannot drive Today or Plan.
- Switching programmes changes only the explicit active programme reference. It does not mutate authored programmes, progression, workout history or other canonical domains.
- Programme lifecycle state is derived only as Active, Available or Archived. There is no separately persisted inactive state.
- Switching to an available programme is explicit and is blocked while today's active-programme workout has recorded results but remains incomplete. The switch may recalculate current-week consistency, but it never rewrites completed sessions.
- Only non-active programmes may be archived. Restore returns an archived programme to Available and never activates it automatically.
- A first programme becomes active when created. Additional programmes remain Available until the user explicitly chooses to use one.
- Plan and Consistency use the active programme's date-only `startDate` as their temporal boundary. Dates before that boundary never count as programme weeks, required-workout misses or adherence denominator. Legacy programmes without a start date retain the fixed legacy compatibility boundary without mutating canonical programme data.
- Optional workouts are retained as history but excluded from required Plan completion and Consistency adherence.
- One-day reschedules are runtime overrides in `AppState.workoutReschedules[]`; they move one occurrence without changing the authored programme schedule.
- Occupied target dates are blocked. Forward cross-week moves are allowed when both dates remain inside the programme period.
- The target physical week owns a moved required occurrence for Consistency. Optional occurrences remain optional after a move.
- Cancelling an unstarted move restores the authored source date and target state without creating history or progression changes.
- Today’s seven-day week strip is the primary date navigator. Selecting a day changes only the canonical viewed date; it never reschedules, starts or records a workout.
- The actual current day and selected viewed date are distinct: the selected day is primary, while the actual current day remains secondarily identifiable.
- The permanent standalone header date picker is removed. Arbitrary-date selection remains available through the compact week navigator action, and `Move workout` remains the only rescheduling interaction.
- The TCC header identity universally returns to Today through read-only client navigation; it does not reset or mutate canonical product state.

## Programme Creation

- Programme creation selects existing built-in exercises from a visual, searchable library with muscle and equipment filters. Several exercises can be added to a workout day together; custom exercises remain optional.
- Selecting a built-in exercise links its media, movement type, equipment intelligence and prescription defaults. Sets, reps, rest and target load remain editable.
- Exercise illustrations must match the actual movement and equipment variant. Reuse matching existing media before creating another illustration. Repairing a media link must not change authored exercise identity, prescriptions, progression or recorded results.
- A catalogue reference identifies the built-in movement separately from the globally unique authored exercise ID. Selecting a movement for another programme never transfers or merges runtime progression or history.
- New programmes have their own explicit start date and positive duration in weeks or an explicit inclusive end date. An explicit end date takes precedence and can end in a partial week. Their authored period is independent of an earlier programme's goal countdown. Legacy programmes retain their existing earlier-of-duration-and-goal compatibility boundary; they are never silently opted into the new period policy.
- Programme-only import is additive, requires a current backup before confirmation, rejects ID collisions, reuses equipment profiles without replacing stored configuration, and preserves the active programme unless creating the first programme. It never imports runtime/history domains.
- A completed countdown reaching zero is expected. It does not delete, archive or deactivate the programme or its history.

## Timed Cardio and Dated Exercise Changes

- Explicit timed cardio uses a positive minute target, displayed as Duration rather than repetitions, sets or external weight. Existing legacy prescriptions retain their established interpretation.
- Timed Done means the prescribed duration was completed; Fail means it was not. New results retain the prescribed minute target without inventing performed minutes or measured kilograms. Timed outcomes do not drive strength load progression or automatic strength deload decisions.
- An exercise addition may have a date-only first workout boundary. Workout rendering, completion and integrity use the exercise set applicable on the session's physical date, including rescheduled occurrences. Undated existing exercises remain unchanged.
- A new addition to a template with recorded sessions must start after those recorded sessions. Existing recorded exercise boundaries cannot be changed. No restoration fabricates past results, reclassifies completed sessions or changes historical Consistency denominators.
- A last workout date is inclusive. Use it to end an exercise for future workouts while retaining its prescription, progression and results for history. The editor rejects a boundary change that would alter a recorded session’s expected exercises. A replacement is a separate exercise with its own identity and first workout date.
- A treadmill-finisher amendment appends its explicitly confirmed duration to selected Gym templates without changing their existing exercises or adding mandatory cardio to Home. It is an explicit programme amendment, never a seed overwrite.

## Equipment and Load Display

- Barbell: displayed load is total loaded barbell weight.
- Smith machine: displayed load is total displayed load.
- Dumbbell: displayed load is kilograms per dumbbell.
- Selectorised machine and cable: displayed load is the selected stack value.
- Plate-loaded machine: existing records display total external plate load. An explicitly authored `including-sled` basis displays the reported total including the sled; it is never converted without known sled mass. Unknown equipment steps pause automatic load changes and never imply a measured increment.
- Exact reachable-load lists outrank generic increments.
- Physical equipment mechanics determine reachable increases and decreases.
- Explicit bodyweight, mobility and unquantified band prescriptions are distinct. Their legacy numeric compatibility sentinel is not a measured zero-kilogram load; new results omit attempted/performed kilogram measurements. Weight progression is disabled for these prescriptions. A target awaiting calibration cannot record Done/Fail until calibrated; an optional reported reference is distinct from its target.
- A new instance's failed target does not establish a measured performed load; unknown performed load remains explicitly unknown while the attempt and Fail are retained. Legacy fallback records keep their existing interpretation.
- New authored exercise instances do not adopt orphan history through name matching. Legacy compatibility remains unchanged.
- Historical loads are never rewritten because equipment intelligence improves.

## Equipment Configuration

- The effective workout-day environment is its explicit override, falling back to the programme default. Built-in library selection and final validation respect every required equipment item; the optional equipment search filter only narrows those compatible results.
- Missing environments are disclosed. Unset environments are explicitly unrestricted. Existing incompatible exercises and history are preserved with warnings; newly added built-in exercises must be compatible.
- Quick Home/Gym setup is explicit and saved in the canonical equipment-profile domain with programme confirmation. It never silently replaces an existing profile. Home's offered setup is a pull-up bar, two fixed 10 kg dumbbells and resistance bands; Gym's offered setup is full equipment. Both remain editable in Settings.

Normal use must remain low-friction. Users must not be required to complete a complex equipment questionnaire. TCC owns built-in equipment and exercise intelligence; future user-specific differences may use simple overrides.

## Body and Progress

- `Body` is management and input. It owns baseline, targets, check-ins, measurement entry, edit/delete and progress-photo management.
- `Progress -> Body` is analytics and interpretation. It owns trends, comparisons, recent check-in interpretation and Visual Progress comparison.
- Progress must not duplicate Body management architecture.
- Progress -> Body keeps its summary signals, metric/range controls, chart and deterministic interpretation visible by default; measurement provenance and recent check-ins are secondary context.
- Visual Progress is secondary on Progress -> Body and is collapsed by default. Its collapsed summary contains only factual photo/comparison readiness and never private photo content.
- M4B changes only presentation hierarchy; Body analytics calculations, source semantics, ranges, targets and photo privacy remain unchanged.
- Body Analytics chart points and rate-of-change metrics use the same selected inclusive calendar range. `Average weekly change` is the first-to-last valid observation change in that selected range divided by elapsed calendar weeks; one-point and same-day ranges show no rate.
- Google Health weight coverage is fetched through authenticated server routes only. Wider Body ranges may import up to one year of provider history; `All` retains all already-stored observations and must not trigger an unbounded provider query.
- Weight targets use neutral, unit-aware distance wording: `above target`, `below target`, or `At target`.
- Historical Strength and completed Volume analytics resolve across every canonical programme, including inactive and archived programmes. Switching, archiving or restoring a programme does not hide or rewrite completed workout meaning.
- Strength history uses stable exercise IDs and may retain a result-backed historical-only exercise when its stored ID, name and load data are sufficient. Distinct IDs are never merged because their display names match.
- Strength chart inspection supports equivalent pointer, touch and keyboard access; its point delta compares consecutive successful completed loads for the same stable exercise identity.
- Consistency remains a current-schedule metric scoped only to the explicitly active programme; it is not an all-programme historical aggregate. It uses effective M2 occurrences, so moved-away required sources do not count, moved-in required targets count once in their physical target week, and optional occurrences remain outside the required denominator.
- Historical Consistency labels the fraction of required occurrences completed: complete weeks are `Complete`, non-zero incomplete weeks are `Partial`, and weeks with zero completed required occurrences are `Missed`. A result-bearing session with `completed: false` remains training activity and does not become a completed Consistency occurrence.
- An active automatic deload is intentional planned load management. Strength may surface it as planned context, but must not classify the deload itself as adverse `Needs attention` evidence.
- Training activity is a separate compact all-history view derived only from `AppState.sessions` and session dates. A day is active when at least one session is completed or has recorded results; unfinished empty sessions remain neutral, and future cells remain neutral.
- Training activity is binary activity evidence, not a streak, volume, calorie, intensity, recovery or adherence score. It resolves titles by stable template ID across canonical programmes and uses `Recorded workout` when the template cannot be resolved.

## Visual Progress

- Front compares only with Front, Side with Side, and Back with Back.
- Photos remain private.
- Comparison state is derived from canonical check-ins and is not independently persisted.
- Body manages photos; Progress interprets them.

## Google Health

- Google Health is optional.
- `Last synced` means the last successful provider-backed persisted sync.
- Render, local hydration, Cloud Sync or a failed provider request must not advance that timestamp.
- Google Health data does not automatically imply recovery or readiness conclusions.

## Recovery and Readiness

TCC does not currently provide a deterministic recovery/readiness score. Sleep and resting-HR data must not be represented as a recovery model unless one is explicitly implemented. Training volume and failures may support cautious fatigue-risk language, not claims of measured recovery state.

## AI and Weekly Coach

- AI is optional; TCC CORE remains useful without an AI provider.
- AI uses consented canonical evidence, remains grounded, does not invent dates, recovery status or health claims, and never silently modifies programmes.
- Fallback, rejected or failed AI output must not become valid report history.
- Weekly Coach is a compact projection of the latest valid, current, persisted, provider-origin AI Coach report. It must not use fallback output, failed regeneration, rejected responses or stale evidence.
- Progress Overview presents Strength, Body and Consistency as equal-priority CORE entry points. The cards are compact semantic controls and link to the existing detail tabs without duplicating calculations.
- Progress Overview AI Coach is a compact projection only: a current canonical report may show its status, date and one sentence taken from its existing executive summary; a stale canonical report may show only a refresh prompt and never stale advice; local-only, mock, fallback and rejected output must not appear as current overview advice.
- Full AI Coach detail remains available from the compact overview action. Findings, actions, report history, Data coverage and Limitations remain in that detail surface, with secondary disclosures closed by default. Overview must not expose provider model or configuration details.
- Existing report inspection is labelled `Review analysis`, first generation is `Run analysis`, and explicit regeneration is `Analyse again`.
- External Coach Export is a user-selected factual summary only. Stable template and exercise IDs resolve to canonical human-readable labels across active, inactive and archived programmes; a human-readable fallback is used only when no label provenance exists. Progression Done/Fail values in the export are current consecutive streaks, not lifetime outcome totals.

## Cloud and Product Philosophy

- TCC is a private single-owner application. Supabase authentication establishes identity, while a server-only immutable owner UUID authorizes application and private server access.
- Missing or malformed owner configuration fails closed. Email, display name, browser state and client storage are never authorization authority.
- An authenticated non-owner must not mount the canonical application or access Health, AI, private-photo, account or other private server operations. Existing unauthenticated local-first behavior remains available.
- The normal user experience should not require users to understand sync queues, databases or storage providers.
- Initial Assessment and Equipment Profiles are independent canonical Cloud Sync domains. Neither may be hidden inside profile, programme, Body check-in or generic settings ownership.
- AI remains BYOK where configured.
- Prefer smart defaults, deterministic CORE algorithms, low configuration burden, data integrity, progressive disclosure, optional AI and minimum operating cost.

## Guided Rest Timer

- The V1.3A rest timer uses only the authored positive `Exercise.restSeconds` value.
- It is started manually by the user after a set; Done and Fail remain exercise-level results and never start the timer automatically.
- Exactly one timer may run in the Today workout experience. It is ephemeral React presentation state, is derived from a start timestamp, and is not set logging, workout data, progression input, AI evidence, Health evidence or Cloud Sync state.
- The timer is not persisted and clears when the exercise, viewed date, workout, or top-level surface changes, when Done or Fail is recorded, or when the workout completes.

## Truthful Workout Completion Recap

- The completion recap distinguishes Done from Fail and never describes a failed target as successfully completed.
- Selected kg/lb preferences apply to recap load and volume presentation; stored canonical loads remain kilograms.
- Failed attempted and performed loads remain distinct where both are recorded. A failed result is not treated as zero work.
- Non-load exercises show recorded status without fabricated weight values.
- A displayed next target comes only from the result's existing canonical next-target/progression evidence; the recap never reruns progression.
- The recap is read-only derived presentation. Manual mode must never be described as automatic progression.

## Post-P0 Workout Integrity

- Workout integrity monitoring is read-only derived state. It never completes, repairs or rewrites a workout, result, progression record or Consistency value.
- The monitor applies only to workout dates from 13 September 2026, the first full local date after the Done/Fail durability release. Earlier incomplete sessions remain unchanged historical evidence and are not reclassified.
- Completed sessions with missing, duplicate, unknown, wrong-template or wrong-date results are contradictory records. A progression outcome for an exercise result absent from the same dated session is also contradictory.
- A past post-release session with at least 80% of a multi-exercise workout recorded but still incomplete may require review; this is not proof that data was lost. Lower-coverage abandoned sessions and skipped workouts do not create warnings.
- Done and Fail are both valid recorded results. A pending local or Cloud workout mutation suppresses integrity warnings until durability reconciliation finishes.
- Healthy state remains silent. Integrity warnings expose only workout date/title, expected and recorded result counts, and a factual reason; no private notes, Health data, AI data or raw identifiers are logged or displayed.
