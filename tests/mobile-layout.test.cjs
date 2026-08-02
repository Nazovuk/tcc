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
assert.match(css, /grid-template-columns:\s*auto minmax\(0, 1fr\) auto/, "normal mobile headers use one deliberate grid row");
assert.match(css, /\.app-header-date[\s\S]*justify-content:\s*center/, "date wrapper centres its compact control in the middle grid column");
assert.match(css, /@media \(max-width: 359px\)/, "only genuinely narrow widths move the date control to row two");
assert.match(page, /app-header-date/, "date control participates in the responsive header grid");
assert.match(page, /w-fit max-w-full/, "date control is content-sized with a responsive width guard");
assert.match(page, /w-\[7rem\] max-w-full/, "date field keeps a readable intrinsic width without stretching");
assert.match(page, /whitespace-nowrap rounded-lg border border-moss/, "days-left counter cannot wrap");
assert.doesNotMatch(page, /min-h-screen/, "page does not rely on legacy 100vh utility");
assert.match(css, /\.tcc-reading-width/, "reading layouts have a stable readable width");
assert.match(css, /\.tcc-dashboard-width/, "dashboard layouts can use tablet and desktop space intentionally");
assert.match(css, /--tcc-content-shell:\s*72rem/, "desktop screens share one canonical shell width");
assert.match(css, /\.app-shell[\s\S]*max-width:\s*var\(--tcc-content-shell\)/, "header and all screens inherit the canonical shell");
assert.match(css, /\.tcc-reading-width[\s\S]*max-width:\s*var\(--tcc-content-shell\)/, "Today and Settings share the desktop shell rather than leaving an accidental empty column");
assert.match(page, /tcc-reading-width space-y-4 pt-4 pb-40/, "Today and Settings reserve space above the fixed dock");
assert.match(page, /tcc-dashboard-width space-y-4 pt-4 pb-40/, "Body reserves space above the fixed dock");
const progress = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
assert.match(progress, /tcc-dashboard-width space-y-4 pt-4 pb-40/, "Progress reserves space above the fixed dock");
assert.match(css, /@media \(min-width: 1024px\)[\s\S]*\.app-bottom-nav/, "desktop navigation receives its own compact dock treatment");
assert.match(page, /lg:left-1\/2[\s\S]*lg:-translate-x-1\/2/, "desktop dock remains centred on the canonical shell");
assert.doesNotMatch(page, /shellWidth/, "screens no longer select unrelated shell widths by tab");

console.log("mobile layout tests passed");
