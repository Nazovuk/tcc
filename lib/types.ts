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
export type TrainingMode = "progressive" | "manual";
export type EquipmentType =
  | "barbell"
  | "barbell-lower"
  | "dumbbell-pair"
  | "cable-stack"
  | "plate-loaded-machine"
  | "selectorised-machine"
  | "smith-machine"
  | "fixed-weight"
  | "bodyweight"
  | "assisted-bodyweight"
  | "cardio"
  | "mobility";
export type LoadIncrementMode = "whole-load" | "per-side" | "per-dumbbell" | "per-loading-point";
export type NextSessionPlan = "repeat" | "increase" | "retry" | "deload" | "quality";
export type ProgressionDecisionReason =
  | "hold_first_success"
  | "progress_success_threshold"
  | "explicit_maximum"
  | "invalid_explicit_maximum"
  | "repeat_failed_target"
  | "reduce_repeated_failures"
  | "deload_exercise_failures"
  | "deload_program_failures"
  | "deload_six_week_decline"
  | "active_deload"
  | "not_load_eligible"
  | "manual_mode";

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

/** Internal equipment facts used to turn progression decisions into reachable loads. */
export interface ExerciseLoadMetadata {
  /** Omission retains historical plate-only semantics. No implicit conversion. */
  loadBasis?: "external-plates" | "including-sled";
  /** Explicit false holds automatic changes until physical steps are known. */
  incrementVerified?: boolean;
  equipmentType?: EquipmentType;
  displayedLoad?: "total" | "per-dumbbell" | "stack";
  loadProgressionApplicable?: boolean;
  availableLoadsKg?: number[];
  smallestIncrementKg?: number;
  incrementMode?: LoadIncrementMode;
  symmetricLoadingPoints?: number;
}

export interface Exercise {
  /** Explicit timed target; legacy durationMinutes remains an energy-estimate input. */
  prescriptionKind?: "duration";
  targetDurationMinutes?: number;
  /** Date-only boundary for an addition; earlier workouts retain their previous exercise set. */
  effectiveFromDate?: string;
  /** Inclusive last workout date; later sessions no longer expect this movement. */
  effectiveUntilDate?: string;
  historyIdentity?: "instance";
  loadKind?: "bodyweight" | "mobility" | "band";
  calibrationRequired?: boolean;
  referenceWeightKg?: number;
  requiredEquipment?: EquipmentId[];
  id: string;
  /** Built-in movement reference; never a workout-history or progression identity. */
  catalogueId?: string;
  name: string;
  muscleGroup: MuscleGroup;
  type: ExerciseType;
  targetWeightKg: number;
  /** Optional authored equipment ceiling. Omit when the available machine load is not known. */
  maximumWeightKg?: number;
  equipmentProfileId?: string;
  loadMetadata?: ExerciseLoadMetadata;
  targetSets: number;
  targetReps: string;
  targetRir: number;
  restSeconds: number;
  durationMinutes: number;
  met: number;
  note: string;
  alternatives: ExerciseAlternative[];
  /**
   * Explicitly controls automatic load changes. Older saved exercises may omit
   * this field and are normalised using their established configuration.
   */
  loadProgression?: boolean;
  progressionRule: ProgressionRule;
}

