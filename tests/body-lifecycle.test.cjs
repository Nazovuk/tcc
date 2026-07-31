require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { defaultAICoachState } = require("../lib/ai-coach.ts");
const { initialProgressionState } = require("../lib/training.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { hydrateCloudState, prepareCloudImport } = require("../lib/cloud-sync.ts");

const progression = Object.fromEntries(workoutTemplates.flatMap((template) => template.exercises).map((exercise) => [exercise.id, initialProgressionState(exercise)]));
const state = {
  templates: workoutTemplates,
  sessions: [],
  metrics: [{ id: "body-1", date: "2026-07-29", updatedAt: "2026-07-29T10:00:00.000Z", weightKg: 80, waistCm: 90, neckCm: 40, chestCm: 100, thighCm: 58, notes: "Durable note", photoMetadata: { front: { viewType: "front", captureDate: "2026-07-29", checkInId: "body-1", userMarkedComparability: "comparable" } } }],
  tombstones: [],
  settings: defaultSettings,
  exerciseNotes: {},
  deloadDates: [],
  progression,
  aiCoach: defaultAICoachState,
  backup: {}
};

const prepared = prepareCloudImport(state, "00000000-0000-4000-a000-000000000001", "Europe/London");
assert.equal(prepared.measurements[0].client_id, "body-1", "same-date edits retain the stable body record identity");
assert.equal(prepared.measurements[0].neck_cm, 40, "optional neck value round-trips");
assert.equal(prepared.measurements[0].photo_metadata.front.viewType, "front", "safe photo metadata round-trips without a photo file");

const deletedSnapshot = { ...prepared, state: prepared.cloudState, tombstones: [{ id: "tombstone-1", user_id: "00000000-0000-4000-a000-000000000001", entity_type: "body_measurement", client_entity_id: "body-1", deleted_at: "2026-07-30T10:00:00.000Z" }] };
assert.equal(hydrateCloudState(state, deletedSnapshot).bodyMeasurements.length, 0, "tombstones are applied before measurements hydrate");

const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, /kind: "saved" \| "updated" \| "merged" \| "unchanged"/, "check-in messaging records the actual save outcome");
assert.match(page, /Check-in updated for/, "ordinary same-record edits report updated");
assert.match(page, /same-date records were merged/, "duplicate messaging includes the actual merged count");
assert.match(page, /Check-in for .* is unchanged/, "unchanged repeat submission is distinguished");
assert.match(page, /Check-in deleted for/, "local deletion immediately reports a visible success message");
assert.match(page, /<form ref=\{checkInFormRef\} onSubmit=\{submitMetric\} noValidate>/, "historical edit has one explicit form submission owner");
assert.match(page, /<button type="submit" disabled=\{submitting\}/, "Update Check-In submits through the form exactly once while guarded");
assert.match(page, /Enter a valid date, weight, and waist measurement/, "invalid historical edits show a visible validation error");
assert.match(page, /bodySubmitDiagnostic\("submit-entered"/, "submit entry is diagnosable without body values");
assert.match(page, /onPointerDown=\{\(\) => bodyEditDiagnostic\("pointer-received", metric\.id\)\}/, "history edit records pointer delivery behind the debug flag");
assert.match(page, /bodyEditDiagnostic\("react-click-received", metric\.id\)/, "history edit records React click delivery behind the debug flag");
assert.match(page, /setEditingMetricId\(metric\.id\)/, "history edit enters a distinct edit state before hydrating the draft");
assert.match(page, /checkInFormRef\.current\?\.scrollIntoView/, "history edit brings the existing form into view");
assert.match(page, /dateControl\?\.focus\(\{ preventScroll: true \}\)/, "history edit moves keyboard focus into the hydrated form");
assert.match(page, /Editing this historical check-in/, "history edit has visible state feedback instead of a silent draft-only update");
assert.match(page, /tombstones: \[\.\.\./, "delete immediately creates a durable local tombstone");
assert.match(page, /window\.confirm\(`Delete the body check-in/, "delete requires explicit date-specific confirmation");

const cloud = fs.readFileSync("lib/cloud-sync.ts", "utf8");
assert.match(cloud, /tcc_tombstones/, "sync writes and reads the existing tombstone table");
assert.match(cloud, /deletedIds\.has\(metric\.client_id\)/, "remote tombstones block stale body upserts");
assert.match(cloud, /cloudRevisionAtEditStart/, "an edit compares the cloud revision observed when it opened, not device clock time");
assert.match(cloud, /cloudTombstones/, "hydration filters tombstoned records");
assert.doesNotMatch(cloud, /Google Health|fitness\.activity|fitness\.body/i, "body lifecycle work introduces no health integration");

const controller = fs.readFileSync("components/cloud-sync-controller.tsx", "utf8");
assert.match(controller, /hydrateWithoutQueue/, "cloud hydration updates the local fingerprint baseline before React state");
assert.match(controller, /entityType: "tombstone"/, "body deletion gets a deterministic tombstone queue mutation");
assert.match(controller, /tombstones: state\.tombstones \|\| \[\]/, "hydration state participates in the fingerprint without being re-enqueued");

console.log("body lifecycle tests passed");
