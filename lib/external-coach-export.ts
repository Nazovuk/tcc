import { buildAICoachSnapshot } from "@/lib/ai-coach";
import { checkInsAsLegacyMetrics, bodyCheckIns } from "@/lib/body-checkins";
import { AppState } from "@/lib/types";

export interface ExternalCoachExportOptions {
  includeBodyMeasurements: boolean;
  includeWorkoutHistory: boolean;
  includeWeeklyVolumeAudit: boolean;
  includeCheckInNotes: boolean;
  includePhotoInstructions: boolean;
}

export const defaultExternalCoachExportOptions: ExternalCoachExportOptions = {
  includeBodyMeasurements: true,
  includeWorkoutHistory: true,
  includeWeeklyVolumeAudit: true,
  includeCheckInNotes: false,
  includePhotoInstructions: false
};

function displayStatus(status: string): string {
  if (status === "tooEasy") return "Done";
  if (status === "tooHard") return "Fail";
  return status === "done" ? "Done" : "Fail";
}

function fallbackLabel(identifier: string, kind: "workout" | "exercise"): string {
  const readable = identifier.replace(/[-_]+/g, " ").trim();
  if (!readable) return kind === "workout" ? "Unlabelled workout" : "Unlabelled exercise";
  return readable.replace(/\b\w/g, (character) => character.toUpperCase());
}

function exerciseLabel(
  labels: Map<string, string>,
  exerciseId: string,
  storedName?: string
): string {
  if (labels.has(exerciseId)) return labels.get(exerciseId)!;
  if (storedName && storedName.trim() && storedName.trim() !== exerciseId) return storedName.trim();
  return fallbackLabel(exerciseId, "exercise");
}

function labelIndex(state: AppState): { templates: Map<string, string>; exercises: Map<string, string> } {
  const templates = new Map<string, string>();
  const exercises = new Map<string, string>();
  const programmeTemplates = [
    ...(state.programmes || []).flatMap((programme) => programme.templates),
    ...(state.templates || [])
  ];
  programmeTemplates.forEach((template) => {
    if (!templates.has(template.id)) templates.set(template.id, template.title);
    template.exercises.forEach((exercise) => {
      if (!exercises.has(exercise.id)) exercises.set(exercise.id, exercise.name);
    });
  });
  return { templates, exercises };
}

function photoViews(metric: AppState["metrics"][number]): string[] {
  return [
    metric.photoFront ? "front" : "",
    metric.photoSide ? "side" : "",
    metric.photoBack ? "back" : ""
  ].filter(Boolean);
}

