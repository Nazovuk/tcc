const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const {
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
assert.match(page, /latestCoachReport\.reportOrigin === "provider"/, "Today only projects provider-origin reports");
assert.match(page, /latestCoachReport\.inputFingerprint === coachFingerprint/, "Today rejects reports whose selected evidence changed");
assert.match(todayCard, /highestPriorityAICoachAction\(reportActions\(report\)\)/, "Weekly Coach selects a deterministic highest-priority action");
assert.match(todayCard, /nextAICoachReviewDate\(report\.periodEnd\)/, "Weekly Coach next review is derived from the report period end");

console.log("AI Coach presentation tests passed");
