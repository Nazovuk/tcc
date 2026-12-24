# Transformation Command Center (TCC)

**Local-first workout tracking, progression management, and body analytics platform**

A personal training application built with Next.js 15, React 18, TypeScript, and Tailwind CSS. Supports local-first storage by default with optional Supabase cloud sync, BYOK AI Coach, and Google Health integration.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Build](https://img.shields.io/badge/build-passing-brightgreen.svg)

## Preview

<table>
  <tr>
    <td align="center"><img src="./docs/screenshots/today.png" alt="TCC Today screen" width="280" /><br /><sub><strong>Today</strong> — active workout &amp; health</sub></td>
    <td align="center"><img src="./docs/screenshots/progress.png" alt="TCC Progress screen" width="280" /><br /><sub><strong>Progress</strong> — strength, body &amp; consistency</sub></td>
    <td align="center"><img src="./docs/screenshots/body.png" alt="TCC Body screen" width="280" /><br /><sub><strong>Body</strong> — check-ins &amp; measurements</sub></td>
  </tr>
</table>

## Features

- **Workout Execution** - Active session view with rest timer, target weights, and completion tracking
- **Progression Engine** - Rule-based load progression, workout rescheduling, and training activity history
- **Body Analytics** - Baseline assessment, dated check-ins, waist/weight trends, and optional private photos
- **Local-First & Backup** - Browser storage by default with client-side JSON/CSV export and restore
- **Optional Cloud & BYOK** - Optional Supabase sync, AI Coach (Gemini/OpenAI), and Google Health OAuth

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 15, React 18, TypeScript, Tailwind CSS |
| Storage / Auth (Optional) | Supabase Auth, PostgreSQL, Private Storage |
| AI / Health (Optional) | Gemini / OpenAI (BYOK), Google Health OAuth |
| Testing | Node test runner, Playwright |

## Project Structure

```text
tcc/
├── app/            # Next.js App Router pages and API routes
├── components/     # UI components and dialogs
├── lib/            # Progression, sync, backup, and provider logic
├── supabase/       # Database migrations and RLS policies
├── scripts/        # Verification and migration checks
├── tests/          # Unit and integration tests
├── docs/           # Product rules, architecture, and screenshots
└── e2e/            # Playwright browser tests
```

```mermaid
flowchart LR
  UI["Next.js 15 App (local-first)"] --> Local["Browser Storage & Backup Export"]
  UI -. optional .-> Supa["Supabase Auth / Postgres / Storage"]
  UI -. optional BYOK .-> AI["AI Coach (Gemini / OpenAI)"]
  UI -. optional .-> GH["Google Health OAuth"]
```

## Quick Start

```bash
cp .env.example .env.local
npm install
npm run dev
npm test
npm run build
```

## License

MIT — see [LICENSE](./LICENSE).
