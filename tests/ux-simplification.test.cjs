const assert = require("node:assert/strict");
const fs = require("node:fs");

const coach = fs.readFileSync("components/ai-coach.tsx", "utf8");
const visualProgress = fs.readFileSync("components/visual-progress-panel.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");
const programmeHub = fs.readFileSync("components/programme-hub.tsx", "utf8");

assert.match(coach, /Data used for this analysis/, "AI Coach keeps sharing choices available through disclosure");
assert.match(coach, /Review AI data sharing/, "explicit consent remains available before an external request");
assert.doesNotMatch(coach, /User-triggered weekly analysis\. Core TCC features work without AI\./, "implementation framing is removed from the default panel");
assert.doesNotMatch(coach, /In-app AI analysis requires a separately configured AI API connection\./, "provider architecture is not shown as product copy");
assert.doesNotMatch(coach, /Evidence: \{\[\.\.\.item\.evidenceIds/, "raw internal evidence identifiers are not rendered in reports");
assert.match(coach, /state\.aiCoach\.reports\.length > 1/, "report history is conditional on multiple reports");
assert.match(coach, /View report/, "an existing report receives the primary action");
assert.match(coach, /Analyse again/, "repeat analysis remains a secondary action");
assert.match(coach, /Set up AI Coach in Settings/, "the unconfigured state has one plain-language path to resolution");
assert.match(visualProgress, /No comparable progress photos are available yet/, "single-photo state explains what is missing");
assert.match(visualProgress, /Add photos to a new check-in/, "single-photo state offers one contextual next action");
assert.match(visualProgress, /Add another photo check-in to compare visual progress over time/, "Progress uses a distinct analysis empty state");
assert.doesNotMatch(visualProgress, /Provider needs attention\.<\/p>/, "duplicate provider warning is removed");
assert.doesNotMatch(page, /<CheckInReminder/, "Today does not repeat the Sunday check-in reminder");
assert.match(page, /Sunday check-in is due/, "the contextual Rest Day reminder remains available");
assert.doesNotMatch(programmeHub, /Weekly Plan<\/span><span[^>]*>\{hub\.weeklyCompletion\.completed\}/, "Plan does not repeat the weekly completion total in its section header");

console.log("UX simplification presentation tests passed");
