const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const { normalizeVisualProgressReport, generateVisualProgressReport } = require("../lib/visual-progress-ai.ts");

const observation = { area: "waistline", direction: "stable", observation: "The visible contour appears broadly similar.", confidence: "low", evidenceViews: ["front"] };
const valid = {
  summary: "The matched photos show limited, cautious visible change over the selected period.",
  confidence: "low",
  viewsAnalysed: ["front"],
  visibleChanges: [observation],
  areasImproved: [],
  areasStable: [observation],
  areasNeedingAttention: [],
  postureObservations: [],
  compositionObservations: [],
  limitations: ["Lighting and pose differences limit confidence."],
  recommendations: ["Continue consistent check-ins under similar conditions."],
  safetyFlags: []
};

assert.ok(normalizeVisualProgressReport(valid, ["front"]), "valid structured visual reports normalize");
assert.equal(normalizeVisualProgressReport({ ...valid, viewsAnalysed: ["side"] }, ["front"]), undefined, "unmatched provider views are rejected");
assert.equal(normalizeVisualProgressReport({ ...valid, summary: "Body fat is 18%" }, ["front"]), undefined, "precise body-composition claims are rejected");
assert.equal(normalizeVisualProgressReport({ ...valid, visibleChanges: [{ ...observation, evidenceViews: ["back"] }] }, ["front"]), undefined, "observations cannot cite an unanalysed view");

async function main() {
  const oldKey = process.env.AI_COACH_API_KEY;
  delete process.env.AI_COACH_API_KEY;
  let called = false;
  try {
    await assert.rejects(
      generateVisualProgressReport({ context: { baseline: { date: "2026-07-01" }, comparison: { date: "2026-08-01" }, elapsedDays: 31 }, photos: [], allowedViews: ["front"] }, async () => { called = true; throw new Error("provider should not be called"); }),
      (error) => error.code === "not-configured"
    );
    assert.equal(called, false, "provider is not called when configuration is missing");
  } finally {
    if (oldKey !== undefined) process.env.AI_COACH_API_KEY = oldKey;
  }

  const route = fs.readFileSync("app/api/visual-progress/analyse/route.ts", "utf8");
  const migration = fs.readFileSync("supabase/migrations/20260801223000_visual_progress_ai_reports.sql", "utf8");
  const accountDelete = fs.readFileSync("app/api/account/delete/route.ts", "utf8");
  assert.match(route, /consent-required/);
  assert.match(route, /user\.id/);
  assert.match(route, /storage\.from\(VISUAL_PHOTO_BUCKET\)\.download/);
  assert.doesNotMatch(route, /localStorage|state_payload/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all privileges on table public\.visual_progress_ai_reports from anon, authenticated/);
  assert.match(migration, /visual_progress_ai_reports_pair_unique/);
  assert.match(accountDelete, /visual_progress_ai_reports/);

  console.log("visual progress AI safety and provider tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
