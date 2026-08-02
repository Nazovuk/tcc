# Browser QA

TCC uses a Chromium-only Playwright suite for browser smoke, responsive layout,
keyboard/dialog behaviour, axe accessibility checks, and a small visual baseline.

Run `npm run test:e2e` after the normal Node 22 quality checks. Use
`npm run test:e2e:update` only after reviewing an intentional visual change.

The suite starts a production build on the isolated local port `3417`, writes a
synthetic `tcc-state-v1` payload before navigation, and mocks only Health and
AI status endpoints. It does not use real credentials, invoke AI analysis,
read private photos, or write Supabase data.

Playwright reports, videos, traces, and failure screenshots are ignored. Approved
visual baselines under `e2e/` are intentionally versioned.

The automated viewport matrix is 320x568, 390x844, 768x1024, 1024x768, and
1440x900, with reduced motion and responsive reflow at the small mobile width.
Playwright does not emulate OS text-size settings with release-grade fidelity;
manual release QA still covers physical iOS Safari/PWA safe areas, Android
Chrome, assistive technology, text scaling, and production OAuth.
