import {
  AppState,
  BodyMetric,
  DayKey,
  EquipmentType,
  Exercise,
  ExerciseProgressionState,
  ExerciseSessionResult,
  MuscleGroup,
  NextSessionPlan,
  ProgressionMode,
  ResultStatus,
  WorkoutTemplate
} from "@/lib/types";

export const dayKeys: DayKey[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function getDayKey(date = new Date()): DayKey {
  return dayKeys[date.getDay()];
}

export function isoDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getTodaysTemplate(templates: WorkoutTemplate[], date = new Date()) {
  const day = getDayKey(date);
  return templates.find((template) => template.day === day);
}

export function estimateCalories(exercise: Exercise, bodyweightKg: number): number {
  return Math.round(exercise.met * bodyweightKg * (exercise.durationMinutes / 60));
}

const deloadDays = 7;
const programFailDeloadThreshold = 5;
const programFailLookbackDays = 14;
const sixWeeksDays = 42;

export function addDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return isoDate(next);
}

export function daysBetween(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T12:00:00`).getTime();
  const end = new Date(`${endDate}T12:00:00`).getTime();
  return Math.floor((end - start) / (1000 * 60 * 60 * 24));
}

export function isAutomaticDeloadActive(progress: ExerciseProgressionState | undefined, today = isoDate()): boolean {
  return Boolean(progress?.deloadUntilDate && progress.deloadUntilDate >= today);
}

export function effectiveTargetWeight(exercise: Exercise, progress: ExerciseProgressionState | undefined): number {
  return progress?.currentTargetWeightKg ?? exercise.targetWeightKg;
}

export function isSaturdayPumpExercise(exercise: Exercise): boolean {
  return exercise.id.endsWith("-pump");
}

export function isWeightProgressionEligible(exercise: Exercise): boolean {
  if (exercise.type === "cardio" || exercise.muscleGroup === "recovery") return false;
  if (exercise.targetWeightKg <= 0) return false;
  return exercise.progressionRule.incrementKg > 0 || isSaturdayPumpExercise(exercise);
}

export function maxAvailableWeight(exercise: Exercise): number | undefined {
  if (exercise.id === "bulgarian-split-squat-pump" || exercise.id === "db-rdl-pump") return 20;
  if (exercise.id === "single-leg-calf-pump") return 10;
  return undefined;
}

function rangeLoads(min: number, max: number, step: number): number[] {
  const loads: number[] = [];
  for (let load = min; load <= max + 0.001; load += step) {
    loads.push(Number(load.toFixed(2)));
  }
  return loads;
}

function inferredAvailableLoadsKg(exercise: Exercise): number[] | undefined {
  const max = maxAvailableWeight(exercise);
  if (exercise.id === "bulgarian-split-squat-pump" || exercise.id === "db-rdl-pump") return [0, 10, 20];
  if (exercise.id === "single-leg-calf-pump") return [0, 10];
  const equipment = equipmentType(exercise);
  const step = exercise.progressionRule.incrementKg || 2.5;
  if (equipment === "bodyweight" || equipment === "assisted-bodyweight") return [0];
  if (equipment === "dumbbell-pair") return rangeLoads(0, max ?? 80, step);
  if (equipment === "cable-stack") return rangeLoads(0, max ?? 120, step);
  if (equipment === "plate-loaded-machine") return rangeLoads(0, max ?? 300, step);
  if (equipment === "selectorised-machine") return rangeLoads(0, max ?? 140, step);
  if (equipment === "barbell" || equipment === "barbell-lower") return rangeLoads(20, max ?? 240, step);
  return undefined;
}

export function progressionThreshold(exercise: Exercise): number {
  if (!isWeightProgressionEligible(exercise)) return Number.POSITIVE_INFINITY;
  if (isSaturdayPumpExercise(exercise)) return 4;
  return 2;
}

export function progressionStatusText(exercise: Exercise, progress: ExerciseProgressionState | undefined, today = isoDate()): string {
  if (!isWeightProgressionEligible(exercise)) return "Repeat current work.";
  if (isAutomaticDeloadActive(progress, today)) return "Automatic deload active.";
  const threshold = progress?.requiredSuccesses || progressionThreshold(exercise);
  const doneCount = progress?.consecutiveDoneCount ?? 0;
  const remaining = Math.max(1, threshold - doneCount);
  if ((progress?.consecutiveFailCount ?? 0) === 1) return "Repeat current weight.";
  if (progress?.newlyIncreased) return `${progress.currentTargetWeightKg} kg newly increased - confirm with Done.`;
  const currentLoad = progress?.currentTargetWeightKg ?? exercise.targetWeightKg;
  const nextLoad = clampToAvailableWeight(exercise, currentLoad + exercise.progressionRule.incrementKg);
  if (doneCount > 0) {
    return remaining === 1
      ? `Confirmed ${doneCount}/${threshold}. One more success -> ${nextLoad} kg.`
      : `Confirmed ${doneCount}/${threshold}. ${remaining} more successes -> ${nextLoad} kg.`;
  }
  return `Confirmed 0/${threshold}. Increase after ${remaining} Done results.`;
}

export function createResult(
  exercise: Exercise,
  status: ResultStatus,
  bodyweightKg: number,
  selectedAlternative: string | undefined,
  targetWeightKg: number,
  nextWeightKg: number,
  progressionNote?: string,
  previousProgression?: ExerciseProgressionState,
  previousProgressionSnapshot?: Record<string, ExerciseProgressionState>
): ExerciseSessionResult {
  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    status,
    selectedAlternative,
    completedAt: new Date().toISOString(),
    targetWeightKg,
    nextWeightKg,
    calories: estimateCalories(exercise, bodyweightKg),
    progressionNote,
    previousProgression,
    previousProgressionSnapshot
  };
}

type ResultLike = Pick<ExerciseSessionResult, "exerciseId" | "status" | "completedAt">;

export function recentExerciseFailureCount(results: ResultLike[], exerciseId: string): number {
  return results
    .filter((result) => result.exerciseId === exerciseId)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
    .slice(-4)
    .filter((result) => result.status === "failed").length;
}

export function recentProgramFailureCount(results: ResultLike[], today = isoDate()): number {
  return results.filter((result) => {
    if (result.status !== "failed") return false;
    return daysBetween(result.completedAt.slice(0, 10), today) <= programFailLookbackDays;
  }).length;
}

export function recentPerformanceDeclining(results: ResultLike[]): boolean {
  const recent = [...results].sort((a, b) => a.completedAt.localeCompare(b.completedAt)).slice(-4);
  if (recent.length < 4) return false;
  return recent.slice(-3).filter((result) => result.status === "failed").length >= 2;
}

function deloadedWeight(weight: number): number {
  return Number((weight * 0.9).toFixed(1));
}

function progressionIncrement(exercise: Exercise): number {
  return exercise.progressionRule.incrementKg;
}

function equipmentType(exercise: Exercise): EquipmentType {
  if (exercise.type === "cardio") return "cardio";
  if (exercise.muscleGroup === "recovery") return "mobility";
  if (exercise.targetWeightKg <= 0) return "bodyweight";
  if (exercise.id.includes("db") || exercise.name.toLowerCase().includes("dumbbell")) return "dumbbell-pair";
  if (exercise.id.includes("cable") || exercise.name.toLowerCase().includes("cable")) return "cable-stack";
  if (exercise.name.toLowerCase().includes("bench press")) return "barbell";
  if (exercise.name.toLowerCase().includes("deadlift")) return "barbell-lower";
  if (exercise.name.toLowerCase().includes("leg press") || exercise.name.toLowerCase().includes("calf raise")) return "plate-loaded-machine";
  return "selectorised-machine";
}

function progressionMode(exercise: Exercise): ProgressionMode {
  if (!isWeightProgressionEligible(exercise)) return exercise.targetWeightKg <= 0 ? "bodyweight" : "none";
  if (maxAvailableWeight(exercise) !== undefined && exercise.targetWeightKg >= maxAvailableWeight(exercise)!) {
    return "repetition-first";
  }
  return "load";
}

function nextPlan(progress: ExerciseProgressionState, activeDeload: boolean): NextSessionPlan {
  if (activeDeload) return "deload";
  if (progress.newlyIncreased) return "retry";
  if (progress.consecutiveFailCount > 0) return "retry";
  return "repeat";
}

function clampToAvailableWeight(exercise: Exercise, weight: number): number {
  const max = maxAvailableWeight(exercise);
  const capped = max === undefined ? weight : Math.min(weight, max);
  const loads = inferredAvailableLoadsKg(exercise);
  if (!loads?.length) return Number(capped.toFixed(2));
  const nearest = loads.reduce((best, load) => (Math.abs(load - capped) < Math.abs(best - capped) ? load : best), loads[0]);
  return Number(nearest.toFixed(2));
}

function previousAvailableWeight(exercise: Exercise, currentWeight: number): number {
  const incrementTarget = currentWeight - (exercise.progressionRule.incrementKg || 0);
  const fivePercentTarget = currentWeight * 0.95;
  const desired = exercise.progressionRule.incrementKg > 0 ? incrementTarget : fivePercentTarget;
  const loads = inferredAvailableLoadsKg(exercise);
  if (!loads?.length) return Number(Math.max(0, desired).toFixed(2));
  const candidates = loads.filter((load) => load < currentWeight && load <= desired);
  return candidates.length ? candidates.at(-1)! : Math.max(0, currentWeight - (exercise.progressionRule.incrementKg || 0));
}

export function initialProgressionState(exercise: Exercise): ExerciseProgressionState {
  const requiredSuccesses = progressionThreshold(exercise);
  const finiteSuccesses = Number.isFinite(requiredSuccesses) ? requiredSuccesses : 0;
  return {
    consecutiveDoneCount: 0,
    consecutiveFailCount: 0,
    currentTargetWeightKg: exercise.targetWeightKg,
    lastConfirmedLoadKg: exercise.targetWeightKg,
    previousAttemptedLoadKg: undefined,
    requiredSuccesses: finiteSuccesses,
    loadIncrementKg: progressionIncrement(exercise),
    progressionMode: progressionMode(exercise),
    equipmentType: equipmentType(exercise),
    minimumLoadKg: 0,
    maximumLoadKg: maxAvailableWeight(exercise),
    availableLoadsKg: inferredAvailableLoadsKg(exercise),
    outcomeHistory: [],
    newlyIncreased: false,
    nextSessionPlan: "repeat",
    tempoProgressionCount: 0
  };
}

export function normalizeProgressionState(exercise: Exercise, progress?: Partial<ExerciseProgressionState>): ExerciseProgressionState {
  const base = initialProgressionState(exercise);
  const currentTargetWeightKg = progress?.currentTargetWeightKg ?? base.currentTargetWeightKg;
  return {
    ...base,
    ...progress,
    consecutiveDoneCount: progress?.consecutiveDoneCount ?? 0,
    consecutiveFailCount: progress?.consecutiveFailCount ?? 0,
    currentTargetWeightKg,
    lastConfirmedLoadKg: progress?.lastConfirmedLoadKg ?? currentTargetWeightKg,
    requiredSuccesses: progress?.requiredSuccesses ?? base.requiredSuccesses,
    loadIncrementKg: progress?.loadIncrementKg ?? base.loadIncrementKg,
    progressionMode: progress?.progressionMode ?? base.progressionMode,
    equipmentType: progress?.equipmentType ?? base.equipmentType,
    minimumLoadKg: progress?.minimumLoadKg ?? base.minimumLoadKg,
    maximumLoadKg: progress?.maximumLoadKg ?? base.maximumLoadKg,
    availableLoadsKg: progress?.availableLoadsKg ?? base.availableLoadsKg,
    outcomeHistory: progress?.outcomeHistory ?? [],
    newlyIncreased: progress?.newlyIncreased ?? false,
    nextSessionPlan: progress?.nextSessionPlan ?? base.nextSessionPlan,
    tempoProgressionCount: progress?.tempoProgressionCount ?? 0
  };
}

export function applyProgressionResult({
  exercise,
  progress,
  status,
  today,
  history
}: {
  exercise: Exercise;
  progress: ExerciseProgressionState;
  status: ResultStatus;
  today: string;
  history: ResultLike[];
}): { progress: ExerciseProgressionState; nextWeightKg: number; note: string } {
  const normalizedStatus = status === "done" ? "done" : "failed";
  const currentProgress = normalizeProgressionState(exercise, progress);
  const startingTarget = currentProgress.currentTargetWeightKg;
  const activeDeload = isAutomaticDeloadActive(currentProgress, today);

  let nextProgress: ExerciseProgressionState = activeDeload
    ? { ...currentProgress, currentTargetWeightKg: startingTarget, consecutiveDoneCount: 0, consecutiveFailCount: 0, newlyIncreased: false }
    : { ...currentProgress };
  let note = activeDeload ? "Automatic deload active." : "Repeat current weight.";

  if (!isWeightProgressionEligible(exercise)) {
    return {
      progress: { ...nextProgress, currentTargetWeightKg: startingTarget },
      nextWeightKg: startingTarget,
      note: "Repeat current work."
    };
  }

  if (!activeDeload) {
    if (normalizedStatus === "done") {
      const doneCount = nextProgress.consecutiveDoneCount + 1;
      const threshold = nextProgress.requiredSuccesses || progressionThreshold(exercise);
      if (doneCount >= threshold) {
        const increment = nextProgress.loadIncrementKg || progressionIncrement(exercise);
        const requestedWeight = startingTarget + increment;
        const cappedWeight = clampToAvailableWeight(exercise, requestedWeight);
        const tempoProgression = cappedWeight === startingTarget && maxAvailableWeight(exercise) !== undefined;
        nextProgress = {
          ...nextProgress,
          currentTargetWeightKg: cappedWeight,
          lastConfirmedLoadKg: startingTarget,
          previousAttemptedLoadKg: startingTarget,
          consecutiveDoneCount: 0,
          consecutiveFailCount: 0,
          lastProgressionDate: today,
          newlyIncreased: !tempoProgression,
          nextSessionPlan: tempoProgression ? "quality" : "increase",
          tempoProgressionCount: tempoProgression ? (nextProgress.tempoProgressionCount ?? 0) + 1 : nextProgress.tempoProgressionCount
        };
        note = tempoProgression ? "Load capped; quality progression recorded." : "Weight increased for next session.";
      } else {
        nextProgress = {
          ...nextProgress,
          consecutiveDoneCount: doneCount,
          consecutiveFailCount: 0,
          lastConfirmedLoadKg: startingTarget,
          previousAttemptedLoadKg: startingTarget,
          newlyIncreased: false,
          nextSessionPlan: "repeat"
        };
        note = `${doneCount} successful sessions - increase after ${threshold - doneCount} Done result${threshold - doneCount === 1 ? "" : "s"}.`;
      }
    } else {
      const failedNewIncrease = nextProgress.newlyIncreased && startingTarget > nextProgress.lastConfirmedLoadKg;
      const failCount = failedNewIncrease ? 0 : nextProgress.consecutiveFailCount + 1;
      if (failedNewIncrease) {
        nextProgress = {
          ...nextProgress,
          currentTargetWeightKg: nextProgress.lastConfirmedLoadKg,
          previousAttemptedLoadKg: startingTarget,
          consecutiveDoneCount: 0,
          consecutiveFailCount: 0,
          newlyIncreased: false,
          nextSessionPlan: "retry"
        };
        note = `${startingTarget} kg not completed. Next session: ${nextProgress.lastConfirmedLoadKg} kg.`;
      } else if (failCount >= 2) {
        const reducedLoad = Math.max(nextProgress.minimumLoadKg, previousAvailableWeight(exercise, startingTarget));
        nextProgress = {
          ...nextProgress,
          currentTargetWeightKg: reducedLoad,
          previousAttemptedLoadKg: startingTarget,
          consecutiveDoneCount: 0,
          consecutiveFailCount: 0,
          newlyIncreased: false,
          nextSessionPlan: "retry"
        };
        note = "Second Fail - weight reduced by one increment.";
      } else {
        nextProgress = {
          ...nextProgress,
          previousAttemptedLoadKg: startingTarget,
          consecutiveDoneCount: 0,
          consecutiveFailCount: failCount,
          newlyIncreased: false,
          nextSessionPlan: "retry"
        };
        note = `Retry ${startingTarget} kg next session.`;
      }
    }
  }

  const projectedHistory: ResultLike[] = [
    ...history,
    { exerciseId: exercise.id, status: normalizedStatus, completedAt: `${today}T12:00:00.000Z` }
  ];
  const exerciseDeloadNeeded = recentExerciseFailureCount(projectedHistory, exercise.id) >= 3;

  if (!activeDeload && exerciseDeloadNeeded) {
    nextProgress = startAutomaticDeload(nextProgress, today);
    note = "Automatic deload active.";
  }

  nextProgress = {
    ...nextProgress,
    lastAttemptDate: today,
    outcomeHistory: [
      ...(nextProgress.outcomeHistory || []),
      {
        date: today,
        status: normalizedStatus,
        attemptedLoadKg: startingTarget,
        nextLoadKg: nextProgress.currentTargetWeightKg,
        note
      }
    ].slice(-20),
    nextSessionPlan: nextPlan(nextProgress, isAutomaticDeloadActive(nextProgress, today))
  };

  return {
    progress: nextProgress,
    nextWeightKg: nextProgress.currentTargetWeightKg,
    note
  };
}

export function latestDeloadDate(progress: Record<string, ExerciseProgressionState>): string | undefined {
  return Object.values(progress)
    .map((item) => item.lastDeloadDate)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
}

export function shouldStartProgramDeload(
  history: ResultLike[],
  progress: Record<string, ExerciseProgressionState>,
  today = isoDate()
): boolean {
  if (recentProgramFailureCount(history, today) >= programFailDeloadThreshold) return true;
  const lastDeloadDate = latestDeloadDate(progress);
  return Boolean(
    lastDeloadDate &&
      daysBetween(lastDeloadDate, today) >= sixWeeksDays &&
      recentPerformanceDeclining(history)
  );
}

export function startAutomaticDeload(
  progress: ExerciseProgressionState,
  today = isoDate()
): ExerciseProgressionState {
  const deloadLoad = deloadedWeight(progress.currentTargetWeightKg);
  return {
    ...progress,
    currentTargetWeightKg: deloadLoad,
    lastConfirmedLoadKg: deloadLoad,
    previousAttemptedLoadKg: progress.currentTargetWeightKg,
    consecutiveDoneCount: 0,
    consecutiveFailCount: 0,
    lastDeloadDate: today,
    deloadUntilDate: addDays(today, deloadDays - 1),
    newlyIncreased: false,
    nextSessionPlan: "deload"
  };
}

export function isPoorReadiness(readiness: AppState["sessions"][number]["readiness"]): boolean {
  return readiness.sleep === "poor" || readiness.energy === "low" || readiness.jointPain;
}

export function currentWeekNumber(startDate = new Date("2026-05-24"), today = new Date()): number {
  const ms = today.getTime() - startDate.getTime();
  return Math.max(1, Math.floor(ms / (1000 * 60 * 60 * 24 * 7)) + 1);
}

export function isDeloadWeek(today = new Date()): boolean {
  return currentWeekNumber(new Date("2026-05-24"), today) % 6 === 0;
}

export function daysUntil(targetDate: string, today = new Date()): number {
  const target = new Date(`${targetDate}T12:00:00`);
  const now = new Date(today.toISOString().slice(0, 10) + "T12:00:00");
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
}

export function weeksUntil(targetDate: string, today = new Date()): number {
  return Math.ceil(daysUntil(targetDate, today) / 7);
}

export function navyBodyFatEstimate(metric: BodyMetric, heightCm: number): number | null {
  if (!metric.neckCm || metric.waistCm <= metric.neckCm) return null;
  const heightIn = heightCm / 2.54;
  const waistIn = metric.waistCm / 2.54;
  const neckIn = metric.neckCm / 2.54;
  const estimate = 86.01 * Math.log10(waistIn - neckIn) - 70.041 * Math.log10(heightIn) + 36.76;
  return Number(estimate.toFixed(1));
}

export function muscleSetTotals(template: WorkoutTemplate): Record<MuscleGroup, number> {
  const totals = {
    chest: 0,
    back: 0,
    shoulders: 0,
    biceps: 0,
    triceps: 0,
    quads: 0,
    hamstrings: 0,
    glutes: 0,
    calves: 0,
    core: 0,
    cardio: 0,
    recovery: 0
  };
  template.exercises.forEach((exercise) => {
    totals[exercise.muscleGroup] += exercise.type === "cardio" ? 1 : exercise.targetSets;
    if (exercise.id === "superset-arms") totals.triceps += exercise.targetSets;
  });
  return totals;
}

export function weeklySetTotals(templates: WorkoutTemplate[]): Record<MuscleGroup, number> {
  return templates
    .filter((template) => !template.optional)
    .map(muscleSetTotals)
    .reduce((acc, totals) => {
      Object.entries(totals).forEach(([key, value]) => {
        acc[key as MuscleGroup] += value;
      });
      return acc;
    }, muscleSetTotals({ id: "empty", day: "sunday", title: "", focus: "", exercises: [] }));
}

export const weeklyVolumeTargets: Partial<Record<MuscleGroup, { min: number; max: number; label: string }>> = {
  chest: { min: 10, max: 14, label: "Chest" },
  back: { min: 12, max: 16, label: "Back" },
  shoulders: { min: 10, max: 16, label: "Shoulders" },
  biceps: { min: 8, max: 12, label: "Biceps" },
  triceps: { min: 8, max: 12, label: "Triceps" },
  quads: { min: 8, max: 12, label: "Quads" },
  hamstrings: { min: 8, max: 12, label: "Posterior" },
  glutes: { min: 3, max: 8, label: "Glutes" },
  calves: { min: 10, max: 12, label: "Calves" },
  core: { min: 4, max: 8, label: "Core" }
};

export function muscleFrequency(templates: WorkoutTemplate[]): Record<MuscleGroup, number> {
  const frequency = muscleSetTotals({ id: "empty", day: "sunday", title: "", focus: "", exercises: [] });
  templates
    .filter((template) => !template.optional)
    .forEach((template) => {
      const groups = new Set<MuscleGroup>();
      template.exercises.forEach((exercise) => {
        if (exercise.type !== "cardio") groups.add(exercise.muscleGroup);
        if (exercise.id === "superset-arms") groups.add("triceps");
      });
      groups.forEach((group) => {
        frequency[group] += 1;
      });
    });
  return frequency;
}

export function volumeAudit(templates: WorkoutTemplate[]) {
  const sets = weeklySetTotals(templates);
  const frequency = muscleFrequency(templates);
  return Object.entries(weeklyVolumeTargets).map(([group, target]) => {
    const muscle = group as MuscleGroup;
    const weeklySets = sets[muscle];
    const weeklyFrequency = frequency[muscle];
    const status = weeklySets < target.min ? "Low" : weeklySets > target.max ? "High" : "Good";
    return {
      group: muscle,
      label: target.label,
      weeklySets,
      weeklyFrequency,
      target: `${target.min}-${target.max}`,
      status,
      frequencyNote: weeklyFrequency >= 2 ? "2x+" : "1x"
    };
  });
}

export function coachReview(state: AppState, consistency: number): string[] {
  const metrics = [...state.metrics].sort((a, b) => a.date.localeCompare(b.date));
  const latest = metrics.at(-1);
  const previous = metrics.at(-2);
  const first = metrics[0];
  const recommendations: string[] = [];

  if (latest && previous) {
    const waistChange = latest.waistCm - previous.waistCm;
    const weightChange = latest.weightKg - previous.weightKg;
    if (waistChange <= -0.5) {
      recommendations.push("Waist is moving down. Keep training/cardio stable this week; do not add fatigue unnecessarily.");
    } else if (waistChange >= 0 && consistency >= 85) {
      recommendations.push("Waist has not improved despite solid consistency. Add 1000 daily steps or 5 minutes to cardio before cutting more food.");
    } else {
      recommendations.push("Waist trend is flat but consistency is not yet high enough. First priority: complete the four mandatory sessions.");
    }
    if (weightChange < -1) {
      recommendations.push("Scale is dropping fast. Watch strength and recovery; keep protein high and avoid adding extra lifting volume.");
    }
  } else {
    recommendations.push("Add at least two Sunday check-ins before judging trend. Waist and photos are the main signals.");
  }

  if (first && latest) {
    const totalWaistDrop = first.waistCm - latest.waistCm;
    if (totalWaistDrop >= 4) {
      recommendations.push(`${first.waistCm} cm -> ${latest.waistCm} cm: strong waist progress. Protect strength while continuing the cut.`);
    }
  }

  if (consistency < 85) {
    recommendations.push("Consistency is below the plateau threshold. Make sessions easier before skipping them: reduce sets 20-30% on poor-readiness days.");
  }

  const audit = volumeAudit(state.templates);
  const low = audit.filter((item) => item.status === "Low").map((item) => item.label);
  if (low.length) {
    recommendations.push(`Volume watchlist: ${low.join(", ")}. Bring these toward the weekly target before adding work elsewhere.`);
  } else {
    recommendations.push("Weekly volume is inside the planned recomposition ranges. Progress load/reps gradually.");
  }

  return recommendations.slice(0, 4);
}

export function workoutCalories(template: WorkoutTemplate, bodyweightKg: number) {
  const lifting = template.exercises
    .filter((exercise) => exercise.type !== "cardio")
    .reduce((sum, exercise) => sum + estimateCalories(exercise, bodyweightKg), 0);
  const cardio = template.exercises
    .filter((exercise) => exercise.type === "cardio")
    .reduce((sum, exercise) => sum + estimateCalories(exercise, bodyweightKg), 0);
  return { lifting, cardio, total: lifting + cardio };
}

export function plateauDetected(metrics: BodyMetric[], consistency: number): boolean {
  if (metrics.length < 3 || consistency <= 85) return false;
  const sorted = [...metrics].sort((a, b) => a.date.localeCompare(b.date));
  const recent = sorted.slice(-3);
  return recent[2].waistCm >= recent[1].waistCm && recent[1].waistCm >= recent[0].waistCm;
}

export function exportCsv(metrics: BodyMetric[]): string {
  const header = "date,weightKg,waistCm,neckCm,chestCm,thighCm,notes";
  const rows = metrics.map((metric) =>
    [
      metric.date,
      metric.weightKg,
      metric.waistCm,
      metric.neckCm || "",
      metric.chestCm || "",
      metric.thighCm || "",
      `"${(metric.notes || "").replaceAll('"', '""')}"`
    ].join(",")
  );
  return [header, ...rows].join("\n");
}
