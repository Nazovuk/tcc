const assert = require("node:assert/strict");
const fs = require("node:fs");

const page = fs.readFileSync("app/page.tsx", "utf8");
const baseline = fs.readFileSync("components/baseline-assessment-summary.tsx", "utf8");
const history = fs.readFileSync("components/measurement-history.tsx", "utf8");
const globals = fs.readFileSync("app/globals.css", "utf8");

assert.match(page, /TccPageHeader title="Body"/, "Body view has a clear shared page heading");
assert.match(page, /Keep your baseline and dated measurements together in one place\./, "Body view has supporting context");
assert.match(page, /action=\{<button type="button"/, "Body keeps one primary Add Check-in action in the page header");
assert.match(page, /<div className="grid gap-4 lg:grid-cols-2 lg:items-start">[\s\S]*?<VisualProgressManagementSummary[\s\S]*?<BaselineAssessmentSummary[\s\S]*?lg:col-span-2"><MeasurementHistory/, "Body uses a balanced desktop management grid while history retains full width");
assert.match(page, /<VisualProgressManagementSummary state=\{state\}/, "Body uses the compact photo-management summary");
assert.doesNotMatch(page.slice(page.indexOf('TccPageHeader title="Body"'), page.indexOf("<BaselineAssessmentSummary")), /<VisualProgressPanel/, "Body does not mount the full visual comparison panel");
assert.match(page, /showAddAction=\{false\}/, "empty history does not duplicate the page-level Add Check-in action");
assert.match(page, />Add Check-in</, "the page-level Add Check-in control remains available");
assert.match(page, /<ResponsiveDialog title=\{editingMeasurement \? "Edit Check-in" : "Add Check-in"\}/, "new and existing check-ins use one responsive dialog");
assert.match(page, /measurementEditorOpen \? <ResponsiveDialog/, "the duplicate advanced workflow is replaced by the unified check-in dialog");
assert.match(baseline, /<dl className="mt-3 grid grid-cols-2 gap-x-5 text-sm">/, "baseline details use one compact semantic measurement grid");
assert.match(history, /grid-cols-1 gap-2 text-sm sm:grid-cols-2/, "history details use a mobile-safe single column before widening");
assert.match(globals, /padding-bottom: calc\(6\.5rem \+ env\(safe-area-inset-bottom, 0px\)\)/, "mobile app shell clears the fixed navigation and safe area");
assert.match(globals, /\.advanced-checkin-summary::-webkit-details-marker/, "default browser disclosure markers are removed");
assert.match(globals, /details\[open\] > \.advanced-checkin-summary \.advanced-checkin-chevron/, "chevron changes direction when the disclosure expands");
assert.match(globals, /@media \(prefers-reduced-motion: reduce\)/, "chevron animation respects reduced-motion preferences");

console.log("body overview layout tests passed");
