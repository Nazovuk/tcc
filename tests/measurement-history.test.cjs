const assert = require("node:assert/strict");
const fs = require("node:fs");

const history = fs.readFileSync("components/measurement-history.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(history, /bodyCheckIns\(state\)/, "history reads only the canonical body measurement collection");
assert.match(history, /\.sort\(\(left, right\) => right\.date\.localeCompare\(left\.date\)\)/, "history is ordered newest first");
assert.match(history, /Latest Measurement/, "the newest record has a permanent latest section");
assert.match(history, /Previous Measurements/, "older records have a separate hierarchy");
assert.match(history, /const initialPreviousCount = 5/, "only five previous records are initially visible");
assert.match(history, /measurements\.slice\(1\)/, "the latest record is never included in the collapsible previous list");
assert.match(history, /<details key=\{measurement\.id\} open=\{openPreviousId === measurement\.id\}/, "previous records use controlled native disclosures and start collapsed");
assert.match(history, /setOpenPreviousId\(event\.currentTarget\.open \? measurement\.id : undefined\)/, "opening one previous record closes another");
assert.match(history, /Show older measurements/, "long histories reveal additional measurements in batches");
assert.match(history, /Show fewer/, "long histories can return to the compact view");
assert.match(history, /Math\.min\(previousMeasurements\.length, count \+ initialPreviousCount\)/, "each reveal adds five previous measurements");
assert.doesNotMatch(history, /Back to latest|IntersectionObserver/, "Body does not introduce a one-off floating navigation control");
assert.match(history, /aria-expanded=\{openPreviousId === measurement\.id\}/, "disclosure state is exposed accessibly");
assert.match(history, /Photo notes/, "expanded details retain legacy photo metadata alongside visual previews");
assert.match(history, /PrivateCheckInPhoto/, "expanded details render saved private photo thumbnails rather than metadata text alone");
assert.match(history, /Private progress photos/, "photo thumbnails retain their privacy context");
assert.match(history, /min-\[420px\]:grid-cols-3/, "three photo thumbnails stay single-column on 320px and 390px screens");
assert.doesNotMatch(history, /\[view, "Private photo"\]/, "saved photo metadata is no longer rendered as text-only placeholder rows");
assert.match(history, /Body weight/, "required body weight renders");
assert.match(history, /Waist/, "required waist renders");
assert.match(history, /filter\(\(entry\).*Boolean\(entry\[1\]\)\)/, "optional measurements render only when valid and present");
assert.match(history, /validPositiveNumber\(measurement\.chestCm\)/, "malformed optional values are ignored safely");
assert.match(history, /validDate\(measurement\.date\)/, "malformed dates are ignored safely");
assert.match(history, /preferences\.weightUnit === "lb"/, "weight values respect effective units");
assert.match(history, /preferences\.measurementUnit === "in"/, "circumference values respect effective units");
assert.match(history, /No body measurements recorded\./, "empty state is explicit");
assert.match(history, />Add Check-in</, "empty state reuses the unified check-in action");
assert.doesNotMatch(history, /onSave|onDelete|onEdit/, "history remains read-only");
assert.match(page, /<MeasurementHistory state=\{state\} onAddMeasurement=/, "Body connects history to the existing measurement editor opener");
assert.match(history, /onOpenMeasurement\?: \(measurement: BodyMeasurement\)/, "history can open the unified editor for an existing record");

console.log("measurement history tests passed");
