const assert = require("node:assert/strict");
const fs = require("node:fs");

const dashboard = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
const overview = dashboard.slice(dashboard.indexOf("function ProgressOverviewCards"), dashboard.indexOf("function StrengthDetail"));
assert.equal((overview.match(/<button type="button"/g) || []).length, 3, "Overview exposes exactly three equal-priority card controls");
assert.match(overview, /onOpen\("strength"\)/, "Strength card opens the existing Strength detail");
assert.match(overview, /onOpen\("body"\)/, "Body card opens the existing Body detail");
assert.match(overview, /onOpen\("consistency"\)/, "Consistency card opens the existing Consistency detail");
assert.doesNotMatch(overview, /View strength|View body|View consistency/, "Overview has no nested View actions");
assert.doesNotMatch(overview, /trainingActivityCalendar|Training activity/, "M3 Training Activity is not duplicated in Overview");
assert.match(overview, /Recent successful training · latest two comparable sessions/, "Strength timeframe remains explicit");
assert.match(overview, /Active programme/, "Consistency scope remains explicit");

const coach = fs.readFileSync("components/ai-coach.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, /aria-label="Go to Today"/, "the complete TCC identity has an accessible home action");
assert.match(page, /onClick=\{\(\) => setActiveTab\("today"\)\}/, "header home reuses canonical main-tab navigation");
assert.doesNotMatch(page, /aria-label="Go to Today"[\s\S]{0,500}window\.location/, "header home does not reload or route outside canonical tab state");
assert.match(coach, /latestCanonicalProgressReport/, "AI Overview resolves canonical persisted history separately from local reports");
assert.match(coach, /if \(!preferences\.enabled && !canonicalLatest\) return null/, "disabled AI without canonical history renders no Overview surface");
assert.match(coach, /Checking availability…/, "AI checking state is neutral");
assert.match(coach, /No analysis yet/, "ready without canonical history uses the compact empty state");
assert.match(coach, /No current analysis/, "non-canonical local history remains distinguishable from canonical advice");
assert.match(coach, /Saved local analysis remains available in the detail view/, "non-canonical history remains reachable without Overview projection");
assert.match(coach, /Analysis needs refreshing/, "stale canonical history uses a neutral refresh state");
assert.match(coach, /compactAICoachSummary\(reportSummary\(canonicalLatest\)\)/, "current Overview uses one sentence from the canonical report summary");
assert.doesNotMatch(coach.slice(coach.indexOf("function AIOverviewSurface"), coach.indexOf("export function AICoachProgressPanel")), /Review AI Coach/, "existing-report actions use Review analysis consistently");
assert.match(coach, /Review settings/, "provider problems have one actionable settings path");
assert.doesNotMatch(coach.slice(coach.indexOf("function AIOverviewSurface"), coach.indexOf("export function AICoachProgressPanel")), /Next steps|Data used for this analysis|Limitations/, "compact AI Overview does not expose report complexity");
assert.match(coach, /historyDisclosure/, "full AI detail retains report history");
assert.match(coach, /defaultOpen=\{false\}/, "Data coverage and limitations remain closed by default");
assert.match(coach, /onAnalyseAgain/, "Analyse again remains available from full detail");

const rules = fs.readFileSync("docs/TCC_PRODUCT_RULES.md", "utf8");
assert.match(rules, /Progress Overview presents Strength, Body and Consistency as equal-priority CORE entry points/);
assert.match(rules, /local-only, mock, fallback and rejected output must not appear as current overview advice/);
assert.match(rules, /TCC header identity universally returns to Today through read-only client navigation/);
assert.match(rules, /Existing report inspection is labelled `Review analysis`/);

console.log("M4A Progress Overview tests passed");
