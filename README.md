# Transformation Command Center (TCC)

Personal fitness and training tracker built with Next.js 15, React 18, TypeScript, Tailwind CSS, and optional Supabase cloud sync.

<table>
  <tr>
    <td align="center"><img src="./docs/screenshots/today.png" alt="TCC Today screen" width="280" /><br /><sub><strong>Today</strong> — active workout &amp; health</sub></td>
    <td align="center"><img src="./docs/screenshots/progress.png" alt="TCC Progress screen" width="280" /><br /><sub><strong>Progress</strong> — strength, body &amp; consistency</sub></td>
    <td align="center"><img src="./docs/screenshots/body.png" alt="TCC Body screen" width="280" /><br /><sub><strong>Body</strong> — check-ins &amp; measurements</sub></td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
  UI["Next.js 15 App (local-first)"] --> Local["Browser Storage & Backup Export"]
  UI -. optional .-> Supa["Supabase Auth / Postgres / Private Storage"]
  UI -. optional BYOK .-> AI["AI Coach (Gemini / OpenAI)"]
  UI -. optional .-> GH["Google Health OAuth (server-side)"]
```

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

## Self-Hosting / Bring Your Own Keys

This repository includes no shared database, storage, or managed AI quota (`TCC_MANAGED_AI_ENABLED=false` by default). To self-host, create your own Supabase project, copy `.env.example` to `.env.local`, and provide your own Supabase keys, `TCC_OWNER_USER_ID`, `AI_PROVIDER_ENCRYPTION_KEY`, optional personal AI keys (`GEMINI_API_KEY` or `OPENAI_API_KEY`), and optional Google Health OAuth credentials.

## Contact

Privacy and general inquiries: `info@biznescope.com`

## License

MIT — see [LICENSE](./LICENSE).
