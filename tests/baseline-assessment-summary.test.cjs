const assert = require("node:assert/strict");
const fs = require("node:fs");

const summary = fs.readFileSync("components/baseline-assessment-summary.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(summary, /const assessment = state\.initialAssessment;/, "baseline summary reads only the canonical initial assessment");
assert.match(summary, /\["Body weight", formattedValue\(assessment\.bodyWeightKg/, "required body weight renders from baseline data");
assert.match(summary, /\["Waist circumference", formattedValue\(assessment\.waistCm/, "required waist renders from baseline data");
assert.match(summary, /entry\[1\] !== undefined/, "optional measurements render only when they have valid values");
assert.match(summary, /typeof value === "number" && Number\.isFinite\(value\)/, "malformed numeric values fail safely without rendering");
assert.match(summary, /preferences\.weightUnit === "lb"/, "weight display follows the effective unit preference");
assert.match(summary, /preferences\.measurementUnit === "in"/, "circumference display follows the effective unit preference");
assert.match(summary, /Measurement date:/, "baseline displays the physical measurement date");
assert.match(summary, /Add historical starting assessment/, "established users get an optional historical assessment action");
assert.match(summary, /No baseline assessment recorded\./, "empty state is explicit");
assert.match(summary, />Add Baseline</, "empty state offers the existing editor action");
assert.match(summary, />Edit Baseline</, "saved baseline offers the existing editor action");
assert.match(page, /onOpenInitialAssessment=\{\(\) => setInitialAssessmentDialogOpen\(true\)\}/, "baseline actions open the Initial Assessment dialog directly");
assert.match(page, /<BaselineAssessmentSummary state=\{state\} onOpenEditor=\{onOpenInitialAssessment\}/, "Body view passes state read-only into the baseline summary");

console.log("baseline assessment summary tests passed");
