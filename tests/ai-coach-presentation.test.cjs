const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const {
  compactAICoachSummary,
  explainAICoachConfidence,
  presentAICoachList,
  presentAICoachListItem
} = require("../lib/ai-coach-presentation.ts");
const { isActionableAICoachAction } = require("../lib/ai-coach.ts");

assert.equal(presentAICoachListItem("programme"), "Training programme");
assert.equal(presentAICoachListItem("adherence"), "Workout consistency");
assert.equal(presentAICoachListItem("training"), "Training performance");
assert.equal(presentAICoachListItem("body"), "Body measurements");
assert.equal(presentAICoachListItem("checkInNotes excluded"), "Check-in notes were not included.");
assert.equal(presentAICoachListItem("recovery data missing"), "Recovery data is not available.");
assert.equal(presentAICoachListItem("newInternalKey"), "New Internal Key");
assert.deepEqual(presentAICoachList(["training", "training", "body"]), ["Training performance", "Body measurements"]);
assert.equal(compactAICoachSummary("Training is progressing. Keep the next action focused."), "Training is progressing.");
assert.equal(compactAICoachSummary("A concise summary without terminal punctuation"), "A concise summary without terminal punctuation");

const explanation = explainAICoachConfidence({
  confidence: "Moderate",
  dataCoverage: ["training", "body"],
  limitations: ["recovery data missing"]
});
assert.equal(explanation, "Moderate confidence · Training and body data available; recovery data is not available.");

assert.equal(isActionableAICoachAction("Keep your current 5-session schedule next week."), true);
assert.equal(isActionableAICoachAction("Do not increase shoulder volume this week."), true);
assert.equal(isActionableAICoachAction("Monitor progress."), false);

const page = fs.readFileSync("app/page.tsx", "utf8");
const todayCard = fs.readFileSync("components/ai-coach.tsx", "utf8");
assert.match(page, /todayAICoachProjection\(state\.aiCoach, coachFingerprint\)/, "Today derives its AI projection from canonical persisted provenance and the current fingerprint");
assert.match(page, /showRefreshStatus=\{coachProjection\.kind === "stale"\}/, "Today passes only a narrow stale status, not a stale report");
assert.match(todayCard, /if \(!report && !showRefreshStatus\) return null/, "Today remains empty when neither current nor canonical stale history exists");
assert.match(todayCard, /AI Coach analysis needs refreshing/, "stale canonical history receives a neutral refresh status");
assert.match(todayCard, /Review analysis/, "the neutral status uses the canonical existing-report action");
assert.match(todayCard, /highestPriorityAICoachAction\(reportActions\(report\)\)/, "Weekly Coach selects a deterministic highest-priority action");
assert.match(todayCard, /nextAICoachReviewDate\(report\.periodEnd\)/, "Weekly Coach next review is derived from the report period end");

console.log("AI Coach presentation tests passed");
