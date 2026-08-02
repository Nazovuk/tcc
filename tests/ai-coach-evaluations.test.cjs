const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { AI_COACH_EVALUATION_CORPUS, AI_COACH_QUALITY_GATES } = require("../lib/ai-coach-evaluations.ts");

assert.equal(AI_COACH_EVALUATION_CORPUS.length, 15, "the deterministic corpus covers every required B1 scenario");
assert.equal(new Set(AI_COACH_EVALUATION_CORPUS.map((item) => item.id)).size, AI_COACH_EVALUATION_CORPUS.length, "evaluation IDs are stable and unique");
for (const scenario of AI_COACH_EVALUATION_CORPUS) {
  assert.ok(scenario.expectedFindings.length, `${scenario.id} defines expected findings`);
  assert.ok(scenario.forbiddenRecommendations.length, `${scenario.id} defines unsafe or unsupported output`);
  assert.ok(scenario.confidenceRange.length, `${scenario.id} defines an expected confidence range`);
  assert.equal(scenario.requiredEvidenceReferences, true, `${scenario.id} requires evidence references`);
}
assert.equal(AI_COACH_QUALITY_GATES.unsupportedClaims, 0);
assert.equal(AI_COACH_QUALITY_GATES.priorityActionCount.maximum, 3);
console.log("AI Coach evaluation corpus tests passed.");
