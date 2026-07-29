export type DayKey = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "core"
  | "cardio"
  | "recovery";

export type ExerciseType = "compound" | "isolation" | "cardio" | "core";
export type ResultStatus = "done" | "failed";
export type LegacyResultStatus = "tooEasy" | "tooHard";
export type ProgressionMode = "load" | "repetition-first" | "bodyweight" | "none";
export type EquipmentType =
  | "barbell"
  | "barbell-lower"
  | "dumbbell-pair"
  | "cable-stack"
  | "plate-loaded-machine"
  | "selectorised-machine"
  | "bodyweight"
  | "assisted-bodyweight"
  | "cardio"
  | "mobility";
export type NextSessionPlan = "repeat" | "increase" | "retry" | "deload" | "quality";

export interface ExerciseAlternative {
  id: string;
  name: string;
  note: string;
}

export interface ProgressionRule {
  kind: "double-progression" | "reps-first" | "cardio";
  incrementKg: number;
  aggressiveIncrementKg?: number;
  topRepTarget?: number;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  type: ExerciseType;
  targetWeightKg: number;
  targetSets: number;
  targetReps: string;
  targetRir: number;
  restSeconds: number;
  durationMinutes: number;
  met: number;
  note: string;
  alternatives: ExerciseAlternative[];
  progressionRule: ProgressionRule;
}

export interface WorkoutTemplate {
  id: string;
  day: DayKey;
  title: string;
  focus: string;
  optional?: boolean;
  exercises: Exercise[];
}

export interface ScheduledWorkout {
  date: string;
  templateId?: string;
  title: string;
  isRestDay: boolean;
}

export interface ExerciseSessionResult {
  exerciseId: string;
  exerciseName: string;
  status: ResultStatus | LegacyResultStatus;
  selectedAlternative?: string;
  completedAt: string;
  targetWeightKg: number;
  nextWeightKg: number;
  calories: number;
  progressionNote?: string;
  previousProgression?: ExerciseProgressionState;
  previousProgressionSnapshot?: Record<string, ExerciseProgressionState>;
}

export interface WorkoutSession {
  id: string;
  templateId: string;
  date: string;
  readiness: {
    sleep: "good" | "average" | "poor";
    energy: "high" | "normal" | "low";
    jointPain: boolean;
  };
  results: ExerciseSessionResult[];
  completed: boolean;
}

export interface BodyMetric {
  id: string;
  date: string;
  weightKg: number;
  waistCm: number;
  neckCm?: number;
  chestCm?: number;
  thighCm?: number;
  notes?: string;
  photoFront?: string;
  photoSide?: string;
  photoBack?: string;
}

export interface WeeklyReport {
  weekStart: string;
  completedWorkouts: number;
  completedCardio: number;
  estimatedWorkoutCalories: number;
  estimatedCardioCalories: number;
  muscleSets: Record<MuscleGroup, number>;
}

export type VolumeAuditStatus = "Low" | "On target" | "High" | "Potentially excessive" | "Insufficient completed data";

export interface VolumeAuditItem {
  group: MuscleGroup;
  label: string;
  plannedDirectSets: number;
  completedDirectSets: number;
  completedIndirectSets: number;
  effectiveSets: number;
  weeklyFrequency: number;
  targetMin: number;
  targetMax: number;
  target: string;
  status: VolumeAuditStatus;
  interpretation: string;
  contributingExercises: string[];
}

export interface AppSettings {
  bodyweightKg: number;
  heightCm: number;
  targetDate: string;
  goalWaistMinCm: number;
  goalWaistMaxCm: number;
  showCalories: boolean;
  treadmillIncline: number;
  legPressIncrementKg: number;
}

export interface ExerciseProgressionState {
  consecutiveDoneCount: number;
  consecutiveFailCount: number;
  lastProgressionDate?: string;
  lastDeloadDate?: string;
  currentTargetWeightKg: number;
  lastConfirmedLoadKg: number;
  previousAttemptedLoadKg?: number;
  requiredSuccesses: number;
  loadIncrementKg: number;
  progressionMode: ProgressionMode;
  equipmentType: EquipmentType;
  minimumLoadKg: number;
  maximumLoadKg?: number;
  availableLoadsKg?: number[];
  lastAttemptDate?: string;
  outcomeHistory: ExerciseProgressionOutcome[];
  newlyIncreased: boolean;
  nextSessionPlan: NextSessionPlan;
  deloadUntilDate?: string;
  tempoProgressionCount?: number;
}

export interface ExerciseProgressionOutcome {
  date: string;
  status: ResultStatus;
  attemptedLoadKg: number;
  nextLoadKg: number;
  note: string;
}

export interface AppState {
  templates: WorkoutTemplate[];
  sessions: WorkoutSession[];
  metrics: BodyMetric[];
  settings: AppSettings;
  exerciseNotes: Record<string, string>;
  deloadDates: string[];
  progression: Record<string, ExerciseProgressionState>;
  lastBackupAt?: string;
}
