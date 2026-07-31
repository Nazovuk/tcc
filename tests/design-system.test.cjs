const assert = require("node:assert/strict");
const fs = require("node:fs");

const css = fs.readFileSync("app/globals.css", "utf8");
const ui = fs.readFileSync("components/tcc-ui.tsx", "utf8");
const health = fs.readFileSync("components/today-health-summary.tsx", "utf8");
const dialog = fs.readFileSync("components/responsive-dialog.tsx", "utf8");
const chart = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
const measurements = fs.readFileSync("components/measurement-history.tsx", "utf8");
const account = fs.readFileSync("components/account-settings.tsx", "utf8");

for (const token of ["--tcc-bg-app", "--tcc-bg-surface", "--tcc-accent-primary", "--tcc-accent-active", "--tcc-focus", "--tcc-space-4", "--tcc-radius-card"]) assert.match(css, new RegExp(token), `semantic token ${token} is defined`);
for (const role of ["tcc-btn-primary", "tcc-btn-secondary", "tcc-btn-danger", "tcc-input", "tcc-metric", "tcc-badge", "tcc-tabs", "tcc-notice", "tcc-skeleton"]) assert.match(css, new RegExp(`\\.${role}`), `${role} has a shared style role`);
assert.match(css, /focus-visible/, "the system has a visible focus treatment");
assert.match(css, /prefers-reduced-motion/, "the system respects reduced motion");
assert.match(ui, /TccMetricTile/, "shared metric tiles are available");
assert.match(ui, /TccEmptyState/, "shared empty states are available");
assert.match(health, /TccMetricTile/, "Today Health uses shared metric tiles");
assert.match(health, /TccEmptyState/, "Today Health uses shared empty states");
assert.match(dialog, /app-dialog-backdrop/, "ResponsiveDialog uses shared safe-area overlay treatment");
assert.match(chart, /tcc-metric/, "Strength metrics use the shared metric architecture");
assert.match(chart, /strengthTooltipPlacement/, "chart tooltip behaviour remains specialised and accessible");
assert.match(measurements, /tcc-card/, "Measurement History uses the shared card surface");
assert.match(measurements, /tcc-row/, "Measurement History uses the shared interactive-row surface");
assert.match(account, /tcc-card/, "Account and Cloud settings use the shared card surface");
console.log("design system tests passed");