export type WeightUnit = "kg" | "lb";
export type MeasurementUnit = "cm" | "in";
export type PrimaryGoal = "fat_loss" | "muscle_gain" | "strength" | "general_fitness" | "body_recomposition";
export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type ProfileSex = "female" | "male" | "intersex" | "prefer_not_to_say";
export interface UserProfile { id: string; displayName?: string; dateOfBirth?: string; sex?: ProfileSex; heightCm?: number; primaryGoal?: PrimaryGoal; experienceLevel?: ExperienceLevel; avatarDataUrl?: string; preferredWeightUnit: WeightUnit; preferredMeasurementUnit: MeasurementUnit; setupComplete: boolean; createdAt: string; updatedAt: string; }
export const equipmentCatalogue = [{ id: "barbell", label: "Barbell" }, { id: "weight-plates", label: "Weight Plates" }, { id: "squat-rack", label: "Squat Rack" }, { id: "bench", label: "Bench" }, { id: "dumbbells", label: "Dumbbells" }, { id: "cable-machine", label: "Cable Machine" }, { id: "selectorised-machine", label: "Selectorised Machine" }, { id: "plate-loaded-machine", label: "Plate-Loaded Machine" }, { id: "smith-machine", label: "Smith Machine" }, { id: "pull-up-bar", label: "Pull-Up Bar" }, { id: "resistance-bands", label: "Resistance Bands" }, { id: "treadmill", label: "Treadmill" }, { id: "exercise-mat", label: "Exercise Mat" }, { id: "bodyweight", label: "Bodyweight" }] as const;
export type EquipmentId = (typeof equipmentCatalogue)[number]["id"];
export interface EquipmentConstraints { dumbbellQuantity?: number; dumbbellPairAvailable?: boolean; maxDumbbellWeightKg?: number; maxCombinedDumbbellLoadKg?: number; maxBarbellLoadKg?: number; totalPlateWeightKg?: number; availableLoadsKg?: number[]; smallestPlateKg?: number; symmetricLoadingPoints?: number; adjustableBench?: boolean; resistanceBandsAvailable?: boolean; notes?: string; }
export interface EquipmentProfile { id: string; name: string; description?: string; active: boolean; availableEquipment: EquipmentId[]; constraints: EquipmentConstraints; createdAt: string; updatedAt: string; }
export interface InitialAssessment { id: string; bodyWeightKg: number; waistCm: number; chestCm?: number; hipCm?: number; leftUpperArmCm?: number; rightUpperArmCm?: number; leftThighCm?: number; rightThighCm?: number; bodyFatPct?: number; measurementDate?: string; measurementDateNeedsConfirmation?: boolean; assessmentCompletedAt?: string; createdAt: string; updatedAt: string; }
export interface BodyGoal { targetWeightKg: number | null; targetWaistCm: number | null; targetBodyFatPercent: number | null; targetDate: string | null; updatedAt: string; }
/** The one durable, dated check-in record used by Body, Progress, cloud sync and exports. */
export interface BodyMeasurement {
  id: string;
  date: string;
  bodyWeightKg: number;
  waistCm: number;
  neckCm?: number;
  chestCm?: number;
  hipCm?: number;
  leftUpperArmCm?: number;
  rightUpperArmCm?: number;
  leftThighCm?: number;
  rightThighCm?: number;
  bodyFatPct?: number;
  notes?: string;
  photoFront?: string;
  photoSide?: string;
  photoBack?: string;
  photoMetadata?: Partial<Record<ProgressPhotoView, ProgressPhotoMetadata>>;
  /** Private-storage metadata only. Image bytes and signed URLs never belong in AppState. */
  visualPhotos?: Partial<Record<ProgressPhotoView, VisualCheckInPhoto>>;
  visualComparison?: VisualComparisonMetadata;
  createdAt: string;
  updatedAt?: string;
  cloudUpdatedAt?: string;
}

export interface WorkoutTemplate {
  id: string;
  day: DayKey;
  title: string;
  focus: string;
  optional?: boolean;
  /** Optional day-specific environment; unset days inherit the programme default. */
  equipmentProfileId?: string;
  exercises: Exercise[];
}

export interface WorkoutReschedule {
  id: string;
  programmeId: string;
  sourceDate: string;
  sourceTemplateId: string;
  targetDate: string;
}

/**
 * The durable owner of a programme's scheduled workout templates.
 * Template and exercise IDs intentionally remain stable across programme versions
 * because historical sessions and progression records refer to them directly.
 */
export interface Programme {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  startDate?: string;
  durationWeeks?: number;
  endDate?: string;
  /** New programmes own their authored period; older records retain the legacy goal boundary. */
  periodPolicy?: "authored";
  equipmentProfileId?: string;
  /** Programme-level policy for automatic target-load decisions. */
  trainingMode?: TrainingMode;
  archived: boolean;
  version: number;
  templates: WorkoutTemplate[];
}

