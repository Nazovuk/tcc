const assert = require("node:assert/strict");
const fs = require("node:fs");

const page = fs.readFileSync("app/page.tsx", "utf8");
const baseline = fs.readFileSync("components/baseline-assessment-summary.tsx", "utf8");
const history = fs.readFileSync("components/measurement-history.tsx", "utf8");
const globals = fs.readFileSync("app/globals.css", "utf8");

assert.match(page, /<h2 className="text-2xl font-bold">Body<\/h2>/, "Body view has a clear page heading");
assert.match(page, /Keep your baseline and dated measurements together in one place\./, "Body view has supporting context");
assert.match(page, /<div className="space-y-4">[\s\S]*?<BaselineAssessmentSummary[\s\S]*?<MeasurementHistory/, "baseline and history use the full content width instead of narrow forced columns");
assert.match(page, /showAddAction=\{false\}/, "empty history does not duplicate the page-level Add Measurement action");
assert.match(page, />Add Measurement</, "the page-level Add Measurement control remains available");
assert.match(page, /Photos &amp; Advanced Check-in/, "weekly check-in tools are placed in a secondary disclosure");
assert.match(page, /Weekly measurements, progress photos, notes, and photo-consistency tools\./, "collapsed advanced section explains its contents");
assert.match(page, /<details className="rounded-lg border border-white\/10 bg-white\/\[0\.05\] p-4">/, "advanced check-in is collapsed by default using a native disclosure");
assert.match(baseline, /grid-cols-1 gap-2 text-sm sm:grid-cols-2/, "baseline details use a mobile-safe single column before widening");
assert.match(history, /grid-cols-1 gap-2 text-sm sm:grid-cols-2/, "history details use a mobile-safe single column before widening");
assert.match(globals, /padding-bottom: calc\(6\.5rem \+ env\(safe-area-inset-bottom, 0px\)\)/, "mobile app shell clears the fixed navigation and safe area");

console.log("body overview layout tests passed");
