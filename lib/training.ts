import { workoutTemplateOnDate } from "@/lib/exercise-schedule";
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
  ProgressionDecisionReason,
  ProgressionMode,
  ResultStatus,
  TrainingMode,
  VolumeAuditItem,
  WorkoutTemplate
} from "@/lib/types";
import { equipmentIncrementKg, equipmentTypeForExercise, getNextReachableLoad, getReachableReducedLoad, loadMetadataForExercise } from "@/lib/equipment-intelligence";

export const dayKeys: DayKey[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function programmeTemplates(state: { programmes?: { id: string; archived: boolean; templates: WorkoutTemplate[] }[]; activeProgrammeId?: string; templates?: WorkoutTemplate[] }): WorkoutTemplate[] {
  const programmes = state.programmes || [];
  const active = programmes.find((programme) => programme.id === state.activeProgrammeId && !programme.archived);
  return active?.templates || (!programmes.length ? state.templates || [] : []);
}

function allProgrammeTemplates(state: { programmes?: { templates: WorkoutTemplate[] }[]; templates?: WorkoutTemplate[] }): WorkoutTemplate[] {
  const programmes = state.programmes || [];
  return programmes.length ? programmes.flatMap((programme) => programme.templates) : state.templates || [];
}

export function getDayKey(date = new Date()): DayKey {
  return dayKeys[date.getDay()];
}

export function isoDate(date = new Date()): string {
  return localDateKey(date);
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTodaysTemplate(templates: WorkoutTemplate[], date = new Date()) {
  const day = getDayKey(date);
  const template = templates.find((template) => template.day === day);
  return template ? workoutTemplateOnDate(template, isoDate(date)) : undefined;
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
  return (exercise.catalogueId || exercise.id).endsWith("-pump");
}

export function isWeightProgressionEligible(exercise: Exercise): boolean {
  if (exercise.prescriptionKind === "duration" || exercise.loadKind || exercise.calibrationRequired || loadMetadataForExercise(exercise)?.incrementVerified === false || exercise.loadProgression === false) return false;
  if (exercise.type === "cardio" || exercise.muscleGroup === "recovery") return false;
  if (exercise.targetWeightKg <= 0) return false;
  if (loadMetadataForExercise(exercise)?.loadProgressionApplicable === false && !isSaturdayPumpExercise(exercise)) return false;
  return exercise.progressionRule.incrementKg > 0 || Boolean(loadMetadataForExercise(exercise)?.availableLoadsKg?.length || loadMetadataForExercise(exercise)?.smallestIncrementKg) || isSaturdayPumpExercise(exercise);
}

/** A completed external load can be useful in Strength history even without auto-progression. */
export function isStrengthTrackable(exercise: Exercise): boolean {
  return exercise.prescriptionKind !== "duration" && !exercise.loadKind && !exercise.calibrationRequired && exercise.type !== "cardio" && exercise.muscleGroup !== "recovery" && exercise.targetWeightKg > 0;
}

export function maxAvailableWeight(exercise: Exercise): number | undefined {
  return exercise.maximumWeightKg;
}

function rangeLoads(min: number, max: number, step: number): number[] {
  const loads: number[] = [];
  for (let load = min; load <= max + 0.001; load += step) {
    loads.push(Number(load.toFixed(2)));
  }
  return loads;
}

function inferredAvailableLoadsKg(exercise: Exercise): number[] | undefined {
  const metadataLoads = loadMetadataForExercise(exercise)?.availableLoadsKg;
  if (metadataLoads?.length) {
    return Array.from(new Set(metadataLoads
      .filter((load) => Number.isFinite(load) && load >= 0)
      .map((load) => Number(load.toFixed(2))))).sort((a, b) => a - b);
  }
  const max = maxAvailableWeight(exercise);
  if ((exercise.catalogueId || exercise.id) === "bulgarian-split-squat-pump" || (exercise.catalogueId || exercise.id) === "db-rdl-pump") return [0, 10, 20];
  if ((exercise.catalogueId || exercise.id) === "single-leg-calf-pump") return [0, 10];
  const equipment = equipmentType(exercise);
  const step = progressionIncrement(exercise) || 2.5;
  if (equipment === "bodyweight" || equipment === "assisted-bodyweight") return [0];
  if (equipment === "dumbbell-pair") return max === undefined ? undefined : rangeLoads(0, max, step);
  if (equipment === "cable-stack") return max === undefined ? undefined : rangeLoads(0, max, step);
  if (equipment === "plate-loaded-machine") return max === undefined ? undefined : rangeLoads(0, max, step);
  if (equipment === "selectorised-machine") return max === undefined ? undefined : rangeLoads(0, max, step);
  if (equipment === "barbell" || equipment === "barbell-lower") return max === undefined ? undefined : rangeLoads(20, max, step);
  return undefined;
}

export function progressionThreshold(exercise: Exercise): number {
  if (!isWeightProgressionEligible(exercise)) return Number.POSITIVE_INFINITY;
  if (isSaturdayPumpExercise(exercise)) return 4;
  return 2;
}

export function progressionStatusText(exercise: Exercise, progress: ExerciseProgressionState | undefined, today = isoDate()): string {
  if (exercise.calibrationRequired) return "Calibrate the target before recording results.";
  if (loadMetadataForExercise(exercise)?.incrementVerified === false) return "Automatic load changes paused: equipment steps are not verified.";
  if (!isWeightProgressionEligible(exercise)) return "Complete the prescribed work with control.";
  const currentLoad = progress?.currentTargetWeightKg ?? exercise.targetWeightKg;
  if (isAutomaticDeloadActive(progress, today)) return `Automatic deload -> ${currentLoad} kg`;
  const threshold = progress?.requiredSuccesses || progressionThreshold(exercise);
  const doneCount = progress?.consecutiveDoneCount ?? 0;
  const remaining = Math.max(1, threshold - doneCount);
  if ((progress?.consecutiveFailCount ?? 0) === 1) return `Retry ${currentLoad} kg next session`;
  if (progress?.newlyIncreased) return `New load: ${currentLoad} kg`;
  const nextLoad = clampToAvailableWeight(exercise, currentLoad + progressionIncrement(exercise));
  if (doneCount > 0) {
    return remaining === 1
      ? `Current target confirmed ${doneCount}/${threshold} · One more success -> ${nextLoad} kg`
      : `Current target confirmed ${doneCount}/${threshold} · ${remaining} more successes -> ${nextLoad} kg`;
  }
  return `Current target · increase after ${remaining} successful session${remaining === 1 ? "" : "s"}`;
}

export function createResult(
  exercise: Exercise,
  status: ResultStatus,
  bodyweightKg: number,
  selectedAlternative: string | undefined,
  attemptedWeightKg: number,
  completedWeightKg: number,
  nextWeightKg: number,
  progressionNote?: string,
  previousProgression?: ExerciseProgressionState,
  previousProgressionSnapshot?: Record<string, ExerciseProgressionState>,
  progressionReason?: ProgressionDecisionReason,
  previousProgressionDelta?: Record<string, ExerciseProgressionState | null>
): ExerciseSessionResult {
  if (exercise.calibrationRequired) throw new Error("Calibrate the target before recording a result.");
  const timed = exercise.prescriptionKind === "duration";
  if (timed && (!Number.isFinite(exercise.targetDurationMinutes) || exercise.targetDurationMinutes! <= 0)) throw new Error("A timed target must be positive minutes.");
  const nonLoad = Boolean(exercise.loadKind) || timed;
  return {
    ...(timed ? { prescriptionKind: "duration" as const, targetDurationMinutes: exercise.targetDurationMinutes } : {}),
    ...(exercise.loadKind ? { loadKind: exercise.loadKind } : {}),
    ...(!timed && exercise.historyIdentity === "instance" && status === "failed" ? { performedLoadKnown: false } : {}),
    ...(loadMetadataForExercise(exercise)?.loadBasis ? { loadBasis: loadMetadataForExercise(exercise)!.loadBasis } : {}),
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    status,
    selectedAlternative,
    completedAt: new Date().toISOString(),
    targetWeightKg: nonLoad ? 0 : attemptedWeightKg,
    ...(!nonLoad ? { attemptedWeightKg, ...(exercise.historyIdentity === "instance" && status === "failed" ? {} : { completedWeightKg }) } : {}),
    nextWeightKg: nonLoad ? 0 : nextWeightKg,
    calories: estimateCalories(exercise, bodyweightKg),
    progressionNote,
    progressionReason,
    previousProgression,
    previousProgressionSnapshot,
    previousProgressionDelta
  };
}

export function progressionUndoDelta(
  previous: Record<string, ExerciseProgressionState>,
  next: Record<string, ExerciseProgressionState>
): Record<string, ExerciseProgressionState | null> | undefined {
  const delta: Record<string, ExerciseProgressionState | null> = {};
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  keys.forEach((key) => {
    const before = previous[key];
    const after = next[key];
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    delta[key] = before === undefined ? null : before;
  });
  return Object.keys(delta).length ? delta : undefined;
}

export function restoreProgressionFromUndoDelta(
  current: Record<string, ExerciseProgressionState>,
  delta: Record<string, ExerciseProgressionState | null>
): Record<string, ExerciseProgressionState> {
  const restored = { ...current };
  Object.entries(delta).forEach(([key, value]) => {
    if (value === null) delete restored[key];
    else restored[key] = value;
  });
  return restored;
}

/** Older records predate separate attempt and completion loads. Their target was the completed load. */
export function attemptedWorkingWeight(result: Pick<ExerciseSessionResult, "targetWeightKg" | "attemptedWeightKg">): number {
  return result.attemptedWeightKg ?? result.targetWeightKg;
}

export function completedWorkingWeight(result: Pick<ExerciseSessionResult, "targetWeightKg" | "completedWeightKg" | "performedLoadKnown">): number {
  if (result.performedLoadKnown === false) return 0; // Unknown contributes no invented measured load, not proof of no work.
  return result.completedWeightKg ?? result.targetWeightKg;
}

export function workingVolumeKg(exercise: Exercise, result: Pick<ExerciseSessionResult, "targetWeightKg" | "completedWeightKg" | "performedLoadKnown">): number {
  if (exercise.loadKind) return 0;
  const workingWeightKg = completedWorkingWeight(result);
  const minimumReps = Number(exercise.targetReps.match(/\d+/)?.[0] || 0);
  if (workingWeightKg <= 0 || minimumReps <= 0 || exercise.type === "cardio" || exercise.muscleGroup === "recovery") return 0;
  return workingWeightKg * exercise.targetSets * minimumReps;
}

export function nextIncompleteExerciseIndex(exercises: Exercise[], completedIds: Set<string>, activeIndex: number): number | undefined {
  const incomplete = exercises
    .map((exercise, index) => ({ exercise, index }))
    .filter(({ exercise }) => !completedIds.has(exercise.id));
  if (!incomplete.length) return undefined;
  return incomplete.find(({ index }) => index > activeIndex)?.index ?? incomplete[0].index;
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
  return equipmentIncrementKg(exercise);
}

function equipmentType(exercise: Exercise): EquipmentType {
  return equipmentTypeForExercise(exercise);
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

function resolveAvailableWeight(exercise: Exercise, weight: number, confirmedWeightKg: number) {
  const max = maxAvailableWeight(exercise);
  if (max !== undefined && max < confirmedWeightKg) {
    return { weight: Number(weight.toFixed(2)), invalidMaximum: true, capped: false };
  }
  const capped = max === undefined ? weight : Math.min(weight, max);
  const loads = inferredAvailableLoadsKg(exercise);
  if (!loads?.length) return { weight: Number(capped.toFixed(2)), invalidMaximum: false, capped: capped < weight };
  const nearest = loads.reduce((best, load) => (Math.abs(load - capped) < Math.abs(best - capped) ? load : best), loads[0]);
  return { weight: Number(nearest.toFixed(2)), invalidMaximum: false, capped: nearest < weight };
}

function clampToAvailableWeight(exercise: Exercise, weight: number, confirmedWeightKg = weight): number {
  return resolveAvailableWeight(exercise, weight, confirmedWeightKg).weight;
}

function previousAvailableWeight(exercise: Exercise, currentWeight: number): number {
  const max = maxAvailableWeight(exercise);
  const loads = inferredAvailableLoadsKg(exercise);
  if (max !== undefined && max < currentWeight) return getNextReachableLoad(currentWeight, exercise, "decrease");
  if (loads?.length) return getNextReachableLoad(currentWeight, exercise, "decrease", loads);
  const explicitIncrement = exercise.progressionRule.incrementKg;
  if (explicitIncrement > 0) return getNextReachableLoad(currentWeight, exercise, "decrease");
  return Number((currentWeight * 0.95).toFixed(2));
}

function reachableProgressionWeight(exercise: Exercise, currentWeight: number, direction: "increase" | "decrease", incrementKg: number, availableLoadsKg?: number[]): number {
  const configuredExercise = incrementKg > 0
    ? { ...exercise, progressionRule: { ...exercise.progressionRule, incrementKg } }
    : exercise;
  const knownLoads = exercise.maximumWeightKg !== undefined && exercise.maximumWeightKg < currentWeight ? undefined : availableLoadsKg;
  return getNextReachableLoad(currentWeight, configuredExercise, direction, knownLoads);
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

/** Only a new instance's exact initialization is configuration, not recorded activity. */
export function isPristineInitialProgression(exercise: Exercise, progress: unknown, seededDeloadDate?: string): boolean {
  if (exercise.historyIdentity !== "instance" || !progress || typeof progress !== "object" || Array.isArray(progress)) return false;
  const initial: Record<string, unknown> = {
    ...initialProgressionState(exercise),
    // Normalization may materialize these optional keys without recording activity.
    lastAttemptDate: undefined,
    lastProgressionDate: undefined,
    lastDeloadDate: undefined,
    deloadUntilDate: undefined
  };
  const candidate = progress as Record<string, unknown>;
  // mergeProgression applies this global compatibility fallback even to unused instances.
  // It is initialization only when every other runtime field also remains pristine.
  if (candidate.lastDeloadDate !== undefined) {
    if (candidate.lastDeloadDate !== seededDeloadDate || !/^\d{4}-\d{2}-\d{2}$/.test(seededDeloadDate || "")) return false;
    const parsed = new Date(`${seededDeloadDate}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== seededDeloadDate) return false;
    initial.lastDeloadDate = seededDeloadDate;
  }
  // Unknown fields, partial legacy records and manual/runtime changes fail closed.
  if (Object.keys(candidate).some((key) => !Object.hasOwn(initial, key))) return false;
  return Object.keys(initial).every((key) => {
    const expected = initial[key];
    const actual = candidate[key];
    if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length && expected.every((value, index) => Object.is(value, actual[index]));
    if (typeof expected === "number" && !Number.isFinite(expected)) return false;
    return Object.is(expected, actual);
  });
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
  history,
  trainingMode = "progressive"
}: {
  exercise: Exercise;
  progress: ExerciseProgressionState;
  status: ResultStatus;
  today: string;
  history: ResultLike[];
  trainingMode?: TrainingMode;
}): { progress: ExerciseProgressionState; nextWeightKg: number; note: string; reason: ProgressionDecisionReason } {
  const normalizedStatus: ResultStatus = status === "done" ? "done" : "failed";
  if (exercise.calibrationRequired) throw new Error("Calibrate the target before recording a result.");
  const currentProgress = normalizeProgressionState(exercise, progress);
  const startingTarget = currentProgress.currentTargetWeightKg;
  const activeDeload = isAutomaticDeloadActive(currentProgress, today);

  let nextProgress: ExerciseProgressionState = activeDeload
    ? { ...currentProgress, currentTargetWeightKg: startingTarget, consecutiveDoneCount: 0, consecutiveFailCount: 0, newlyIncreased: false }
    : { ...currentProgress };
  let note = activeDeload ? `Automatic deload -> ${startingTarget} kg` : `Current target: ${startingTarget} kg`;
  let reason: ProgressionDecisionReason = activeDeload ? "active_deload" : "hold_first_success";

  if (trainingMode === "manual" && isWeightProgressionEligible(exercise)) {
    nextProgress = {
      ...nextProgress,
      lastConfirmedLoadKg: normalizedStatus === "done" ? startingTarget : currentProgress.lastConfirmedLoadKg,
      previousAttemptedLoadKg: startingTarget,
      consecutiveDoneCount: normalizedStatus === "done" ? currentProgress.consecutiveDoneCount + 1 : 0,
      consecutiveFailCount: normalizedStatus === "failed" ? currentProgress.consecutiveFailCount + 1 : 0,
      newlyIncreased: false,
      nextSessionPlan: normalizedStatus === "done" ? "quality" : "retry"
    };
    note = `Manual target retained: ${startingTarget} kg`;
    reason = "manual_mode";
  }

  if (!isWeightProgressionEligible(exercise)) {
    return {
      progress: { ...nextProgress, currentTargetWeightKg: startingTarget },
      nextWeightKg: startingTarget,
      note: normalizedStatus === "done" ? "Completed as prescribed." : "Prescribed target not completed.",
      reason: "not_load_eligible"
    };
  }

  if (trainingMode !== "manual" && !activeDeload) {
    if (normalizedStatus === "done") {
      const doneCount = nextProgress.consecutiveDoneCount + 1;
      const threshold = nextProgress.requiredSuccesses || progressionThreshold(exercise);
      if (doneCount >= threshold) {
        const increment = nextProgress.loadIncrementKg || progressionIncrement(exercise);
        const requestedWeight = reachableProgressionWeight(exercise, startingTarget, "increase", increment, nextProgress.availableLoadsKg);
        const loadResolution = resolveAvailableWeight(exercise, requestedWeight, startingTarget);
        const cappedWeight = loadResolution.weight;
        const tempoProgression = cappedWeight === startingTarget && maxAvailableWeight(exercise) !== undefined && !loadResolution.invalidMaximum;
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
        reason = loadResolution.invalidMaximum
          ? "invalid_explicit_maximum"
          : tempoProgression || loadResolution.capped
            ? "explicit_maximum"
            : "progress_success_threshold";
        note = loadResolution.invalidMaximum
          ? `Configured maximum is below confirmed ${startingTarget} kg; normal progression retained at ${cappedWeight} kg.`
          : tempoProgression
            ? "Maximum available load retained; movement quality progressed."
            : `New load: ${cappedWeight} kg`;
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
        note =
          threshold - doneCount === 1
            ? `Current target confirmed ${doneCount}/${threshold} · One more success -> ${clampToAvailableWeight(
                exercise,
                reachableProgressionWeight(exercise, startingTarget, "increase", nextProgress.loadIncrementKg || progressionIncrement(exercise), nextProgress.availableLoadsKg)
              )} kg`
            : `Current target confirmed ${doneCount}/${threshold}`;
        reason = "hold_first_success";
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
        note = `Not completed - next session ${nextProgress.lastConfirmedLoadKg} kg`;
        reason = "repeat_failed_target";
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
        note = `Not completed - next session ${reducedLoad} kg`;
        reason = "reduce_repeated_failures";
      } else {
        nextProgress = {
          ...nextProgress,
          previousAttemptedLoadKg: startingTarget,
          consecutiveDoneCount: 0,
          consecutiveFailCount: failCount,
          newlyIncreased: false,
          nextSessionPlan: "retry"
        };
        note = `Retry ${startingTarget} kg next session`;
        reason = "repeat_failed_target";
      }
    }
  }

  const projectedHistory: ResultLike[] = [
    ...history,
    { exerciseId: exercise.id, status: normalizedStatus, completedAt: `${today}T12:00:00.000Z` }
  ];
  const exerciseDeloadNeeded = recentExerciseFailureCount(projectedHistory, exercise.id) >= 3;

  if (trainingMode !== "manual" && !activeDeload && exerciseDeloadNeeded) {
    nextProgress = startAutomaticDeload(nextProgress, today, exercise);
    note = `Automatic deload -> ${nextProgress.currentTargetWeightKg} kg`;
    reason = "deload_exercise_failures";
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
        note,
        reason
      }
    ].slice(-20),
    nextSessionPlan: nextPlan(nextProgress, isAutomaticDeloadActive(nextProgress, today))
  };

  return {
    progress: nextProgress,
    nextWeightKg: nextProgress.currentTargetWeightKg,
    note,
    reason
  };
}

export function latestDeloadDate(progress: Record<string, ExerciseProgressionState>): string | undefined {
  return Object.values(progress)
    .map((item) => item.lastDeloadDate)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
}

export function programDeloadReason(
  history: ResultLike[],
  progress: Record<string, ExerciseProgressionState>,
  today = isoDate()
): Extract<ProgressionDecisionReason, "deload_program_failures" | "deload_six_week_decline"> | undefined {
  if (recentProgramFailureCount(history, today) >= programFailDeloadThreshold) return "deload_program_failures";
  const lastDeloadDate = latestDeloadDate(progress);
  return (
    lastDeloadDate &&
      daysBetween(lastDeloadDate, today) >= sixWeeksDays &&
      recentPerformanceDeclining(history)
  ) ? "deload_six_week_decline" : undefined;
}

export function shouldStartProgramDeload(
  history: ResultLike[],
  progress: Record<string, ExerciseProgressionState>,
  today = isoDate()
): boolean {
  return Boolean(programDeloadReason(history, progress, today));
}

export function startAutomaticDeload(
  progress: ExerciseProgressionState,
  today: string,
  exercise: Exercise
): ExerciseProgressionState {
  if (exercise.loadKind || loadMetadataForExercise(exercise)?.incrementVerified === false) return progress;
  const deloadLoad = getReachableReducedLoad(progress.currentTargetWeightKg, deloadedWeight(progress.currentTargetWeightKg), exercise, progress.availableLoadsKg, progress.minimumLoadKg);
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

const genuineStrengthReductionReasons = new Set<ProgressionDecisionReason>([
  "reduce_repeated_failures",
  "deload_exercise_failures",
  "deload_program_failures",
  "deload_six_week_decline"
]);

export function strengthRetentionWarnings(state: Pick<AppState, "sessions">): string[] {
  const watched = ["bench-press", "lat-pulldown", "seated-row", "shoulder-press", "leg-press", "rdl", "incline-db-press"];
  return watched
    .map((exerciseId) => {
      const results = state.sessions
        .flatMap((session) => session.results.map((result) => ({ ...result, date: session.date })))
        .filter((result) => result.exerciseId === exerciseId)
        .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
      if (results.length < 3) return null;
      const recent = results.slice(-3);
      const hardCount = recent.filter((result) => result.status === "failed" || result.status === "tooHard").length;
      const latestReductionHasReason = recent[2].nextWeightKg < recent[0].targetWeightKg &&
        Boolean(recent[2].progressionReason && genuineStrengthReductionReasons.has(recent[2].progressionReason));
      if (hardCount >= 2 || latestReductionHasReason) {
        return `${recent[2].exerciseName}: strength dip signal over recent logs. Check sleep, calories, and recovery before adding volume.`;
      }
      return null;
    })
    .filter((item): item is string => Boolean(item));
}

export function currentWeekNumber(startDate = new Date("2026-05-24"), today = new Date()): number {
  const days = daysBetween(localDateKey(startDate), localDateKey(today));
  return Math.max(1, Math.floor(days / 7) + 1);
}

export function isDeloadWeek(today = new Date()): boolean {
  return currentWeekNumber(new Date("2026-05-24"), today) % 6 === 0;
}

export function daysUntil(targetDate: string, today = new Date()): number {
  const target = new Date(`${targetDate}T12:00:00`);
  const now = new Date(`${localDateKey(today)}T12:00:00`);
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
  shoulders: { min: 8, max: 14, label: "Shoulders" },
  biceps: { min: 6, max: 10, label: "Biceps" },
  triceps: { min: 6, max: 10, label: "Triceps" },
  quads: { min: 10, max: 14, label: "Quads" },
  hamstrings: { min: 8, max: 12, label: "Posterior" },
  glutes: { min: 8, max: 14, label: "Glutes" },
  calves: { min: 8, max: 12, label: "Calves" },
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

const auditedMuscles = Object.keys(weeklyVolumeTargets) as MuscleGroup[];

function emptyVolumeMap(): Record<MuscleGroup, number> {
  return muscleSetTotals({ id: "empty", day: "sunday", title: "", focus: "", exercises: [] });
}

export function localWeekBounds(date = new Date()): { start: string; end: string } {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (local.getDay() + 6) % 7;
  const start = new Date(local);
  start.setDate(local.getDate() - mondayOffset);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: localDateKey(start), end: localDateKey(end) };
}

export function exerciseContributions(exercise: Exercise): Partial<Record<MuscleGroup, number>> {
  const name = exercise.name.toLowerCase();
  const id = exercise.id;
  if (exercise.type === "cardio" || exercise.muscleGroup === "recovery") return {};
  if (id === "superset-arms") return { biceps: 1, triceps: 1 };
  if (name.includes("bench press")) return { chest: 1, triceps: 0.35, shoulders: 0.25 };
  if (name.includes("incline dumbbell press")) return { chest: 1, shoulders: 0.35, triceps: 0.25 };
  if (name.includes("shoulder press")) return { shoulders: 1, triceps: 0.4, chest: 0.15 };
  if (name.includes("fly")) return { chest: 1, shoulders: 0.15 };
  if (name.includes("pulldown")) return { back: 1, biceps: 0.35, shoulders: 0.15 };
  if (name.includes("row")) return { back: 1, biceps: 0.35, shoulders: 0.2 };
  if (name.includes("face pull")) return { shoulders: 1, back: 0.3 };
  if (name.includes("lateral raise")) return { shoulders: 1 };
  if (name.includes("curl")) return { biceps: 1 };
  if (name.includes("triceps") || name.includes("pushdown")) return { triceps: 1 };
  if (name.includes("leg press")) return { quads: 1, glutes: 0.45, hamstrings: 0.15 };
  if (name.includes("romanian deadlift") || id === "rdl" || id === "db-rdl-pump") return { hamstrings: 1, glutes: 0.7, core: 0.15 };
  if (name.includes("leg curl")) return { hamstrings: 1 };
  if (name.includes("split squat") || name.includes("lunge")) return { quads: 1, glutes: 0.6, hamstrings: 0.15 };
  if (name.includes("back extension")) return { hamstrings: 0.7, glutes: 0.6, core: 0.25 };
  if (name.includes("calf")) return { calves: 1 };
  if (name.includes("glute bridge")) return { glutes: 1, hamstrings: 0.25 };
  if (name.includes("crunch") || name.includes("dead bug") || exercise.type === "core") return { core: 1 };
  return { [exercise.muscleGroup]: 1 };
}

function exerciseIndex(templates: WorkoutTemplate[]): Map<string, Exercise> {
  const candidates = new Map<string, Exercise>();
  const ambiguous = new Set<string>();
  templates.forEach((template) => template.exercises.forEach((exercise) => {
    if (ambiguous.has(exercise.id)) return;
    if (candidates.has(exercise.id)) {
      candidates.delete(exercise.id);
      ambiguous.add(exercise.id);
      return;
    }
    candidates.set(exercise.id, exercise);
  }));
  return candidates;
}

function countableCompletedSets(exercise: Exercise, status: ExerciseSessionResult["status"]): number {
  // A Fail means the prescribed target was missed but the exercise was completed at the previous working load.
  if (status !== "done" && status !== "failed") return 0;
  if (exercise.type === "cardio" || exercise.muscleGroup === "recovery") return 0;
  return exercise.targetSets;
}

function roundVolume(value: number): number {
  return Math.round((value + 1e-9) * 10) / 10;
}

function scheduledDateForTemplate(weekStart: string, template: WorkoutTemplate): string {
  const dayOffset: Record<DayKey, number> = { monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6 };
  return addDays(weekStart, dayOffset[template.day]);
}

function remainingScheduledMuscles(state: Pick<AppState, "programmes" | "activeProgrammeId" | "sessions">, weekStart: string, weekEnd: string, today: string) {
  const templates = programmeTemplates(state);
  const remaining = new Set<MuscleGroup>();
  templates.forEach((template) => {
    const scheduledDate = scheduledDateForTemplate(weekStart, template);
    if (scheduledDate < today || scheduledDate > weekEnd) return;
    const existing = state.sessions.find((session) => session.date === scheduledDate && session.templateId === template.id);
    // A recorded session, whether completed or deliberately left incomplete, is no longer future planned volume.
    if (existing) return;
    template.exercises.forEach((exercise) => {
      const contributions = exerciseContributions(exercise);
      auditedMuscles.forEach((muscle) => {
        if ((contributions[muscle] ?? 0) > 0) remaining.add(muscle);
      });
    });
  });
  return remaining;
}

export function volumeAudit(state: Pick<AppState, "programmes" | "activeProgrammeId" | "sessions">, today = new Date()): VolumeAuditItem[] {
  const templates = programmeTemplates(state);
  const historicalTemplates = allProgrammeTemplates(state);
  const { start, end } = localWeekBounds(today);
  const todayKey = isoDate(today);
  const exercises = exerciseIndex(historicalTemplates);
  const plannedDirect = emptyVolumeMap();
  const completedDirect = emptyVolumeMap();
  const completedIndirect = emptyVolumeMap();
  const exposureKeys: Record<MuscleGroup, Set<string>> = Object.fromEntries(
    auditedMuscles.map((muscle) => [muscle, new Set<string>()])
  ) as Record<MuscleGroup, Set<string>>;
  const contributors: Record<MuscleGroup, Set<string>> = Object.fromEntries(
    auditedMuscles.map((muscle) => [muscle, new Set<string>()])
  ) as Record<MuscleGroup, Set<string>>;

  templates.forEach((template) => {
    template.exercises.forEach((exercise) => {
      const contributions = exerciseContributions(exercise);
      auditedMuscles.forEach((muscle) => {
        if (contributions[muscle] === 1) plannedDirect[muscle] += exercise.targetSets;
      });
    });
  });

  state.sessions
    .filter((session) => session.date >= start && session.date <= end)
    .forEach((session) => {
      const sessionMuscles = new Set<MuscleGroup>();
      const uniqueResults = new Map<string, ExerciseSessionResult>();
      session.results.forEach((result) => {
        uniqueResults.set(result.exerciseId, result);
      });
      Array.from(uniqueResults.values()).forEach((result) => {
        const exercise = exercises.get(result.exerciseId);
        if (!exercise) return;
        const sets = countableCompletedSets(exercise, result.status);
        if (!sets) return;
        const contributions = exerciseContributions(exercise);
        auditedMuscles.forEach((muscle) => {
          const contribution = contributions[muscle] ?? 0;
          if (contribution <= 0) return;
          if (contribution === 1) completedDirect[muscle] += sets;
          else completedIndirect[muscle] += sets * contribution;
          sessionMuscles.add(muscle);
          contributors[muscle].add(exercise.name);
        });
      });
      sessionMuscles.forEach((muscle) => exposureKeys[muscle].add(`${session.date}:${session.id}`));
    });

  const recentFailures = state.sessions
    .filter((session) => daysBetween(session.date, isoDate(today)) <= 14)
    .flatMap((session) => session.results.filter((result) => result.status === "failed"));
  const completedLiftingResults = auditedMuscles.reduce((sum, muscle) => sum + completedDirect[muscle], 0);
  const remainingMuscles = remainingScheduledMuscles(state, start, end, todayKey);

  return auditedMuscles.map((muscle) => {
    const target = weeklyVolumeTargets[muscle]!;
    const direct = roundVolume(completedDirect[muscle]);
    const indirect = roundVolume(completedIndirect[muscle]);
    const effective = roundVolume(direct + indirect);
    const failuresForMuscle = recentFailures.some((result) => {
      const exercise = exercises.get(result.exerciseId);
      return exercise ? (exerciseContributions(exercise)[muscle] ?? 0) > 0 : false;
    });
    const status =
      completedLiftingResults === 0
        ? "Insufficient completed data"
        : effective < target.min
          ? remainingMuscles.has(muscle)
            ? "In progress"
            : "Low"
          : effective <= target.max
            ? "On target"
            : failuresForMuscle
              ? "Potentially excessive"
              : "High";
    const interpretation =
      status === "Insufficient completed data"
        ? "Log completed sessions before judging volume."
        : status === "Low"
          ? plannedDirect[muscle] >= target.min
            ? "Planned volume is adequate; completion is the limiter."
            : "Programme volume may be low for this target."
          : status === "In progress"
            ? "Remaining scheduled sessions may still contribute volume this week."
          : status === "On target"
            ? "Completed volume fits the current recomposition target."
            : status === "High"
              ? "Above target; watch recovery before adding more."
              : "High volume plus recent failures suggests recovery pressure.";
    return {
      group: muscle,
      label: target.label,
      plannedDirectSets: plannedDirect[muscle],
      completedDirectSets: direct,
      completedIndirectSets: indirect,
      effectiveSets: effective,
      weeklyFrequency: exposureKeys[muscle].size,
      targetMin: target.min,
      targetMax: target.max,
      target: `${target.min}-${target.max}`,
      status,
      interpretation,
      contributingExercises: Array.from(contributors[muscle]).sort()
    };
  });
}

export function coachReview(state: AppState, consistency: number, today = new Date()): string[] {
  const metrics = (state.bodyMeasurements?.length
    ? state.bodyMeasurements.map((checkIn) => ({ weightKg: checkIn.bodyWeightKg, waistCm: checkIn.waistCm, date: checkIn.date }))
    : state.metrics
  ).sort((a, b) => a.date.localeCompare(b.date));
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
      recommendations.push("Waist trend is flat but consistency is not yet high enough. First priority: complete the programmed sessions.");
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

  const completedSessions = state.sessions.filter((session) => session.completed).length;
  if (completedSessions === 0) {
    recommendations.push("Insufficient completed training data to assess consistency.");
  } else if (consistency < 85) {
    recommendations.push("Training consistency is below target. Complete the next programmed session before changing the programme.");
  }

  const audit = volumeAudit(state, today);
  const insufficient = audit.every((item) => item.status === "Insufficient completed data");
  const low = audit.filter((item) => item.status === "Low").map((item) => item.label);
  if (insufficient) {
    recommendations.push("Insufficient completed data to assess weekly training volume.");
  } else if (low.length) {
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
