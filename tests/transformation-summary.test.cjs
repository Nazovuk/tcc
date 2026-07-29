const assert = require("node:assert/strict");
require("./register-typescript.cjs");
const { transformationSummary } = require("../lib/transformation-summary.ts");
assert.equal(transformationSummary([], 84, 86).state, "insufficient");
const above = transformationSummary([{ date: "2026-01-01", waistCm: 100 }, { date: "2026-02-01", waistCm: 92 }], 84, 86);
assert.deepEqual(above, { state: "above", baseline: 100, current: 92, change: -8, progressPercent: 57, remainingCm: 6, trend: "down" });
assert.equal(transformationSummary([{ date: "2026-01-01", waistCm: 100 }, { date: "2026-02-01", waistCm: 85 }], 84, 86).state, "inside");
assert.equal(transformationSummary([{ date: "2026-01-01", waistCm: 100 }, { date: "2026-02-01", waistCm: 82 }], 84, 86).state, "below");
console.log("transformation summary tests passed");
