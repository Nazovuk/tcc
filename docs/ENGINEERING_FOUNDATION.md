# Engineering Foundation

## Local quality gates

Run the following before opening a pull request:

```bash
npm test
npx tsc --noEmit --pretty false
npm run lint
git diff --check
npm run migrations:check
npm run secrets:check
npm audit --omit=dev --audit-level=high
npm run build
```

`npm run lint` is non-interactive and uses the direct ESLint CLI against `app`, `components`, `lib`, and `middleware.ts`. The checked-in configuration uses Babel's TypeScript parser and the stable React Hooks rule, avoiding the Next 14 plugin stack that can hang during configuration loading. Build output, public assets, tests, and validation scripts are excluded from application linting.

## CI and merge requirements

GitHub Actions runs the same checks with `npm ci`, Node 22, npm cache, no production secrets, and cancellation of superseded runs. The production-only audit gate is `npm audit --omit=dev --audit-level=high`; it blocks actionable high-severity production dependencies and does not suppress advisories broadly. Configure GitHub branch protection for `main` manually:

- require the `Quality / quality` status check before merging;
- require a current branch and at least one approving review;
- restrict direct pushes and force pushes;
- require conversation resolution.

Node `22.x` is the canonical local, CI and Vercel runtime. The root `package.json` engine pin selects the supported Vercel 22.x runtime instead of the platform default. Broad browser coverage remains Chromium through `npm run test:e2e`; `npm run test:e2e:webkit` is the bounded WebKit CORE compatibility gate, including the focused timed-treadmill save/reopen regression, and intentionally has no visual baselines. WebKit closes the engine-level gap but does not claim physical iOS Safari/PWA, camera permission, safe-area, background-suspension or OAuth redirect equivalence.

The hosted browser jobs prioritise the existing Ubuntu HTTPS archive entry in the runner's APT mirror list after repeated Azure archive package-download timeouts. This changes only transport preference on the disposable runner; repository suites, package signature verification, browser tests and the 15-minute job boundary remain intact. The mirror entries are provided by [GitHub runner image configuration](https://github.com/actions/runner-images/blob/main/images/ubuntu/scripts/build/configure-apt-sources.sh).

## Error recovery

Startup authentication has a five-second total SDK budget, including initialisation, token refresh and retries. Root middleware verifies the owner with one server-confirmed `getUser` operation. A transient verification failure returns a non-cacheable unavailable response without applying staged cookie changes; protected APIs retain the canonical owner guard. The client access check has a twelve-second network budget and a keyboard-operable retry. Neither recovery path clears canonical local data or mounts private state while verification is unavailable.

The root App Router boundaries are intentionally generic. `app/loading.tsx` announces loading without fake data. `app/error.tsx` provides retry and dashboard navigation without exposing an error message, stack, provider response, or user data. `app/global-error.tsx` is self-contained so it can recover even if the root layout or AppState fails. `app/not-found.tsx` provides the branded safe fallback.

## Security headers and CSP rollout

All routes receive `X-Content-Type-Options`, strict cross-origin referrer policy, clickjacking protection, HSTS, and a restrictive permissions policy. CSP begins in **Report-Only** mode so it cannot disrupt sign-in, the PWA, or private media while production violations are observed.

The policy permits only the origins currently required by the product:

- `self`, `data:`, and `blob:` for the application shell, locally prepared photos, avatars, and service worker;
- the configured Supabase origin and WebSocket origin for authenticated browser access;
- `https://lh3.googleusercontent.com` for the signed-in Google avatar;
- `camera=(self)` because check-ins support camera capture.

Gemini, OpenAI, Google Health, OAuth token exchange, service-role access, and credential encryption are server-side and deliberately do not receive browser CSP allowances. Next.js currently needs inline scripts and styles, so the report-only policy documents `'unsafe-inline'`; this should be revisited during the framework-upgrade/security-hardening pass. `sw.js` receives a small enforced service-worker CSP and no-cache header.

Before enforcing the main CSP, review browser developer-tool reports during production QA, validate Google sign-in, Supabase realtime/auth, camera capture, private photo retrieval, and PWA installation. There is intentionally no central CSP reporting endpoint yet, so this pass does not claim Vercel collects CSP reports. A nonce CSP is not introduced here because official Next.js guidance notes that nonces force dynamic rendering and remove static/CDN benefits.

## Migration rules

Supabase migrations already applied to an environment are immutable. Corrections must be additive migrations with a later timestamp. New migrations should be idempotent where practical; destructive migrations require a documented backup and rollback plan before application.

`npm run migrations:check` validates filenames, duplicate timestamps/names, local corrective-migration references, and, when `MIGRATION_BASE_REF` is set, rejects modified, deleted, or renamed migrations relative to the protected branch. CI sets this reference automatically. It does not connect to Supabase.

## Secret handling

Only explicitly browser-safe configuration may use the `NEXT_PUBLIC_` prefix. Supabase service-role credentials, Google OAuth secrets, provider keys, and encryption keys stay server-only. `.env.local` remains ignored; `.env.example` uses placeholders only. Do not log raw tokens, credentials, cookies, provider prompts, or private health/body data.

`npm run secrets:check` rejects tracked environment files other than `.env.example`, checks that `.env.local` is ignored, searches tracked files for common credential literal patterns, and rejects sensitive server configuration names with a `NEXT_PUBLIC_` prefix. It is a lightweight guard, not a replacement for GitHub/Vercel secret scanning or incident response.

## Runtime dependency security

Current runtime: Next 15.5.28 (Maintenance LTS), React 18.3.1, App Router, Supabase SSR cookies, route handlers, middleware, and a custom service worker. Next 15.5.28 supports React 18.2+ through its published peer range, so this security maintenance update does not force an unrelated React migration.

Next pins older PostCSS and optionally installs Sharp. TCC overrides only those nested production paths to PostCSS 8.5.25 and Sharp 0.35.5, the versions required to clear their respective production audit advisories. The existing PostCSS range resolves source-map-js 1.2.2 in the lockfile. These versions are verified by `npm ls` and the production audit gate. Do not remove these overrides unless a later supported Next release absorbs equivalent or newer fixes. The October 2026 maintenance resolves [Next image processing](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [Server Actions](https://github.com/advisories/GHSA-p3m5-59mp-jv5r), [Sharp/librsvg](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) and [source-map-js](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) advisories without a Next major or React upgrade.

Any future Next major upgrade remains a dedicated change: audit dynamic request APIs, middleware, Supabase SSR, callbacks, route handlers, PWA behaviour, auth redirects, caching, and Vercel runtime logs before release. Use the official [Next 15 guide](https://nextjs.org/docs/app/guides/upgrading/version-15) and retain the full quality suite as the release gate.
