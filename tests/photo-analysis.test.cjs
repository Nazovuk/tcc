const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("./register-typescript.cjs");

const {
  imagePreparationPlan,
  normalizeMetricPhotoMetadata,
  photoFingerprintDescriptors,
  selectProgressPhotos
} = require("../lib/photo-analysis.ts");
const {
  buildAICoachSnapshot,
  createMockAICoachReport,
  fingerprintCoachInput,
  normalizeAICoachState,
  removePhotoAnalysisFromReport
} = require("../lib/ai-coach.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { initialProgressionState } = require("../lib/training.ts");

const image = (suffix) => `data:image/jpeg;base64,${"a".repeat(40)}${suffix}`;

function metadata(id, date, view, comparable = true) {
  return {
    viewType: view,
    captureDate: date,
    checkInId: id,
    userMarkedComparability: comparable ? "comparable" : "not-comparable",
    lightingConsistency: comparable ? "consistent" : "different",
    postureConsistency: comparable ? "consistent" : "different"
  };
}

function metric(id, date, photoViews, comparable = true) {
  const result = {
    id,
    date,
    weightKg: 88,
    waistCm: 94,
    photoMetadata: {}
  };
  for (const view of photoViews) {
    const key = `photo${view[0].toUpperCase()}${view.slice(1)}`;
    result[key] = image(`${id}-${view}`);
    result.photoMetadata[view] = metadata(id, date, view, comparable);
  }
  return result;
}

function appState(metrics) {
  return {
    schemaVersion: 2,
    templates: workoutTemplates,
    sessions: [],
    metrics,
    settings: defaultSettings,
    exerciseNotes: {},
    deloadDates: [],
    progression: Object.fromEntries(
      workoutTemplates.flatMap((template) =>
        template.exercises.map((exercise) => [exercise.id, initialProgressionState(exercise)])
      )
    ),
    aiCoach: normalizeAICoachState({
      preferences: { includeProgressPhotos: true }
    })
  };
}

{
  const pageSource = fs.readFileSync(path.join(__dirname, "../app/page.tsx"), "utf8");
  assert.match(
    pageSource,
    /useState<MetricDraft>\(\{/,
    "photo comparability draft values must retain their union types before metadata assignment"
  );
}

{
  const previous = metric("previous", "2026-07-20", ["front", "side", "back"]);
  const latest = metric("latest", "2026-07-27", ["front", "side"]);
  const selection = selectProgressPhotos([previous, latest], "previous");
  assert.deepEqual(selection.matchedViews, ["front", "side"]);
  assert.equal(selection.photos.length, 4);
  assert.equal(selection.comparability, "High");
  assert.equal(selection.photos.every((photo) => photo.view !== "back"), true, "unmatched views must be excluded");
  assert.equal(
    selection.photos.filter((photo) => photo.view === "front").map((photo) => photo.role).sort().join(","),
    "comparison,latest"
  );
}

{
  const previous = metric("previous", "2026-07-20", ["back"]);
  const latest = metric("latest", "2026-07-27", ["front"]);
  const selection = selectProgressPhotos([previous, latest], "previous");
  assert.equal(selection.photos.length, 0, "mismatched views must never be compared");
  assert.equal(selection.comparability, "Insufficient");
  assert.match(selection.limitations.join(" "), /no matching/i);
}

{
  const previous = metric("previous", "2026-07-20", ["front"], false);
  const latest = metric("latest", "2026-07-27", ["front"], true);
  const selection = selectProgressPhotos([previous, latest], "previous");
  assert.equal(selection.comparability, "Low");
  assert.equal(selection.photos.every((photo) => photo.comparable === false), true);
}

{
  const baseline = metric("baseline", "2026-06-01", ["front", "side"]);
  const middle = metric("middle", "2026-07-01", ["front", "side"]);
  const latest = metric("latest", "2026-07-27", ["front", "side"]);
  const selection = selectProgressPhotos([baseline, middle, latest], "baseline", "baseline");
  assert.equal(selection.comparisonCheckInId, "baseline");
  assert.equal(selection.photos.some((photo) => photo.checkInId === "middle"), false);
}

{
  const oldMetric = {
    id: "old",
    date: "2026-06-01",
    weightKg: 88,
    waistCm: 94,
    photoFront: image("old")
  };
  const normalized = normalizeMetricPhotoMetadata(oldMetric);
  assert.equal(normalized.photoFront, oldMetric.photoFront, "migration must preserve original photo data");
  assert.equal(normalized.photoMetadata.front.viewType, "front");
  assert.equal(normalized.photoMetadata.front.userMarkedComparability, "unknown");
}

{
  assert.deepEqual(imagePreparationPlan(1600, 1200), {
    width: 768,
    height: 576,
    quality: 0.7,
    mimeType: "image/jpeg"
  });
  assert.deepEqual(imagePreparationPlan(400, 600).width, 400);
}

{
  const metrics = [
    metric("previous", "2026-07-20", ["front", "side"]),
    metric("latest", "2026-07-27", ["front", "side"])
  ];
  const state = appState(metrics);
  const snapshot = buildAICoachSnapshot(state, state.aiCoach.preferences, new Date(2026, 6, 29));
  const selection = selectProgressPhotos(metrics, "previous");
  const fingerprint = fingerprintCoachInput(snapshot, photoFingerprintDescriptors(selection));
  const photos = selection.photos.map(({ dataUrl, checkInId, date, view, role, comparable }) => ({
    dataUrl,
    checkInId,
    date,
    view,
    role,
    comparable
  }));
  const report = createMockAICoachReport(snapshot, fingerprint, "2026-07-29T12:00:00.000Z", photos);
  assert.equal(report.schemaVersion, 4, "the concise coach report keeps photo capture out of the provider report contract");
  assert.equal("photoAssessment" in report, false, "photo analysis remains a separate feature rather than a hidden coach payload");
  assert.equal("bodyFatPercentage" in report, false);

  const removed = removePhotoAnalysisFromReport(report);
  assert.equal(removed, report, "removing legacy photo analysis does not rewrite a V1 executive report");
}

console.log("Photo analysis tests passed.");
