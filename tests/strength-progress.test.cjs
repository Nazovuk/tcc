require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { workoutTemplates } = require("../data/seed.ts");
const { activeProgrammeExercises, buildStrengthDashboardData, strengthActionabilityForExercise, strengthAnalyticsExercises, strengthAnalyticsSelectorExercises, strengthHistoryForExercise, strengthStatusForExercise } = require("../lib/strength-progress.ts");
const { initialProgressionState } = require("../lib/training.ts");
const { displayWeight, formatChartWeight, strengthChartDateLabelIndexes, strengthChartPlot, strengthChartScale, strengthPointDeltaLabel, strengthTooltipPlacement } = require("../lib/strength-chart.ts");

const bench = workoutTemplates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "bench-press");

function result({ date, status, attempted, completed, next }) {
  return {
    exerciseId: "bench-press",
    exerciseName: "Bench Press",
    status,
    completedAt: `${date}T12:00:00.000Z`,
    targetWeightKg: attempted,
    attemptedWeightKg: attempted,
    completedWeightKg: completed,
    nextWeightKg: next,
    calories: 1
  };
}

const sessions = [
  { id: "one", templateId: "upper-strength", date: "2026-06-01", readiness: {}, completed: true, results: [result({ date: "2026-06-01", status: "done", attempted: 70, completed: 70, next: 70 })] },
  { id: "two", templateId: "upper-strength", date: "2026-06-08", readiness: {}, completed: true, results: [result({ date: "2026-06-08", status: "failed", attempted: 72.5, completed: 70, next: 70 })] },
  { id: "duplicate", templateId: "upper-strength", date: "2026-06-08", readiness: {}, completed: true, results: [result({ date: "2026-06-08", status: "done", attempted: 70, completed: 70, next: 72.5 })] },
  { id: "three", templateId: "upper-strength", date: "2026-07-01", readiness: {}, completed: true, results: [result({ date: "2026-07-01", status: "done", attempted: 72.5, completed: 72.5, next: 72.5 })] }
];

