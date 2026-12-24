# Transformation Command Center (TCC)

Personal fitness and training tracker built with Next.js 15, React 18, TypeScript, Tailwind CSS, and optional Supabase cloud sync.

## Features

- Local-first workout tracking, rescheduling, progression tracking, and training activity views.
- Programme hub and body check-in / measurement analytics.
- Optional Supabase authentication, cloud sync, and private progress photo storage.
- Optional server-side AI Coach and Google Health integrations.
- Client-side backup export and restore.

## Repository Structure

- `app/` — Next.js App Router pages, legal routes, and API endpoints.
- `components/` — UI components.
- `lib/` — Core workout, progression, sync, and provider helpers.
- `supabase/` — Database migrations and security policies.
- `scripts/` — Migration and secret-safety verification scripts.
- `tests/` — Unit and integration tests.
- `docs/` — Product rules and roadmap documentation.

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Populate `.env.local` only with your own keys. Never commit real credentials.

## Verification

```bash
npm run lint
npm test
npm run migrations:check
npm run secrets:check
npm run build
```

End-to-end tests:

```bash
npm run test:e2e
```

## Contact

Privacy and general inquiries: `info@biznescope.com`

## License

MIT — see [LICENSE](./LICENSE).
