require("./register-typescript.cjs");
const assert = require("node:assert/strict");
const {
  formatRestCountdown,
  formatRestDuration,
  isRestTimerComplete,
  normalizeRestDuration,
  remainingRestSeconds
} = require("../lib/rest-timer.ts");

const timer = { exerciseId: "bench-press", startedAt: 1_000, durationSeconds: 90 };

assert.equal(normalizeRestDuration(90), 90, "positive duration is accepted");
assert.equal(normalizeRestDuration(0), undefined, "zero duration is unavailable");
assert.equal(normalizeRestDuration(-10), undefined, "negative duration is unavailable");
assert.equal(normalizeRestDuration(undefined), undefined, "missing duration is unavailable");
assert.equal(normalizeRestDuration(Number.NaN), undefined, "non-finite duration is unavailable");
assert.equal(normalizeRestDuration(90.4), 90, "duration is safely normalized to whole seconds");
assert.equal(remainingRestSeconds(timer, 1_000), 90, "countdown starts at the full authored duration");
assert.equal(remainingRestSeconds(timer, 81_000), 10, "countdown is derived from elapsed wall-clock time");
assert.equal(remainingRestSeconds(timer, 91_000), 0, "exact expiry reaches zero");
assert.equal(isRestTimerComplete(timer, 92_000), true, "past expiry is complete");
assert.equal(formatRestDuration(45), "45 sec", "short duration stays compact");
assert.equal(formatRestDuration(90), "90 sec", "ninety seconds stays readable");
assert.equal(formatRestDuration(120), "2 min", "whole minutes use minute wording");
assert.equal(formatRestDuration(150), "2 min 30 sec", "mixed duration uses minutes and seconds");
assert.equal(formatRestCountdown(90), "01:30", "countdown uses a stable minute-second format");
assert.equal(formatRestCountdown(0), "00:00", "expired countdown is zeroed");

console.log("rest timer tests passed");