export interface ScheduledWorkout {
  date: string;
  templateId?: string;
  title: string;
  isRestDay: boolean;
}

export interface ExerciseSessionResult {
  prescriptionKind?: "duration";
  /** Prescribed target, not a measured or inferred performed duration. */
  targetDurationMinutes?: number;
  performedLoadKnown?: boolean;
  /** Non-load numeric compatibility fields are sentinels, never measured kilograms. */
  loadKind?: Exercise["loadKind"];
  loadBasis?: ExerciseLoadMetadata["loadBasis"];
  exerciseId: string;
  /** Retained when a legacy identifier is migrated to the current programme ID. */
  legacyExerciseId?: string;
  exerciseName: string;
  status: ResultStatus | LegacyResultStatus;
  selectedAlternative?: string;
  completedAt: string;
  /** Historical compatibility field: this is the prescribed/attempted load. */
  targetWeightKg: number;
  /** The prescribed load attempted for this session. */
  attemptedWeightKg?: number;
  /** The load used to complete the prescribed work; this is the workload source of truth. */
  completedWeightKg?: number;
  nextWeightKg: number;
  calories: number;
  progressionNote?: string;
  progressionReason?: ProgressionDecisionReason;
  previousProgression?: ExerciseProgressionState;
  previousProgressionSnapshot?: Record<string, ExerciseProgressionState>;
  /** Sparse undo metadata for progression keys changed by this result. */
  previousProgressionDelta?: Record<string, ExerciseProgressionState | null>;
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
  /** Client-authored revision timestamp for deterministic cross-device body-record updates. */
  updatedAt?: string;
  /** Server revision observed when this body record was last hydrated. */
  cloudUpdatedAt?: string;
  weightKg: number;
  waistCm: number;
  neckCm?: number;
  chestCm?: number;
  thighCm?: number;
  notes?: string;
  photoFront?: string;
  photoSide?: string;
  photoBack?: string;
  photoMetadata?: Partial<Record<ProgressPhotoView, ProgressPhotoMetadata>>;
}

export interface TccTombstone {
  id: string;
  entityType: "body_measurement";
  clientEntityId: string;
  deletedAt: string;
}

export type ProgressPhotoView = "front" | "side" | "back";
export type PhotoConsistency = "unknown" | "consistent" | "different";
export type PhotoComparabilityMark = "unknown" | "comparable" | "not-comparable";

export type VisualPhotoMimeType = "image/jpeg" | "image/png" | "image/webp";
export type VisualPhotoPose = "relaxed" | "flexed" | "unknown";
export type VisualPhotoLighting = "front-lit" | "side-lit" | "mixed" | "unknown";
export type VisualPhotoCameraHeight = "low" | "mid" | "high" | "unknown";
export type VisualPhotoDistance = "close" | "standard" | "far" | "unknown";
export type VisualPhotoFraming = "full-body" | "upper-body" | "partial" | "unknown";

export interface VisualCheckInPhoto {
  view: ProgressPhotoView;
  storagePath: string;
  capturedAt: string;
  width: number | null;
  height: number | null;
  fileSizeBytes: number | null;
  mimeType: VisualPhotoMimeType;
  pose: VisualPhotoPose;
  lighting: VisualPhotoLighting;
  cameraHeight: VisualPhotoCameraHeight;
  distance: VisualPhotoDistance;
  framing: VisualPhotoFraming;
}

export interface VisualComparisonMetadata {
  poseComparable: boolean | null;
  lightingComparable: boolean | null;
  framingComparable: boolean | null;
  clothingComparable: boolean | null;
  notes: string | null;
}

export interface ProgressPhotoMetadata {
  viewType: ProgressPhotoView;
  captureDate: string;
  checkInId: string;
  userMarkedComparability: PhotoComparabilityMark;
  lightingConsistency?: PhotoConsistency;
  postureConsistency?: PhotoConsistency;
}

