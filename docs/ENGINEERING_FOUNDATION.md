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
npm run build
```

`npm run lint` is non-interactive and uses the direct ESLint CLI against `app`, `components`, `lib`, and `middleware.ts`. The checked-in configuration uses Babel's TypeScript parser and the stable React Hooks rule, avoiding the Next 14 plugin stack that can hang during configuration loading. Build output, public assets, tests, and validation scripts are excluded from application linting.

## CI and merge requirements

GitHub Actions runs the same checks with `npm ci`, Node 20, npm cache, no production secrets, and cancellation of superseded runs. Configure GitHub branch protection for `main` manually:

- require the `Quality / quality` status check before merging;
- require a current branch and at least one approving review;
- restrict direct pushes and force pushes;
- require conversation resolution.

## Error recovery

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

## Next.js upgrade plan

Current runtime: Next 14.2.35, React 18.3.1, App Router, Supabase SSR cookies, route handlers, middleware, and a custom service worker.

Recommended target: **Next 15 latest with React 19**, as a dedicated staged upgrade. Do not jump directly to Next 16 in the first upgrade because Next 15 changes React requirements and makes dynamic request APIs asynchronous. The official [Next 15 guide](https://nextjs.org/docs/app/guides/upgrading/version-15) identifies `cookies`, `headers`, route `params`, and `searchParams` as the primary migration surface; TCC currently uses synchronous `cookies()` in `lib/supabase/server.ts` and should resolve that first.

Suggested sequence:

1. Create an isolated upgrade branch; update Next, React, React DOM, types, and `eslint-config-next` together with the official codemod.
2. Convert request-dependent APIs and audit middleware, Supabase SSR, callbacks, route handlers, PWA/service-worker registration, auth redirects, and dynamic caching.
3. Run the full quality suite plus desktop/mobile browser sign-in, Cloud Sync, Google Health, private media, AI, backup/restore, and PWA QA; compare bundle output and Vercel runtime logs.
4. Roll back by redeploying the previous locked commit if any auth, PWA, caching, or route regression appears.

Expected complexity is medium-high because authentication and route handlers are security-sensitive. No known source blocker was found, but React 19 compatibility and synchronous dynamic API migration must be validated. Expected bundle impact is neutral to modestly positive; measure it rather than assuming.
