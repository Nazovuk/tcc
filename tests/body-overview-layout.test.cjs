const assert = require("node:assert/strict");
const fs = require("node:fs");

const page = fs.readFileSync("app/page.tsx", "utf8");
const baseline = fs.readFileSync("components/baseline-assessment-summary.tsx", "utf8");
const history = fs.readFileSync("components/measurement-history.tsx", "utf8");

assert.match(page, /<h2 className="text-2xl font-bold">Body<\/h2>/, "Body view has a clear page heading");
assert.match(page, /Keep your baseline and dated measurements together in one place\./, "Body view has supporting context");
assert.match(page, /lg:grid-cols-\[minmax\(18rem,0\.8fr\)_minmax\(0,1\.2fr\)\]/, "desktop gives Measurement History the wider overview column");
assert.match(page, /showAddAction=\{false\}/, "empty history does not duplicate the page-level Add Measurement action");
assert.match(page, />Add Measurement</, "the page-level Add Measurement control remains available");
assert.match(baseline, /grid-cols-1 gap-2 text-sm sm:grid-cols-2/, "baseline details use a mobile-safe single column before widening");
assert.match(history, /grid-cols-1 gap-2 text-sm sm:grid-cols-2/, "history details use a mobile-safe single column before widening");

console.log("body overview layout tests passed");