export type AICoachOverallStatus =
  | "Good progress"
  | "Slow progress"
  | "Stalled"
  | "Possible recovery issue"
  | "Insufficient data";

export type AICoachConfidence = "Low" | "Moderate" | "High";
export type AICoachPriority = "Low" | "Medium" | "High";

export type AICoachEvidenceCategory = "training" | "recovery" | "body" | "adherence" | "measurement-quality" | "safety" | "programme";
export type AICoachSignalSeverity = "critical" | "high" | "medium" | "low" | "informational";

/**
 * A stable, non-sensitive pointer into the consented evidence package. Report
 * prose may only cite these IDs; the model never invents a source identifier.
 */
export interface AICoachEvidenceReference {
  id: string;
  category: AICoachEvidenceCategory;
  label: string;
  source: string;
  date?: string;
}

/** Deterministic coaching interpretation calculated by TCC before any AI call. */
export interface AICoachSignal {
  id: string;
  category: AICoachEvidenceCategory;
  severity: AICoachSignalSeverity;
  confidence: AICoachConfidence;
  summary: string;
  evidenceIds: string[];
  provenance: string;
}

export interface AICoachEvidenceCoverage {
  availableCategories: AICoachEvidenceCategory[];
  excludedCategories: AICoachEvidenceCategory[];
  missingCategories: AICoachEvidenceCategory[];
  observationCount: number;
  latestObservationDate?: string;
}

export interface AICoachEvidence {
  /** Required by v3 reports. Omitted only by reports retained from schema v2. */
  id?: string;
  kind: "Observed fact" | "Calculated TCC metric" | "Inference" | "Missing evidence";
  statement: string;
  source: string;
  evidenceIds?: string[];
  signalIds?: string[];
}

export interface AICoachRecommendation {
  /** v3 fields keep recommendations explainable and safe to render deterministically. */
  category?: AICoachEvidenceCategory;
  title?: string;
  action?: string;
  recommendation: string;
  reason: string;
  evidenceUsed: string[];
  evidenceIds?: string[];
  signalIds?: string[];
  priority: AICoachPriority;
  timeHorizon?: "today" | "this-week" | "next-review";
  confidence?: AICoachConfidence;
  requiresProfessionalReview?: boolean;
  programmeChangeSuggested?: boolean;
  /** Always false in TCC Sprint B1: the coach never mutates the programme. */
  programmeChangeApplied?: false;
  requiresUserConfirmation: boolean;
  reviewOn: string;
}

export interface AICoachFinding {
  id: string;
  category: AICoachEvidenceCategory;
  title: string;
  statement: string;
  confidence: AICoachConfidence;
  evidenceIds: string[];
  signalIds: string[];
}

export interface AICoachPhotoUsed {
  checkInId: string;
  date: string;
  view: "front" | "side" | "back";
  role: "latest" | "comparison";
}

export interface AICoachPhotoAssessment {
  included: boolean;
  comparability: "Not assessed" | "Low" | "Moderate" | "High";
  observations: string[];
  limitations: string[];
  relationshipToMeasurements: string;
  photosUsed: AICoachPhotoUsed[];
}

/** The compact, provider-produced finding used by the V1 executive briefing. */
export interface AICoachV1Finding {
  title: string;
  statement: string;
  evidenceIds: string[];
  signalIds: string[];
}

/** The coach can suggest actions but can never apply a programme change. */
export interface AICoachPriorityAction {
  priority: AICoachPriority;
  action: string;
  reason: string;
  evidenceIds: string[];
  signalIds: string[];
  programmeChangeApplied: false;
}

