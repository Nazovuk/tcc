const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const {
  defaultAICoachState,
  isPersistableAICoachReport,
  latestPersistedAICoachReport,
  mergeCanonicalAICoachHistory,
  normalizeAICoachState,
  saveAICoachReport
} = require("../lib/ai-coach.ts");
const {
  aiCoachReportPayloadSha256,
  aiCoachReportRow,
  reportFromAICoachRow
} = require("../lib/ai-coach-report-store.ts");

function providerReport(id = "report-a", generatedAt = "2026-08-08T16:50:35.313Z") {
  return {
    id,
    generatedAt,
    periodStart: "2026-08-02",
    periodEnd: "2026-08-08",
    overallStatus: "Good progress",
    confidence: "Moderate",
    executiveSummary: "Recorded training supports a concise review.",
    findings: [{ title: "Training recorded", statement: "A completed workout is recorded.", evidenceIds: ["adherence:current-period"], signalIds: ["adherence:stable-or-improving"] }],
    priorityActions: [{ priority: "Medium", action: "Complete the next scheduled workout.", reason: "Continue collecting consistent training evidence.", evidenceIds: ["adherence:current-period"], signalIds: ["adherence:stable-or-improving"], programmeChangeApplied: false }],
    dataCoverage: ["workouts"],
    limitations: ["Recovery data was not available."],
    inputFingerprint: "tcc-1234abcd",
    isMock: false,
    reportOrigin: "provider",
    provider: "gemini",
    model: "gemini-3.6-flash",
    promptId: "ai-coach-weekly-report",
    promptVersion: 9,
    schemaVersion: 4
  };
}

const report = providerReport();
assert.equal(isPersistableAICoachReport(report), true, "only fully validated provider-origin reports are eligible for canonical persistence");
assert.equal(isPersistableAICoachReport({ ...report, reportOrigin: "fallback" }), false, "fallback output is never canonical history");
assert.equal(isPersistableAICoachReport({ ...report, isMock: true }), false, "mock output is never canonical history");

const local = normalizeAICoachState({ reports: [report] });
assert.deepEqual(local.persistedReportIds, [], "legacy local reports are not silently relabelled as server-persisted");
const saved = saveAICoachReport(local, report, true);
assert.deepEqual(saved.persistedReportIds, [report.id], "successful canonical persistence is recorded separately from the report payload");
assert.equal(latestPersistedAICoachReport(saved).id, report.id);

const newerLocal = providerReport("report-local", "2026-08-09T10:00:00.000Z");
const withNewerLocal = saveAICoachReport(saved, newerLocal, false);
assert.equal(latestPersistedAICoachReport(withNewerLocal).id, report.id, "a newer local-only report cannot replace Weekly Coach provenance");
assert.deepEqual(mergeCanonicalAICoachHistory(saved, []).state.persistedReportIds, [], "a successful empty server history removes stale local persistence provenance without deleting local cache");

const merged = mergeCanonicalAICoachHistory(local, [report]);
assert.equal(merged.state.reports.length, 1, "the same local and server identity is not duplicated");
assert.deepEqual(merged.state.persistedReportIds, [report.id]);
assert.deepEqual(merged.conflictingReportIds, []);

const serverOnly = providerReport("report-b", "2026-08-08T19:21:31.183Z");
const hydrated = mergeCanonicalAICoachHistory(local, [report, serverOnly]);
assert.deepEqual(hydrated.state.reports.map((item) => item.id), [report.id, serverOnly.id], "fresh-client hydration retains stable chronological ordering");
assert.equal(hydrated.state.persistedReportIds.length, 2);

const collision = mergeCanonicalAICoachHistory(local, [{ ...report, executiveSummary: `${report.executiveSummary} changed` }]);
assert.deepEqual(collision.conflictingReportIds, [report.id], "a same-ID different-payload collision is not silently overwritten");
assert.deepEqual(collision.state.persistedReportIds, []);
assert.equal(collision.state.reports[0].executiveSummary, report.executiveSummary);

const row = aiCoachReportRow("user-a", report);
assert.equal(row.payload_sha256, aiCoachReportPayloadSha256(report));
assert.equal(reportFromAICoachRow({ ...row, generated_at: "2026-08-08T16:50:35.313+00:00" }).id, report.id, "database timestamp formatting does not change report identity");
assert.equal(reportFromAICoachRow({ ...row, payload_sha256: "0".repeat(64) }), undefined, "payload integrity mismatch is rejected during hydration");

const migration = fs.readFileSync("supabase/migrations/20260809174553_ai_coach_reports.sql", "utf8");
const route = fs.readFileSync("app/api/ai-coach/route.ts", "utf8");
const historyRoute = fs.readFileSync("app/api/ai-coach/reports/route.ts", "utf8");
const store = fs.readFileSync("lib/ai-coach-report-store.ts", "utf8");
const hydrator = fs.readFileSync("components/ai-coach-report-hydrator.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");
const cloud = fs.readFileSync("lib/cloud-sync.ts", "utf8");
const accountDelete = fs.readFileSync("app/api/account/delete/route.ts", "utf8");
const component = fs.readFileSync("components/ai-coach.tsx", "utf8");

assert.match(migration, /create table if not exists public\.ai_coach_reports/);
assert.match(migration, /alter table public\.ai_coach_reports enable row level security/);
assert.match(migration, /revoke all privileges on table public\.ai_coach_reports from public, anon, authenticated/);
assert.match(migration, /revoke all privileges on table public\.ai_coach_reports from service_role/);
assert.match(migration, /grant select, insert, delete[\s\S]*to service_role/);
assert.doesNotMatch(migration, /create policy|grant[^;]*to authenticated/i, "browser roles receive no direct report access");
assert.match(store, /\.eq\("user_id", userId\)/, "every server store operation is account-scoped");
assert.match(store, /code === "23505"/, "duplicate retries resolve through stable identity rather than duplicate rows");
assert.match(historyRoute, /requireAuthenticatedUser\(\)/);
assert.ok(historyRoute.indexOf("requireAuthenticatedUser()") < historyRoute.indexOf("await request.text()"), "legacy import authenticates before reading private report data");
assert.match(route, /await persistAICoachReport\(userId, report\)/);
assert.ok(route.indexOf("if \(!isAICoachReport\(report\)\)") < route.indexOf("await persistAICoachReport\(userId, report\)"), "persistence occurs only after canonical report validation");
assert.match(route, /report\.reportOrigin === "provider"/);
assert.ok(component.indexOf("if (!result.persisted)") < component.indexOf("saveAICoachReport(current.aiCoach, result.report, true)"), "a valid but unsaved generation remains transient and cannot replace canonical history");
assert.match(hydrator, /\.catch\(\(\) => \{[\s\S]*Local valid history remains available/, "failed hydration preserves local history");
assert.match(page, /todayAICoachProjection\(state\.aiCoach, coachFingerprint\)/, "Weekly Coach derives only from canonical persisted report identities");
assert.doesNotMatch(cloud, /aiCoachReports|reports:\s*current\.aiCoach\.reports/, "full reports remain outside cloud_user_state");
assert.match(accountDelete, /ai_coach_reports/, "account deletion removes canonical AI Coach history");

console.log("AI Coach canonical persistence tests passed.");
