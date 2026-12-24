const assert = require("node:assert/strict");
const fs = require("node:fs");

const layout = fs.readFileSync("app/layout.tsx", "utf8");
const css = fs.readFileSync("app/globals.css", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");

assert.match(layout, /viewportFit:\s*"cover"/, "cover viewport requires shell compensation");
assert.match(css, /\.app-shell[\s\S]*safe-area-inset-top/, "shell protects the status-bar area");
assert.match(css, /\.app-shell[\s\S]*safe-area-inset-right[\s\S]*safe-area-inset-bottom[\s\S]*safe-area-inset-left/, "shell protects every edge");
assert.match(css, /min-height:\s*100dvh/, "shell uses dynamic mobile viewport height");
assert.match(css, /\.app-bottom-nav[\s\S]*safe-area-inset-left/, "bottom navigation protects horizontal insets");
assert.match(css, /\.safe-bottom[\s\S]*safe-area-inset-bottom/, "bottom navigation clears the home indicator");
assert.match(page, /app-shell/, "page uses the safe application shell");
assert.match(page, /flex items-center justify-between gap-2/, "header keeps identity and Days left in one compact row");
assert.doesNotMatch(page, /app-header-date|View programme date/, "permanent standalone header date control is removed");
assert.match(page, /aria-label=\"Previous week\"/, "week navigator exposes previous-week control");
assert.match(page, /aria-label=\"Next week\"/, "week navigator exposes next-week control");
assert.match(page, /aria-label=\{`Choose date, week/, "week navigator retains compact arbitrary-date access");
assert.match(page, /whitespace-nowrap rounded-full border border-white\/10/, "days-left counter cannot wrap");
assert.doesNotMatch(page, /min-h-screen/, "page does not rely on legacy 100vh utility");
assert.match(css, /\.tcc-reading-width/, "reading layouts have a stable readable width");
assert.match(css, /\.tcc-dashboard-width/, "dashboard layouts can use tablet and desktop space intentionally");
assert.match(css, /--tcc-content-shell:\s*72rem/, "desktop screens share one canonical shell width");
assert.match(css, /\.app-shell[\s\S]*max-width:\s*var\(--tcc-content-shell\)/, "header and all screens inherit the canonical shell");
assert.match(css, /\.tcc-reading-width[\s\S]*max-width:\s*var\(--tcc-content-shell\)/, "Today and Settings share the desktop shell rather than leaving an accidental empty column");
assert.match(page, /tcc-reading-width space-y-4 pt-4 pb-40/, "Today and Settings reserve space above the fixed dock");
assert.match(page, /tcc-dashboard-width space-y-4 pt-4 pb-40/, "Body reserves space above the fixed dock");
const progress = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
assert.match(progress, /tcc-dashboard-width space-y-3 pt-4 pb-40/, "Progress keeps its compact rhythm while reserving space above the fixed dock");
assert.match(css, /@media \(min-width: 1024px\)[\s\S]*\.app-bottom-nav/, "desktop navigation receives its own compact dock treatment");
assert.match(page, /lg:left-1\/2[\s\S]*lg:-translate-x-1\/2/, "desktop dock remains centred on the canonical shell");
assert.doesNotMatch(page, /shellWidth/, "screens no longer select unrelated shell widths by tab");

console.log("mobile layout tests passed");