export interface AICoachReport {
  id: string;
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  overallStatus: AICoachOverallStatus;
  confidence: AICoachConfidence;
  /** Schema v4 executive briefing fields. */
  executiveSummary?: string;
  findings?: AICoachV1Finding[];
  priorityActions?: AICoachPriorityAction[];
  dataCoverage?: string[];
  limitations?: string[];
  /**
   * Legacy schema v2/v3 fields remain optional only so existing report
   * history remains readable. New provider output must not include them.
   */
  summary?: string;
  evidence?: AICoachEvidence[];
  progressAssessment?: string;
  trainingAssessment?: string;
  volumeAssessment?: string;
  bodyAssessment?: string;
  photoAssessment?: AICoachPhotoAssessment;
  recoveryLimitations?: string[];
  recommendations?: AICoachRecommendation[];
  keepUnchanged?: string[];
  missingData?: string[];
  safetyNotes?: string[];
  inputFingerprint: string;
  isMock: boolean;
  /** Schema v3 intelligence fields. Schema v2 reports remain readable. */
  headline?: string;
  evidenceCoverage?: AICoachEvidenceCoverage;
  keyFindings?: AICoachFinding[];
  adherenceAssessment?: string;
  dataQuality?: string;
  safetyFlags?: string[];
  nextReviewTrigger?: string;
  provider?: "gemini" | "openai";
  model?: string;
  promptId?: string;
  promptVersion?: number;
  schemaVersion?: number;
  /** Indicates whether TCC rendered validated provider content or a deterministic safe fallback. */
  reportOrigin?: "provider" | "fallback";
}

export interface AICoachPreferences {
  enabled: boolean;
  provider?: "gemini" | "openai";
  providerMode?: "managed" | "byok";
  providerModel?: string;
  visualProgressModel?: string;
  aiCoachModel?: string;
  /** Separate opt-in for the Visual Progress photo-analysis flow. */
  visualProgressAIEnabled?: boolean;
  includeBodyMeasurements: boolean;
  includeWorkoutHistory: boolean;
  includeWeeklyVolumeAudit: boolean;
  includeCheckInNotes: boolean;
  includeProgressPhotos: boolean;
  retainAnalysisHistory: boolean;
  consentAcceptedAt?: string;
}

export interface AICoachProviderState {
  configured: boolean;
  providerLabel: string;
  mockMode: boolean;
  lastCheckedAt?: string;
}

export interface AICoachState {
  preferences: AICoachPreferences;
  provider: AICoachProviderState;
  reports: AICoachReport[];
  /** Local cache metadata proving which report identities exist in canonical server history. */
  persistedReportIds: string[];
}

export interface WeeklyReport {
  weekStart: string;
  completedWorkouts: number;
  completedCardio: number;
  estimatedWorkoutCalories: number;
  estimatedCardioCalories: number;
  muscleSets: Record<MuscleGroup, number>;
}

export type VolumeAuditStatus = "Low" | "In progress" | "On target" | "High" | "Potentially excessive" | "Insufficient completed data";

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
  photoGuidanceDismissed?: boolean;
  keepScreenAwake?: boolean;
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
  reason?: ProgressionDecisionReason;
}

export interface AppState {
  schemaVersion?: number;
  programmes: Programme[];
  activeProgrammeId?: string;
  workoutReschedules: WorkoutReschedule[];
  /**
   * Legacy import-only shape. State migration moves this into programmes and
   * application code must resolve templates through the active programme.
   */
  templates?: WorkoutTemplate[];
  sessions: WorkoutSession[];
  metrics: BodyMetric[];
  tombstones?: TccTombstone[];
  settings: AppSettings;
  userProfile?: UserProfile;
  equipmentProfiles?: EquipmentProfile[];
  initialAssessment?: InitialAssessment;
  bodyGoal?: BodyGoal;
  bodyMeasurements?: BodyMeasurement[];
  visualProgress?: { baselineCheckInId: string | null };
  exerciseNotes: Record<string, string>;
  deloadDates: string[];
  progression: Record<string, ExerciseProgressionState>;
  aiCoach: AICoachState;
  lastBackupAt?: string;
  backup?: BackupState;
  doneHelpDismissed?: boolean;
  doneSuccessCount?: number;
}

export interface BackupState {
  lastExportAt?: string;
  lastMeaningfulChangeAt?: string;
  reminderSnoozedUntil?: string;
}
