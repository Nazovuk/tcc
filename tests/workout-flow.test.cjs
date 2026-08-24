const assert = require("node:assert/strict");
const fs = require("node:fs");

const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(page, /resultInFlightRef\.current/, "rapid Done or Fail taps are guarded while a result is being recorded");
assert.match(page, /existing\?\.results\.some\(\(result\) => result\.exerciseId === activeExercise\.id\)/, "duplicate logging remains blocked after the in-flight guard clears");
assert.match(page, /nextIncompleteExerciseIndex\(viewedTemplate\.exercises, completedAfterResult, activeIndex\)/, "each recorded result advances to the next incomplete exercise");
assert.match(page, /setActiveIndex\(nextIndex\)/, "the next incomplete exercise opens automatically");
assert.match(page, /onClick=\{\(\) => setActiveIndex\(index\)\}/, "manual exercise navigation remains available");
assert.doesNotMatch(page, />\s*Next exercise\s*</, "the redundant manual next-exercise step is removed");
assert.match(page, /completedWeightKg = normalizedStatus === "done"/, "Fail uses a distinct completed working weight");
assert.match(page, /deriveWorkoutRecap\(template, session, unit, trainingMode\)/, "completed recap delegates load/status truth to the pure recap derivation");
assert.doesNotMatch(page, /items completed/, "completed recap does not use the misleading completed-items wording");
assert.match(page, /recap\.workingVolume/, "workout recap preserves the completed working-volume presentation");
assert.match(page, /results\.length >= viewedTemplate\.exercises\.length/, "the final logged exercise alone controls workout completion");
assert.match(page, /function recordResult\(status: ResultStatus\) \{\s+setRestTimer\(null\);/, "Done and Fail clear the ephemeral timer before recording the normal result");
assert.match(page, /function requestResult\(status: ResultStatus\) \{\s+setRestTimer\(null\);/, "confirmation paths also clear the timer before Done or Fail proceeds");
assert.match(page, /function selectViewedDate\(date: string\) \{\s+if \(!date\) return;\s+setRestTimer\(null\);/, "viewed-date changes clear the ephemeral timer");
assert.match(page, /restTimerEnabled=\{viewedMode === "today" && !viewedSession\?\.completed\}/, "timer controls are limited to an active current Today workout");
assert.match(page, /id: createClientId\(\)/, "new workout sessions use a browser-compatible client ID fallback");

console.log("workout flow tests passed");
