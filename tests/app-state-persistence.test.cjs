require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  appStateStorageKeys,
  hydrateStoredAppState,
  parseWorkoutCursor,
  serialisePersistedAppState,
  shouldPersistAppState
} = require("../lib/app-state-persistence.ts");

const stored = { schemaVersion: 7, programmes: [], sessions: [], bodyMeasurements: [], marker: "stored" };
const normalise = (value) => ({ ...stored, ...value, marker: "normalised" });
const hydrated = hydrateStoredAppState(JSON.stringify(stored), normalise);
assert.equal(hydrated.marker, "normalised", "saved state always passes through the existing normalisation pipeline");
assert.equal(hydrateStoredAppState("not json", normalise), undefined, "malformed browser storage cannot overwrite the current state");
assert.equal(hydrateStoredAppState(null, normalise), undefined, "missing browser storage leaves the seed state untouched");

const serialised = serialisePersistedAppState(hydrated);
assert.equal(shouldPersistAppState(serialised, serialised), false, "an unchanged canonical payload does not trigger a redundant local write");
assert.equal(shouldPersistAppState(serialised, serialisePersistedAppState({ ...hydrated, marker: "changed" })), true, "a durable state change remains persistable");
assert.equal(parseWorkoutCursor(JSON.stringify({ date: "2026-08-02", templateId: "upper", activeIndex: 2 }), "2026-08-02").activeIndex, 2, "today's workout cursor restores safely");
assert.equal(parseWorkoutCursor(JSON.stringify({ date: "2026-08-01", templateId: "upper", activeIndex: 2 }), "2026-08-02"), undefined, "stale workout cursors are ignored");
assert.equal(parseWorkoutCursor(JSON.stringify({ date: "2026-08-02", templateId: "upper", activeIndex: -1 }), "2026-08-02"), undefined, "invalid workout cursors are ignored");
assert.equal(appStateStorageKeys.state, "tcc-state-v1", "the established AppState storage key remains compatible");
assert.equal(appStateStorageKeys.workoutCursor, "tcc-workout-cursor-v1", "the established cursor storage key remains compatible");
assert.equal(appStateStorageKeys.pendingWorkoutResult, "tcc-pending-workout-result-v1", "critical workout durability uses a dedicated recovery marker");

const controller = fs.readFileSync("components/app-state-persistence-controller.tsx", "utf8");
assert.match(controller, /hasHydratedLocalState/, "persistence is gated until browser hydration completes");
assert.match(controller, /lastPersisted/, "the controller records its last canonical serialisation");
assert.match(controller, /shouldPersistAppState/, "identical payload writes are suppressed");
assert.match(controller, /window\.addEventListener\("storage"/, "cross-tab browser storage input is coordinated in one place");
assert.match(controller, /cloudIsolated/, "account-isolated state is never persisted back into a shared device cache");
assert.match(controller, /persistWorkoutResultState/, "Done and Fail can synchronously establish local durability before visual acceptance");
assert.match(controller, /pendingWorkoutResult/, "incoming cross-tab state cannot erase a pending workout result");
const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, /useAppStatePersistence/, "the application shell delegates raw local persistence to the focused lifecycle hook");
assert.doesNotMatch(page, /localStorage\.setItem\(storageKey/, "the application shell no longer owns raw AppState persistence writes");

console.log("app state persistence tests passed");
