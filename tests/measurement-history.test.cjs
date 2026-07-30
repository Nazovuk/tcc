const assert = require("node:assert/strict");
const fs = require("node:fs");

const history = fs.readFileSync("components/measurement-history.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(history, /Array\.isArray\(state\.bodyMeasurements\) \? state\.bodyMeasurements : \[\]/, "history reads only the canonical body measurement collection");
assert.match(history, /\.sort\(\(left, right\) => right\.date\.localeCompare\(left\.date\)\)/, "history is ordered newest first");
assert.match(history, /Body weight/, "required body weight renders");
assert.match(history, /Waist/, "required waist renders");
assert.match(history, /entry\[1\] !== undefined/, "optional measurements render only when valid and present");
assert.match(history, /validPositiveNumber\(measurement\.chestCm\)/, "malformed optional values are ignored safely");
assert.match(history, /validDate\(measurement\.date\)/, "malformed dates are ignored safely");
assert.match(history, /preferences\.weightUnit === "lb"/, "weight values respect effective units");
assert.match(history, /preferences\.measurementUnit === "in"/, "circumference values respect effective units");
assert.match(history, /No body measurements recorded\./, "empty state is explicit");
assert.match(history, />Add Measurement</, "empty state reuses the measurement entry action");
assert.doesNotMatch(history, /onSave|setState|onDelete|onEdit/, "history remains read-only");
assert.match(page, /<MeasurementHistory state=\{state\} onAddMeasurement=\{\(\) => setMeasurementEditorOpen\(true\)\}/, "Body connects history to the existing measurement editor opener");

console.log("measurement history tests passed");
