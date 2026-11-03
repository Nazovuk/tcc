const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));
const packageLock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const eslintConfig = fs.readFileSync(".eslintrc.cjs", "utf8");
const eslintIgnore = fs.readFileSync(".eslintignore", "utf8");
const workflow = fs.readFileSync(".github/workflows/quality.yml", "utf8");
const nextConfig = fs.readFileSync("next.config.mjs", "utf8");
const layout = fs.readFileSync("app/layout.tsx", "utf8");
const loading = fs.readFileSync("app/loading.tsx", "utf8");
const errorBoundary = fs.readFileSync("app/error.tsx", "utf8");
const globalError = fs.readFileSync("app/global-error.tsx", "utf8");
const notFound = fs.readFileSync("app/not-found.tsx", "utf8");
const migrationCheck = fs.readFileSync("scripts/check-migrations.cjs", "utf8");
const secretCheck = fs.readFileSync("scripts/check-secret-safety.cjs", "utf8");
const engineeringDoc = fs.readFileSync("docs/ENGINEERING_FOUNDATION.md", "utf8");
const appPage = fs.readFileSync("app/page.tsx", "utf8");
const serviceWorker = fs.readFileSync("public/sw.js", "utf8");
assert.match(serviceWorker, /const CACHE_NAME = "tcc-v3";/, "the CSP release forces a new service worker installation");
const e2eFixtures = fs.readFileSync("e2e/fixtures.ts", "utf8");
const playwrightConfig = fs.readFileSync("playwright.config.ts", "utf8");
const gitignore = fs.readFileSync(".gitignore", "utf8");