export function buildExternalCoachExport(
  state: AppState,
  options: ExternalCoachExportOptions,
  today = new Date()
): string {
  const preferences = {
    ...state.aiCoach.preferences,
    includeBodyMeasurements: options.includeBodyMeasurements,
    includeWorkoutHistory: options.includeWorkoutHistory,
    includeWeeklyVolumeAudit: options.includeWeeklyVolumeAudit,
    includeCheckInNotes: options.includeCheckInNotes,
    includeProgressPhotos: false
  };
  const snapshot = buildAICoachSnapshot(state, preferences, today);
  const labels = labelIndex(state);
  const lines = [
    "# TCC Export for External Coach",
    "",
    "> No AI analysis has occurred inside TCC. This is a user-selected factual summary for review by an external coach or a manually used AI service.",
    "",
    `Report period: ${snapshot.currentPeriod.periodStart} to ${snapshot.currentPeriod.periodEnd}`,
    "",
    "## Goal",
    "",
    `- ${snapshot.goal.description}`,
    `- Target date: ${snapshot.goal.targetDate}`,
    `- Goal waist: ${snapshot.goal.goalWaistCm} cm`
  ];

  if (options.includeBodyMeasurements) {
    lines.push("", "## Check-in measurements", "");
    if (snapshot.checkIns?.length) {
      snapshot.checkIns.slice(-8).forEach((metric) => {
        lines.push(
          `- ${metric.date}: weight ${metric.weightKg ?? "not recorded"} kg; waist ${metric.waistCm ?? "not recorded"} cm; neck ${metric.neckCm ?? "not recorded"} cm; chest ${metric.chestCm ?? "not recorded"} cm; thigh ${metric.thighCm ?? "not recorded"} cm`
        );
      });
      lines.push(
        "",
        `Longer trend: weight ${snapshot.longerTrend.weightChangeKg ?? "insufficient data"} kg; waist ${snapshot.longerTrend.waistChangeCm ?? "insufficient data"} cm across ${snapshot.longerTrend.checkInCount ?? 0} check-ins.`
      );
    } else {
      lines.push("- No selected measurement history.");
    }
  }

  if (options.includeCheckInNotes) {
    lines.push("", "## Check-in notes", "");
    const notes = snapshot.checkIns?.filter((metric) => metric.notes);
    if (notes?.length) notes.slice(-8).forEach((metric) => lines.push(`- ${metric.date}: ${metric.notes}`));
    else lines.push("- No selected notes.");
  }

  if (options.includeWorkoutHistory) {
    lines.push(
      "",
      "## Training summary",
      "",
      `- Current programme week: ${snapshot.currentPeriod.completedWorkouts ?? 0} completed workouts; ${snapshot.currentPeriod.completedExercises ?? 0} Done; ${snapshot.currentPeriod.failedExercises ?? 0} Fail; ${snapshot.currentPeriod.cardioSessions ?? 0} cardio entries.`,
      `- Previous programme week: ${snapshot.previousPeriod.completedWorkouts ?? 0} completed workouts; ${snapshot.previousPeriod.completedExercises ?? 0} Done; ${snapshot.previousPeriod.failedExercises ?? 0} Fail; ${snapshot.previousPeriod.cardioSessions ?? 0} cardio entries.`,
      "",
      "### Recent workouts",
      ""
    );
    if (snapshot.workouts?.length) {
      snapshot.workouts.slice(-12).forEach((session) => {
        const results = session.results
          .map(
            (result) =>
              result.loadKind
                ? `${exerciseLabel(labels.exercises, result.exerciseId, result.exerciseName)}: ${displayStatus(result.status)} · ${result.loadKind}, no quantified external load`
                : `${exerciseLabel(labels.exercises, result.exerciseId, result.exerciseName)}: attempted ${result.attemptedWeightKg} kg, completed ${result.performedLoadKnown === false ? "unknown" : `${result.completedWeightKg} kg`}, ${displayStatus(result.status)}, next ${result.nextWeightKg} kg${result.loadBasis === "including-sled" ? " (including sled)" : ""}`
          )
          .join("; ");
        const templateLabel = labels.templates.get(session.templateId) || fallbackLabel(session.templateId, "workout");
        lines.push(`- ${session.date} (${templateLabel}): ${results || "no results"}`);
      });
    } else {
      lines.push("- No selected workout history.");
    }

    lines.push("", "### Progression and deloads", "");
    if (snapshot.progression?.length) {
      snapshot.progression.forEach((progress) => {
        const progressExerciseLabel = exerciseLabel(labels.exercises, progress.exerciseId);
        lines.push(
          `- ${progressExerciseLabel}: target ${progress.currentTargetWeightKg} kg; confirmed ${progress.lastConfirmedLoadKg} kg; Current Done streak ${progress.consecutiveDoneCount}; Current Fail streak ${progress.consecutiveFailCount}; last progression ${progress.lastProgressionDate || "none"}; last deload ${progress.lastDeloadDate || "none"}`
        );
      });
    } else {
      lines.push("- No progression outcomes recorded.");
    }
  }

  if (options.includeWeeklyVolumeAudit) {
    lines.push("", "## Weekly Volume Audit", "");
    if (snapshot.weeklyVolumeAudit?.length) {
      snapshot.weeklyVolumeAudit.forEach((item) => {
        lines.push(
          `- ${item.label}: ${item.effectiveSets} effective sets (${item.completedDirectSets} completed direct + ${item.completedIndirectSets} indirect-equivalent); ${item.plannedDirectSets} planned direct; target ${item.target}; frequency ${item.weeklyFrequency}x; ${item.status}.`
        );
      });
    } else {
      lines.push("- Weekly Volume Audit excluded or unavailable.");
    }
  }

  if (options.includePhotoInstructions) {
    lines.push(
      "",
      "## Progress photo attachments",
      "",
      "Photos are not embedded in this text export. Attach selected originals separately and compare matching views only: front with front, side with side, and back with back.",
      "Use check-ins with the same location, lighting, camera height, distance, orientation, posture and similar clothing where possible."
    );
    const withPhotos = [...checkInsAsLegacyMetrics(bodyCheckIns(state))]
      .sort((a, b) => a.date.localeCompare(b.date))
      .filter((metric) => photoViews(metric).length);
    if (withPhotos.length) {
      withPhotos.slice(-4).forEach((metric) => {
        lines.push(`- ${metric.date}: ${photoViews(metric).join(", ")} available.`);
      });
    } else {
      lines.push("- No progress photos are currently stored.");
    }
  }

  lines.push(
    "",
    "## Review request",
    "",
    "Please distinguish recorded facts from inference, state missing evidence, prefer the smallest justified change, and do not rewrite the programme without my approval."
  );
  return lines.join("\n");
}
