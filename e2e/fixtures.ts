import type { Page } from "@playwright/test";
import type { AppState } from "@/lib/types";

export const appStateStorageKey = "tcc-state-v1";
export const syntheticSupabaseAuthStorageKey = "sb-synthetic-auth-token";
export const syntheticSupabaseSession = {
  access_token: "synthetic-access-token",
  refresh_token: "synthetic-refresh-token",
  expires_in: 3600,
  expires_at: 4102444800,
  token_type: "bearer",
  user: {
    id: "synthetic-account-user",
    aud: "authenticated",
    role: "authenticated",
    email: "qa-account@example.test",
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: { full_name: "Synthetic Account", avatar_url: "https://invalid-avatar.example/avatar.png" },
    created_at: "2026-08-01T00:00:00.000Z",
    updated_at: "2026-08-01T00:00:00.000Z"
  }
};
export function syntheticSupabaseAuthCookieValueFor(avatarUrl?: string) {
  const session = JSON.parse(JSON.stringify(syntheticSupabaseSession)) as { user: { user_metadata: { full_name: string; avatar_url?: string } } };
  if (avatarUrl) session.user.user_metadata.avatar_url = avatarUrl;
  else delete session.user.user_metadata.avatar_url;
  return `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}
export const syntheticSupabaseAuthCookieValue = syntheticSupabaseAuthCookieValueFor("https://invalid-avatar.example/avatar.png");
export const localTccAvatarDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const exercise = {
  id: "e2e-bench-press",
  name: "Bench Press",
  muscleGroup: "chest",
  type: "compound",
  targetWeightKg: 70,
  targetSets: 3,
  targetReps: "6-8",
  targetRir: 2,
  restSeconds: 120,
  durationMinutes: 8,
  met: 5,
  note: "Synthetic browser-test exercise.",
  alternatives: [],
  loadProgression: true,
  progressionRule: { kind: "double-progression", incrementKg: 2.5 }
};

const templates = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => ({
  id: `e2e-${day}`,
  day,
  title: `${day.slice(0, 1).toUpperCase()}${day.slice(1)} Strength`,
  focus: "Synthetic browser-test programme",
  exercises: [{ ...exercise, id: `${exercise.id}-${day}` }]
}));

export const establishedState = {
  schemaVersion: 7,
  templates,
  sessions: [
    {
      id: "e2e-session-one",
      templateId: "e2e-monday",
      date: "2026-07-27",
      readiness: { sleep: "good", energy: "normal", jointPain: false },
      completed: true,
      results: [{
        exerciseId: "e2e-bench-press-monday",
        exerciseName: "Bench Press",
        status: "done",
        completedAt: "2026-07-27T08:00:00.000Z",
        targetWeightKg: 70,
        attemptedWeightKg: 70,
        completedWeightKg: 70,
        nextWeightKg: 72.5,
        calories: 120
      }]
    }
  ],
  metrics: [],
  bodyMeasurements: [
    { id: "check-in-one", date: "2026-06-01", bodyWeightKg: 90, waistCm: 95, bodyFatPct: 24, createdAt: "2026-06-01T08:00:00.000Z", updatedAt: "2026-06-01T08:00:00.000Z" },
    { id: "check-in-two", date: "2026-07-01", bodyWeightKg: 88.5, waistCm: 92.5, bodyFatPct: 22.5, chestCm: 104, leftUpperArmCm: 35, rightUpperArmCm: 35.5, createdAt: "2026-07-01T08:00:00.000Z", updatedAt: "2026-07-01T08:00:00.000Z" },
    { id: "check-in-three", date: "2026-08-01", bodyWeightKg: 87.8, waistCm: 90.5, bodyFatPct: 21.5, neckCm: 39, chestCm: 103, leftThighCm: 59, rightThighCm: 59.5, createdAt: "2026-08-01T08:00:00.000Z", updatedAt: "2026-08-01T08:00:00.000Z" }
  ],
  initialAssessment: { id: "assessment-one", bodyWeightKg: 91, waistCm: 97, bodyFatPct: 25, measurementDate: "2026-05-15", createdAt: "2026-05-15T08:00:00.000Z", updatedAt: "2026-05-15T08:00:00.000Z" },
  bodyGoal: { targetWeightKg: 82, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-06-01T08:00:00.000Z" },
  settings: { bodyweightKg: 88, heightCm: 175, targetDate: "2026-10-22", goalWaistMinCm: 84, goalWaistMaxCm: 86, showCalories: true, treadmillIncline: 8, legPressIncrementKg: 5, photoGuidanceDismissed: true },
  userProfile: { id: "profile-one", displayName: "Browser QA", heightCm: 175, primaryGoal: "body_recomposition", experienceLevel: "intermediate", preferredWeightUnit: "kg", preferredMeasurementUnit: "cm", setupComplete: true, createdAt: "2026-05-15T08:00:00.000Z", updatedAt: "2026-05-15T08:00:00.000Z" },
  equipmentProfiles: [{ id: "gym", name: "Commercial Gym", active: true, availableEquipment: ["barbell", "bench"], constraints: {}, createdAt: "2026-05-15T08:00:00.000Z", updatedAt: "2026-05-15T08:00:00.000Z" }],
  progression: {},
  exerciseNotes: {},
  deloadDates: [],
  visualProgress: { baselineCheckInId: null },
  aiCoach: {
    preferences: { enabled: true, provider: "gemini", providerMode: "byok", providerModel: "gemini-3.6-flash", visualProgressModel: "gemini-3.6-flash", aiCoachModel: "gemini-3.6-flash", visualProgressAIEnabled: true, includeBodyMeasurements: true, includeWorkoutHistory: true, includeWeeklyVolumeAudit: true, includeCheckInNotes: false, includeProgressPhotos: false, retainAnalysisHistory: true },
    provider: { configured: true, providerLabel: "Google Gemini", mockMode: false },
    reports: [],
    persistedReportIds: []
  },
  // Keep unrelated recovery prompts out of deterministic navigation tests.
  backup: { reminderSnoozedUntil: "2099-01-01T00:00:00.000Z" },
  doneSuccessCount: 1
};

export const coachFixtureReport = {
  id: "e2e-coach-report",
  generatedAt: "2026-08-02T09:00:00.000Z",
  periodStart: "2026-07-27",
  periodEnd: "2026-08-02",
  overallStatus: "Good progress",
  confidence: "Moderate",
  executiveSummary: "One completed workout and recent body check-ins support a cautious, evidence-grounded review.",
  findings: [{ title: "Training is recorded", statement: "One completed workout is recorded in the current period.", evidenceIds: ["adherence:current-period"], signalIds: ["adherence:stable-or-improving"] }],
  priorityActions: [{ priority: "Medium", action: "Complete the next scheduled workout before changing programme variables.", reason: "The current evidence is limited to one completed workout.", evidenceIds: ["adherence:current-period"], signalIds: ["adherence:stable-or-improving"], programmeChangeApplied: false }],
  dataCoverage: ["programme", "adherence", "body", "checkInNotes excluded"],
  limitations: ["recovery data missing"], inputFingerprint: "tcc-e2e0000", isMock: false, provider: "gemini", model: "gemini-3.6-flash", promptId: "ai-coach-weekly-report", promptVersion: 7, schemaVersion: 4, reportOrigin: "provider"
};

export function establishedStateWithCoachReport() {
  return {
    ...structuredClone(establishedState),
    aiCoach: {
      ...structuredClone(establishedState.aiCoach),
      reports: [coachFixtureReport],
      persistedReportIds: [coachFixtureReport.id]
    }
  };
}

export function stateWithPrivateProgressPhotos(): AppState {
  const state = structuredClone(establishedState) as unknown as AppState;
  const baseline = state.bodyMeasurements?.[0];
  if (!baseline) throw new Error("The browser fixture needs a baseline check-in.");
  baseline.visualPhotos = {
    front: { view: "front", storagePath: `private/${baseline.id}/front/baseline.jpg`, capturedAt: "2026-06-01T08:00:00.000Z", width: 1, height: 1, fileSizeBytes: 68, mimeType: "image/jpeg", pose: "unknown", lighting: "unknown", cameraHeight: "unknown", distance: "unknown", framing: "unknown" },
    side: { view: "side", storagePath: `private/${baseline.id}/side/baseline.jpg`, capturedAt: "2026-06-01T08:00:00.000Z", width: 1, height: 1, fileSizeBytes: 68, mimeType: "image/jpeg", pose: "unknown", lighting: "unknown", cameraHeight: "unknown", distance: "unknown", framing: "unknown" },
    back: { view: "back", storagePath: `private/${baseline.id}/back/baseline.jpg`, capturedAt: "2026-06-01T08:00:00.000Z", width: 1, height: 1, fileSizeBytes: 68, mimeType: "image/jpeg", pose: "unknown", lighting: "unknown", cameraHeight: "unknown", distance: "unknown", framing: "unknown" }
  };
  state.visualProgress = { baselineCheckInId: baseline.id };
  return state;
}

export function stateWithThreePrivateProgressPhotos(): AppState {
  const state = structuredClone(establishedState) as unknown as AppState;
  for (const checkIn of state.bodyMeasurements || []) {
    checkIn.visualPhotos = Object.fromEntries((['front', 'side', 'back'] as const).map((view) => [view, {
      view,
      storagePath: `private/${checkIn.id}/${view}/comparison.jpg`,
      capturedAt: `${checkIn.date}T08:00:00.000Z`,
      width: 1,
      height: 1,
      fileSizeBytes: 68,
      mimeType: 'image/jpeg',
      pose: 'unknown',
      lighting: 'unknown',
      cameraHeight: 'unknown',
      distance: 'unknown',
      framing: 'unknown'
    }])) as NonNullable<AppState['bodyMeasurements']>[number]['visualPhotos'];
  }
  state.visualProgress = { baselineCheckInId: null };
  return state;
}

export function stateWithTwoPrivateProgressPhotos(): AppState {
  const state = stateWithThreePrivateProgressPhotos();
  state.bodyMeasurements = state.bodyMeasurements?.filter((_, index, records) => index === 0 || index === records.length - 1);
  return state;
}

const dailyHealth = {
  connected: true,
  date: "2026-08-02",
  freshness: "fresh",
  weights: [{ id: "health-weight", date: "2026-08-02", measuredAt: "2026-08-02T07:00:00.000Z", weightKg: 87.6, source: "google-health", sourceLabel: "Google Health" }],
  snapshot: { steps: 8432, sleepMinutes: 452, sleepSessionMinutes: 468, sleepAsleepMinutes: 452, sleepAwakeMinutes: 16, sleepCalculationMethod: "stages", restingHeartRate: 56, sleepSessionCount: 1, sleepStagesAvailable: true, syncedAt: "2026-08-02T07:05:00.000Z", weight: { measuredAt: "2026-08-02T07:00:00.000Z", weightKg: 87.6, sourceLabel: "Google Health" } }
};

export async function installBrowserFixture(page: Page, state: unknown = establishedState, options: { preserveStateOnReload?: boolean; accessState?: "owner" | "signed-out" | "denied" | "unavailable" } = {}) {
  // Synthetic client sessions are not valid server credentials. Keep them in
  // the browser for presentation/Cloud fixtures without sending them to SSR.
  // Server identity enforcement is exercised separately by auth-startup tests.
  await page.route(/^http:\/\/127\.0\.0\.1:\d+\/$/, async route => {
    const headers = await route.request().allHeaders();
    const cookies = (headers.cookie || "").split(";").filter(cookie => cookie.trim());
    const remaining = cookies.filter(cookie => cookie.trim().split("=", 1)[0] !== syntheticSupabaseAuthStorageKey);
    if (remaining.length === cookies.length) return route.continue();
    // Chromium ignores Cookie overrides in route.continue; API-side fetch
    // honours the fixture headers while leaving the browser cookie intact.
    const response = await route.fetch({ headers: { ...headers, cookie: remaining.join(";") } });
    return route.fulfill({ response });
  });
  const accessState = options.accessState || "owner";
  await page.route("**/api/tcc-owner/status", (route) => route.fulfill({ status: accessState === "denied" ? 403 : accessState === "unavailable" ? 503 : 200, contentType: "application/json", body: JSON.stringify({ state: accessState }) }));
  await page.addInitScript(({ storageKey, storedState, providerStatus, preserveStateOnReload }) => {
    if (!preserveStateOnReload || !window.localStorage.getItem(storageKey)) window.localStorage.setItem(storageKey, JSON.stringify(storedState));

    const browserFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const requestUrl = typeof input === "string" ? input : input instanceof Request ? input.url : input.toString();
      const url = new URL(requestUrl, window.location.origin);
      if (url.pathname === "/api/ai-provider" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(providerStatus), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
      return browserFetch(input, init);
    };
  }, {
    storageKey: appStateStorageKey,
    storedState: state,
    providerStatus: { ok: true, personal: { gemini: { configured: true, needsAttention: false } }, managed: { gemini: { configured: false, needsAttention: false, available: false } } },
    preserveStateOnReload: Boolean(options.preserveStateOnReload)
  });

  await page.route("**/api/google-health/daily?*", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(dailyHealth) }));
  await page.route("**/api/google-health/weights?*", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ observations: dailyHealth.weights }) }));
  await page.route("**/api/google-health/status", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ state: "connected", lastHealthSyncAt: dailyHealth.snapshot.syncedAt }) }));
  await page.route("**/api/ai-coach*", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true, providerLabel: "Google Gemini", mockMode: false }) }));
  await page.route("**/api/body-checkins/**/photos/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (route.request().method() !== "GET" || !/\/(?:front|side|back)$/.test(pathname)) return route.fallback();
    await route.fulfill({ contentType: "image/png", headers: { "cache-control": "private, no-store" }, body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64") });
  });
}

export async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (overflow) throw new Error("Page has unexpected horizontal overflow");
}