const lintCommand = "eslint app components lib middleware.ts --ext .js,.jsx,.ts,.tsx --max-warnings=0";
assert.equal(packageJson.scripts.lint, lintCommand, "lint remains non-interactive, targets application sources, and fails on warnings");
assert.equal(packageJson.scripts.build, "next build", "production builds use the normal Next compiler");
assert.equal(packageJson.scripts["test:e2e"], "playwright test --project=chromium", "the broad browser QA command remains Chromium-only");
assert.equal(packageJson.scripts["test:e2e:webkit"], "playwright test --project=webkit-core", "WebKit CORE QA has an explicit bounded command");
assert.equal(packageJson.scripts["test:e2e:update"], "playwright test --update-snapshots", "visual baseline updates stay explicit");
assert.equal(packageJson.devDependencies["@playwright/test"], "^1.62.1");
assert.equal(packageJson.devDependencies["@axe-core/playwright"], "^4.12.1");
assert.equal(packageJson.dependencies.next, "15.5.28", "the runtime stays on the patched Next maintenance LTS release");
assert.equal(packageJson.engines.node, "22.x", "the production runtime is pinned to the CI-qualified Node major");
assert.equal(packageJson.devDependencies.postcss, "8.5.25", "the CSS toolchain uses the patched PostCSS release");
assert.deepEqual(packageJson.overrides.next, { postcss: "8.5.25", sharp: "0.35.5" }, "Next's pinned vulnerable transitive production dependencies are narrowly overridden");
assert.equal(packageLock.packages["node_modules/next"].version, "15.5.28", "lockfile resolves the patched Next version");
assert.equal(packageLock.packages["node_modules/postcss"].version, "8.5.25", "lockfile resolves the patched PostCSS version");
assert.equal(packageLock.packages["node_modules/sharp"].version, "0.35.5", "lockfile resolves the patched optional image dependency");
assert.equal(packageLock.packages["node_modules/source-map-js"].version, "1.2.2", "PostCSS resolves the patched source-map consumer without an unnecessary direct dependency");
assert.match(eslintConfig, /@babel\/eslint-parser/);
assert.match(eslintConfig, /@babel\/preset-typescript/);
assert.match(eslintConfig, /react-hooks\/rules-of-hooks/);
assert.doesNotMatch(eslintConfig, /next\/core-web-vitals/);
assert.match(eslintIgnore, /\.next\//);
assert.match(eslintIgnore, /node_modules\//);
assert.equal(fs.existsSync(".babelrc"), false, "ESLint-only Babel settings are not exposed as an application Babel config");
assert.equal(fs.existsSync("babel.config.js"), false, "ESLint-only Babel settings are not exposed as an application Babel config");
assert.doesNotMatch(nextConfig, /babel|compiler/i, "Next keeps its default compiler configuration");
assert.match(nextConfig, /outputFileTracingRoot/, "Next traces production files from this repository rather than an inferred parent workspace");
assert.match(appPage, /from "next\/dynamic"/);
assert.match(appPage, /FeatureLoading/);
assert.match(appPage, /aria-busy="true"/);
assert.match(appPage, /ssr: false/);
assert.match(appPage, /useAppStatePersistence/);
assert.match(appPage, /hasHydratedLocalState \? <CloudSyncController/);
assert.equal(fs.existsSync("components/app-state-persistence-controller.tsx"), true, "browser persistence is separated from the app shell");

const eslintBin = path.join(path.dirname(require.resolve("eslint/package.json")), "bin/eslint.js");
const configCheck = spawnSync(process.execPath, [eslintBin, "--print-config", "app/api/account/delete/route.ts"], {
  cwd: process.cwd(),
  encoding: "utf8",
  timeout: 10000
});
assert.equal(configCheck.status, 0, `ESLint config loads within 10 seconds: ${configCheck.stderr || configCheck.error || ""}`);

const lintCheck = spawnSync(process.execPath, [eslintBin, "app", "components", "lib", "middleware.ts", "--ext", ".js,.jsx,.ts,.tsx", "--max-warnings=0"], {
  cwd: process.cwd(),
  encoding: "utf8",
  timeout: 30000
});
assert.equal(lintCheck.status, 0, `ESLint completes within 30 seconds: ${lintCheck.stderr || lintCheck.error || ""}`);

for (const required of ["npm ci", "npm test", "tsc --noEmit", "npm run lint", "git diff --check", "npm run migrations:check", "npm run secrets:check", "npm run build", "npm audit --omit=dev"]) {
  assert.match(workflow, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `CI includes ${required}`);
}
assert.match(workflow, /cache: npm/);
assert.match(workflow, /cancel-in-progress: true/);
assert.match(workflow, /timeout-minutes: 15/);
assert.match(workflow, /node-version: 22/);
assert.match(workflow, /browser-chromium:\n\s+needs: quality/);
assert.match(workflow, /browser-webkit:\n\s+needs: quality/);
assert.match(workflow, /npx playwright install --with-deps chromium/);
assert.match(workflow, /npm run test:e2e/);
assert.match(workflow, /npx playwright install --with-deps webkit/);
assert.match(workflow, /npm run test:e2e:webkit/);
assert.match(workflow, /npm audit --omit=dev --audit-level=high/, "CI blocks actionable high-severity production dependency findings");
assert.doesNotMatch(workflow, /secrets\./i, "CI quality checks do not require production secrets");

assert.match(playwrightConfig, /const port = 3417/);
assert.match(playwrightConfig, /npm run build && npm run start/);
assert.match(playwrightConfig, /name: "webkit-core"/);
assert.match(playwrightConfig, /testMatch: \[[^\]]*"\*\*\/tcc-webkit-core\.spec\.ts"/);
assert.match(playwrightConfig, /"\*\*\/treadmill-restoration\.spec\.ts"/);
assert.match(playwrightConfig, /reducedMotion: "reduce"/);
assert.match(playwrightConfig, /trace: "retain-on-failure"/);
assert.match(playwrightConfig, /video: "retain-on-failure"/);
for (const ignoredArtifact of ["playwright-report/", "test-results/", "blob-report/"]) {
  assert.match(gitignore, new RegExp(ignoredArtifact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
}

assert.match(loading, /aria-busy="true"/);
assert.match(loading, /aria-live="polite"/);
assert.match(errorBoundary, /"use client"/);
assert.match(errorBoundary, /Try again/);
assert.match(errorBoundary, /Go to dashboard/);
assert.doesNotMatch(errorBoundary, /error\.message|error\.stack|console\.error/, "recoverable UI never leaks error details");
assert.match(globalError, /<html lang="en">/);
assert.match(globalError, /<body/);
assert.match(globalError, /Try again/);
assert.doesNotMatch(globalError, /@\/|AppState|error\.message|error\.stack/);
assert.match(notFound, /Go to dashboard/);

for (const header of ["Content-Security-Policy-Report-Only", "X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options", "Strict-Transport-Security", "Permissions-Policy"]) {
  assert.match(nextConfig, new RegExp(header));
}
assert.match(nextConfig, /camera=\(self\)/);
assert.match(nextConfig, /source: "\/sw\.js"/);
assert.match(nextConfig, /const serviceWorkerContentSecurityPolicy = \[/, "the service worker has an explicit connection policy");
assert.match(nextConfig, /`connect-src 'self'\$\{supabaseOrigin \? ` \$\{supabaseOrigin\} \$\{supabaseWebSocketOrigin\}` : ""\}`/, "the worker may connect only to self and the configured Supabase origins");
assert.match(nextConfig, /Content-Security-Policy", value: serviceWorkerContentSecurityPolicy/, "the worker receives the connection-capable enforced policy");
assert.doesNotMatch(nextConfig, /Content-Security-Policy", value: "default-src 'self'; script-src 'self'"/, "the worker no longer inherits a self-only connect policy");
assert.doesNotMatch(layout, /maximumScale|userScalable/, "viewport leaves browser and pinch zoom enabled");
assert.match(serviceWorker, /event\.request\.mode === "navigate"/, "service-worker app-shell fallback is limited to document navigation");
assert.match(serviceWorker, /isDocumentNavigation \? fetch\(event\.request\)\.catch\(\(\) => caches\.match\("\/"\)\) : fetch\(event\.request\)/, "failed API and data requests preserve network failure semantics");
assert.doesNotMatch(serviceWorker, /cached \|\| caches\.match\("\/"\)/, "non-navigation requests never fall back to cached app-shell HTML");
assert.match(serviceWorker, /cacheableAsset[\s\S]*catch\(\(\) => caches\.match\(event\.request\)\)/, "static assets may fall back only to their own cached response");
assert.match(e2eFixtures, /page\.route\("\*\*\/api\/body-checkins\/\*\*\/photos\/\*\*"[\s\S]*method\(\) !== "GET"[\s\S]*front[\s\S]*side[\s\S]*back/, "browser fixtures intercept authenticated private-photo GET requests");

assert.match(migrationCheck, /MIGRATION_BASE_REF/);
assert.match(migrationCheck, /Duplicate migration timestamp/);
assert.match(migrationCheck, /Historical migration changes are not allowed/);
assert.match(secretCheck, /NEXT_PUBLIC_/);
assert.match(secretCheck, /\.env\.local/);
assert.match(engineeringDoc, /immutable/);
assert.match(engineeringDoc, /direct ESLint CLI/);
assert.match(engineeringDoc, /Next 15/);
assert.match(engineeringDoc, /Node `22\.x` is the canonical/);
assert.match(engineeringDoc, /test:e2e:webkit/);

console.log("engineering foundation tests passed");