{
  const small = strengthChartScale([5, 12.5]);
  assert.deepEqual(small.ticks, [4, 6, 8, 10, 12, 14], "small load ranges use clean, readable tick intervals");
  assert.equal(small.minimum, 4);
  assert.equal(small.maximum, 14);

  const large = strengthChartScale([220, 325]);
  assert.ok(large.ticks.every((tick) => tick % 25 === 0), "large load ranges use a clean larger interval");
  assert.ok(large.minimum < 220 && large.maximum > 325, "the chart scale pads both sides of a large range");

  const decimal = strengthChartScale([70, 72.5, 75]);
  assert.ok(decimal.minimum < 70 && decimal.maximum > 75 && decimal.ticks.every(Number.isFinite), "decimal loads receive a clean padded scale without awkward axis values");

  const equal = strengthChartScale([70, 70]);
  assert.ok(equal.maximum > equal.minimum && equal.ticks.length >= 4, "equal loads receive a stable padded scale");
  assert.equal(formatChartWeight(displayWeight(70, "kg"), "kg"), "70 kg", "metric Strength values retain the canonical unit label");
  assert.equal(formatChartWeight(displayWeight(70, "lb"), "lb"), "154.3 lb", "chart labels honour the selected weight unit");
  assert.equal(formatChartWeight(displayWeight(72.5, "lb"), "lb"), "159.8 lb", "imperial Strength values use the existing one-decimal display precision");
  assert.equal(formatChartWeight(displayWeight(20, "lb"), "lb"), "44.1 lb", "dumbbell values convert as the existing per-dumbbell displayed load without reinterpretation");
  assert.equal(formatChartWeight(displayWeight(32.5, "lb"), "lb"), "71.7 lb", "historical-only exercise loads use the same selected-unit formatter");
  assert.equal(strengthPointDeltaLabel([70, 72.5], 1, "kg"), "+2.5 kg vs previous", "successful completed loads expose a positive metric delta");
  assert.equal(strengthPointDeltaLabel([72.5, 70], 1, "kg"), "-2.5 kg vs previous", "successful completed loads expose a negative metric delta");
  assert.equal(strengthPointDeltaLabel([70, 70], 1, "kg"), "No change vs previous", "unchanged successful completed loads stay neutral");
  assert.equal(strengthPointDeltaLabel([70], 0, "kg"), "First recorded successful load", "the first successful point has no fabricated comparison");
  assert.equal(strengthPointDeltaLabel([154.3, 159.8], 1, "lb"), "+5.5 lb vs previous", "imperial tooltip deltas use the canonical one-decimal display precision");

  assert.equal(strengthChartPlot.right - strengthChartPlot.left, 93, "the plot remains wide while leaving more dedicated right-axis clearance");
  assert.ok(strengthChartPlot.right + strengthChartPlot.axisWidth <= 120, "the right axis has its own viewbox column outside plot coordinates");
  assert.deepEqual(strengthChartDateLabelIndexes(8, 3), [0, 4, 7], "narrow layouts keep first, middle and latest dates");
  assert.deepEqual(strengthChartDateLabelIndexes(8, 5), [0, 2, 4, 5, 7], "wide layouts add restrained intermediate dates without duplicates");
  assert.deepEqual(strengthChartDateLabelIndexes(2, 5), [0, 1], "short histories do not duplicate date labels");

  const above = strengthTooltipPlacement({ x: 50, y: 40 });
  const below = strengthTooltipPlacement({ x: 4, y: 6 });
  const nearRight = strengthTooltipPlacement({ x: 97, y: 40 });
  assert.equal(above.placement, "above", "tooltips prefer placement above a point");
  assert.equal(below.placement, "below", "tooltips move below points near the plot top");
  assert.equal(below.horizontal, "right", "left-edge tooltips prefer placement to the right");
  assert.equal(nearRight.horizontal, "left", "right-edge tooltips prefer placement to the left");
  assert.ok(below.x >= strengthChartPlot.left && nearRight.x + 35 <= strengthChartPlot.right, "tooltips remain inside the plot near either horizontal boundary");

  const dashboard = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
  assert.match(dashboard, /strengthChartScale/, "strength chart uses dynamic tick generation");
  assert.match(dashboard, /strokeDasharray/, "strength chart renders subtle dashed grid lines");
  assert.match(dashboard, /tabIndex=\{0\}/, "strength chart points are keyboard focusable");
  assert.match(dashboard, /onKeyDown/, "strength chart supports keyboard tooltip interactions");
  assert.match(dashboard, /weightUnit=\{preferences\.weightUnit\}/, "strength chart receives the current weight unit");
  assert.match(dashboard, /load\(data\.currentWorkingLoadKg, preferences\.weightUnit\)/, "current Strength card uses the selected weight unit");
  assert.match(dashboard, /load\(data\.highestSuccessfulLoadKg, preferences\.weightUnit\)/, "highest-successful Strength card uses the selected weight unit");
  assert.match(dashboard, /load\(entry\.attemptedWeightKg, preferences\.weightUnit\)/, "attempted history load uses the selected weight unit");
  assert.match(dashboard, /load\(entry\.completedWeightKg, preferences\.weightUnit\)/, "performed history load uses the selected weight unit");
  assert.match(dashboard, /load\(entry\.result\.nextWeightKg, preferences\.weightUnit\)/, "next-target history load uses the selected weight unit");
  assert.match(dashboard, /loadChange\(strength\.strongestImprovement\.changeKg, weightUnit\)/, "Strength overview improvement uses the selected weight unit");
  assert.match(dashboard, /Strength Progress/, "full-history chart has a neutral Strength title");
  assert.doesNotMatch(dashboard, /Monthly Strength Progress/, "full-history chart is not labelled monthly");
  assert.doesNotMatch(dashboard, /Monthly strength progress chart/, "chart accessibility text does not imply a false monthly timeframe");
  assert.match(dashboard, /strengthChartPlot/, "strength chart has an explicit plot and dedicated axis boundary");
  assert.match(dashboard, /Latest successful load/, "latest point has a non-colour accessible distinction");
  assert.match(dashboard, /const radius = latest \? 3 : first \? 2\.25 : 2\.5/, "latest point is visually larger than intermediate points");
  assert.match(dashboard, /r="6" fill="transparent"/, "touch hit areas do not visually enlarge the chart nodes");
  assert.match(dashboard, /strengthTooltipPlacement/, "tooltips use bounded geometry rather than fixed offsets");
  assert.match(dashboard, /onPointerEnter/, "desktop pointer hover activates chart point inspection");
  assert.match(dashboard, /onPointerLeave/, "leaving a point clears only temporary hover inspection");
  assert.match(dashboard, /setSelectedPoint/, "click and tap selection remains separate from temporary hover state");
  assert.match(dashboard, /strengthPointDeltaLabel/, "tooltip and accessible point details use the successful-load delta contract");
  assert.match(dashboard, /First recorded successful load/, "the first point does not fabricate a previous-point delta");
  assert.match(dashboard, /radius \+ \.75/, "the active ring is materially smaller than the earlier oversized halo");
  assert.match(dashboard, /strokeWidth=\{selected \? "0\.55"/, "the active focus ring uses a thin stroke");
  assert.match(dashboard, /y=\{tooltip\.y \+ 5\}/, "tooltip typography keeps date, value and delta compactly separated");
}

{
  const history = strengthHistoryForExercise(sessions, workoutTemplates, "bench-press");
  assert.equal(history.length, 3, "duplicate same-day exercise history is ignored");
  assert.equal(history[1].isSuccessful, true, "the successful canonical result wins a duplicate date");

  const dashboard = buildStrengthDashboardData(sessions, workoutTemplates, "bench-press");
  assert.equal(dashboard.currentWorkingLoadKg, 72.5, "current strength comes from the latest successful completed load");
  assert.equal(dashboard.startingWorkingLoadKg, 70);
  assert.equal(dashboard.highestSuccessfulLoadKg, 72.5);
  assert.equal(dashboard.totalImprovementKg, 2.5);
  assert.equal(dashboard.totalImprovementPercent, 4);
  assert.equal(dashboard.successfulHistory.length, 3, "the chart only receives successful working loads");
  assert.equal(dashboard.totalDone, 3);
  assert.equal(dashboard.totalFail, 0, "superseded duplicate failures do not inflate performance");
  assert.equal(dashboard.successRate, 100);
}

{
  const duplicate = { ...bench, id: "bench-press", name: "Bench Press" };
  const legacyName = { ...bench, id: "", name: "  Hammer   Curl " };
  const legacyDuplicate = { ...bench, id: "", name: "hammer curl" };
  const dumbbellRdl = { ...bench, id: "db-rdl", name: "Dumbbell Romanian Deadlift" };
  const rdl = { ...bench, id: "rdl", name: "Romanian Deadlift" };
  const exercises = activeProgrammeExercises([
    { id: "one", day: "monday", title: "One", focus: "", exercises: [duplicate, legacyName, dumbbellRdl] },
    { id: "two", day: "tuesday", title: "Two", focus: "", exercises: [{ ...duplicate }, legacyDuplicate, rdl] }
  ]);
  assert.deepEqual(exercises.map((exercise) => exercise.name), ["Bench Press", "Dumbbell Romanian Deadlift", "  Hammer   Curl ", "Romanian Deadlift"], "IDs and normalized-name fallbacks deduplicate before alphabetical selector ordering without merging variants");
  assert.equal(exercises.filter((exercise) => exercise.id === "bench-press").length, 1);
}

{
  const loaded = { ...bench, id: "leg-press", name: "Leg Press", targetWeightKg: 300, progressionRule: { incrementKg: 5 } };
  const manuallyHeld = { ...bench, id: "manual-bench", name: "Manual Bench Press", targetWeightKg: 70, loadProgression: false, progressionRule: { incrementKg: 0 } };
  const mobility = { ...bench, id: "hip-switch", name: "90/90 Hip Switch", targetWeightKg: 0, type: "core", progressionRule: { incrementKg: 0 } };
  const posture = { ...bench, id: "chin-tuck", name: "Chin Tuck", targetWeightKg: 0, type: "core", progressionRule: { incrementKg: 0 } };
  const cardio = { ...bench, id: "walk", name: "Optional Light Walk", targetWeightKg: 0, type: "cardio", progressionRule: { incrementKg: 0 } };
  const eligible = activeProgrammeExercises([{ id: "one", day: "monday", title: "One", focus: "", exercises: [mobility, posture, cardio, loaded, manuallyHeld] }]);
  assert.deepEqual(eligible.map((exercise) => exercise.id), ["leg-press", "manual-bench"], "completed external loads remain visible in Strength even when their automatic progression is intentionally off");
}

{
  const programmeAExercise = { ...bench, id: "programme-a-press", name: "Shared Press", targetWeightKg: 70 };
  const programmeBExercise = { ...bench, id: "programme-b-press", name: "Shared Press", targetWeightKg: 40 };
  const programmes = [
    { id: "programme-a", name: "Programme A", archived: true, templates: [{ ...workoutTemplates[0], id: "template-a", exercises: [programmeAExercise] }] },
    { id: "programme-b", name: "Programme B", archived: false, templates: [{ ...workoutTemplates[0], id: "template-b", exercises: [programmeBExercise] }] }
  ];
  const historicalOnlyResult = {
    ...result({ date: "2026-07-08", status: "done", attempted: 32.5, completed: 32.5, next: 32.5 }),
    exerciseId: "historical-only-press",
    exerciseName: "Retired Press"
  };
  const historicalSessions = [
    { id: "archived", templateId: "template-a", date: "2026-07-01", readiness: {}, completed: true, results: [{ ...result({ date: "2026-07-01", status: "done", attempted: 70, completed: 70, next: 72.5 }), exerciseId: programmeAExercise.id, exerciseName: programmeAExercise.name }] },
    { id: "retired", templateId: "retired-template", date: "2026-07-08", readiness: {}, completed: true, results: [historicalOnlyResult] }
  ];
  const catalogue = strengthAnalyticsExercises(programmes, historicalSessions);
  assert.deepEqual(catalogue.map((entry) => entry.id), ["historical-only-press", "programme-a-press", "programme-b-press"], "Strength combines every canonical programme with safe historical-only exercise identities");
  assert.equal(catalogue.find((entry) => entry.id === programmeAExercise.id).historicalOnly, false, "archived programme exercises remain canonical analytics entries");
  assert.equal(catalogue.find((entry) => entry.id === "historical-only-press").historicalOnly, true, "result-backed retired exercises remain historical-only");
  const selector = strengthAnalyticsSelectorExercises(catalogue);
  assert.equal(new Set(selector.filter((entry) => entry.exercise.name === "Shared Press").map((entry) => entry.label)).size, 2, "same-name exercises with distinct IDs receive distinct minimal labels");
  assert.equal(buildStrengthDashboardData(historicalSessions, programmes.flatMap((programme) => programme.templates), programmeAExercise.id).history.length, 1, "archived programme history remains resolvable");
  assert.equal(buildStrengthDashboardData(historicalSessions, programmes.flatMap((programme) => programme.templates), "historical-only-press").history.length, 1, "historical-only result metadata remains resolvable by stable ID");
  const ambiguous = strengthAnalyticsExercises([
    programmes[0],
    { ...programmes[1], templates: [{ ...programmes[1].templates[0], exercises: [{ ...programmeBExercise, id: programmeAExercise.id }] }] }
  ], historicalSessions);
  assert.equal(ambiguous.some((entry) => entry.id === programmeAExercise.id), false, "ambiguous legacy ID collisions are not silently merged or assigned to the wrong authored exercise");
}

{
  const distinctHistory = buildStrengthDashboardData([
    sessions[0],
    sessions[1],
    sessions[3]
  ], workoutTemplates, "bench-press");
  assert.equal(distinctHistory.successfulHistory.length, 2, "failed attempted loads are excluded from the chart");
  assert.equal(distinctHistory.successfulHistory[1].completedWeightKg, 72.5);
  assert.equal(strengthPointDeltaLabel(distinctHistory.successfulHistory.map((entry) => displayWeight(entry.completedWeightKg, "kg")), 1, "kg"), "+2.5 kg vs previous", "failed attempted loads are excluded from tooltip delta comparisons");
  assert.equal(distinctHistory.totalFail, 1);
  assert.equal(distinctHistory.successRate, 67);
}

{
  const sharedA = { ...bench, id: "same-name-a", name: "Shared Press" };
  const sharedB = { ...bench, id: "same-name-b", name: "Shared Press" };
  const sharedTemplate = { ...workoutTemplates[0], exercises: [sharedA, sharedB] };
  const sharedSessions = [
    { id: "shared-a-one", templateId: sharedTemplate.id, date: "2026-06-01", readiness: {}, completed: true, results: [{ ...result({ date: "2026-06-01", status: "done", attempted: 60, completed: 60, next: 60 }), exerciseId: sharedA.id, exerciseName: sharedA.name }] },
    { id: "shared-a-two", templateId: sharedTemplate.id, date: "2026-06-08", readiness: {}, completed: true, results: [{ ...result({ date: "2026-06-08", status: "done", attempted: 62.5, completed: 62.5, next: 62.5 }), exerciseId: sharedA.id, exerciseName: sharedA.name }] },
    { id: "shared-b-one", templateId: sharedTemplate.id, date: "2026-06-01", readiness: {}, completed: true, results: [{ ...result({ date: "2026-06-01", status: "done", attempted: 30, completed: 30, next: 30 }), exerciseId: sharedB.id, exerciseName: sharedB.name }] },
    { id: "shared-b-two", templateId: sharedTemplate.id, date: "2026-06-08", readiness: {}, completed: true, results: [{ ...result({ date: "2026-06-08", status: "done", attempted: 32.5, completed: 32.5, next: 32.5 }), exerciseId: sharedB.id, exerciseName: sharedB.name }] }
  ];
  const historyA = buildStrengthDashboardData(sharedSessions, [sharedTemplate], sharedA.id).successfulHistory;
  const historyB = buildStrengthDashboardData(sharedSessions, [sharedTemplate], sharedB.id).successfulHistory;
  assert.equal(strengthPointDeltaLabel(historyA.map((entry) => entry.completedWeightKg), 1, "kg"), "+2.5 kg vs previous", "same-name exercise A compares only its stable-ID history");
  assert.equal(strengthPointDeltaLabel(historyB.map((entry) => entry.completedWeightKg), 1, "kg"), "+2.5 kg vs previous", "same-name exercise B compares only its stable-ID history");
}

{
  const empty = buildStrengthDashboardData([], workoutTemplates, "bench-press");
  assert.equal(empty.history.length, 0, "empty history remains an honest empty state");
  assert.equal(empty.currentWorkingLoadKg, undefined);
  assert.equal(empty.successRate, undefined);
}

{
  const progress = initialProgressionState(bench);
  assert.equal(strengthStatusForExercise(bench, { ...progress, nextSessionPlan: "increase" }, "2026-07-30"), "Progressing");
  assert.equal(strengthStatusForExercise(bench, { ...progress, nextSessionPlan: "retry" }, "2026-07-30"), "Recovery");
  assert.equal(strengthStatusForExercise(bench, { ...progress, deloadUntilDate: "2026-08-01" }, "2026-07-30"), "Deload");
}

{
  const progress = initialProgressionState(bench);
  const increased = buildStrengthDashboardData(sessions, workoutTemplates, "bench-press");
  assert.deepEqual(strengthActionabilityForExercise(increased, progress, "2026-07-30"), { kind: "increased", changeKg: 2.5 }, "a latest successful increase remains a presentation-only canonical history comparison");

  const held = buildStrengthDashboardData([
    { id: "held-one", templateId: "upper-strength", date: "2026-07-01", readiness: {}, completed: true, results: [result({ date: "2026-07-01", status: "done", attempted: 70, completed: 70, next: 70 })] },
    { id: "held-two", templateId: "upper-strength", date: "2026-07-08", readiness: {}, completed: true, results: [result({ date: "2026-07-08", status: "done", attempted: 70, completed: 70, next: 70 })] }
  ], workoutTemplates, "bench-press");
  assert.deepEqual(strengthActionabilityForExercise(held, progress, "2026-07-30"), { kind: "held", changeKg: 0 }, "stable successful loads are described neutrally, not as a failure");

  const repeatedMisses = { ...progress, nextSessionPlan: "retry", outcomeHistory: [{ date: "2026-07-15", status: "failed", attemptedLoadKg: 75, nextLoadKg: 70, note: "Not completed", reason: "reduce_repeated_failures" }] };
  assert.deepEqual(strengthActionabilityForExercise(held, repeatedMisses, "2026-07-30"), { kind: "target-reduced" }, "a canonical repeated-failure decision explains Needs Attention without inventing a regression");
  assert.deepEqual(strengthActionabilityForExercise(held, { ...progress, deloadUntilDate: "2026-08-01" }, "2026-07-30"), { kind: "deload" }, "an active deload is distinguishable from a deterioration");
  assert.deepEqual(strengthActionabilityForExercise(held, { ...progress, nextSessionPlan: "retry", outcomeHistory: [{ date: "2026-07-15", status: "failed", attemptedLoadKg: 70, nextLoadKg: 70, note: "Manual target retained", reason: "manual_mode" }] }, "2026-07-30", "manual"), { kind: "manual-retry" }, "manual mode never receives automatic progression wording");

  const recovered = buildStrengthDashboardData([
    { id: "recovery-one", templateId: "upper-strength", date: "2026-07-01", readiness: {}, completed: true, results: [result({ date: "2026-07-01", status: "done", attempted: 70, completed: 70, next: 70 })] },
    { id: "recovery-two", templateId: "upper-strength", date: "2026-07-08", readiness: {}, completed: true, results: [result({ date: "2026-07-08", status: "failed", attempted: 72.5, completed: 70, next: 70 })] },
    { id: "recovery-three", templateId: "upper-strength", date: "2026-07-15", readiness: {}, completed: true, results: [result({ date: "2026-07-15", status: "done", attempted: 70, completed: 70, next: 70 })] }
  ], workoutTemplates, "bench-press");
  assert.deepEqual(strengthActionabilityForExercise(recovered, progress, "2026-07-30"), { kind: "recovered" }, "a successful session immediately after a failed target can use cautious recovery language");
  assert.deepEqual(strengthActionabilityForExercise(buildStrengthDashboardData(sessions.slice(0, 1), workoutTemplates, "bench-press"), progress, "2026-07-30"), { kind: "insufficient-data" }, "one successful load does not fabricate a latest-change message");

  const dashboard = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
const overview = dashboard.slice(dashboard.indexOf("function ProgressOverviewCards"), dashboard.indexOf("function StrengthDetail"));
  assert.match(overview, /Recent successful training · latest two comparable sessions/, "Strength overview states its truthful successful-session comparison context");
  assert.doesNotMatch(overview, /View strength|View body|View consistency/, "compact overview cards do not render nested detail actions");
  assert.match(dashboard, /Latest successful completed load increased by/, "Strength detail presents the latest successful change rather than a full-history claim");
  assert.match(dashboard, /Target reduced after repeated missed targets/, "Needs Attention explains a canonical reduction reason");
  assert.match(dashboard, /Deload active\. This is an intentional temporary reduction/, "intentional deloads are not presented as regressions");
  assert.match(dashboard, /Manual mode keeps the next target under your control/, "Manual mode wording does not claim TCC changed the target");
  assert.match(dashboard, /displayWeight\(Math\.abs\(actionability\.changeKg\), weightUnit\)/, "latest-change presentation uses the selected effective unit, including imperial");
}

console.log("strength progress tests passed");
