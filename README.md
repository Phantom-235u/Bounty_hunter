# Bounty Finder

A personal, local-first web app for discovering, verifying, filtering, and analyzing open-source coding bounties from GitHub and Superteam Earn.

**Advisory & read-only by design:** Bounty Finder never comments on issues, claims bounties, submits work, or opens pull requests.

---

## Features

- **Multi-source ingestion (Adapter pattern):**
  - `github-label` — GitHub search for open issues with `label:"💎 Bounty"` (known spam repos excluded).
  - `github-direct-bounty` — GitHub search for open issues with `label:bounty` (surfaced honestly as `unconfirmed` unless backed by a trusted bot).
  - `superteam-earn` — Live open listings from Superteam Earn's public read-only API (`https://superteam.fun/api/listings`), supporting crypto token rewards (`USDC`, `USDG`, etc.).
- **Trust & repo-health verification:**
  - Exact allow-list bot verification (`algora-pbc[bot]` with `type === "Bot"`), including summing stacked sponsor bounties.
  - Flags look-alike bots, non-bot spoofing, crypto wallet solicitation in unverified comments, very new low-star repos, non-human-only labels (`"AI only allowed - no humans"`, `"Autonomous Agents Only"`), and repos with `>= 20` recent PRs and `0` merged.
  - Tracks both **open** and **closed** linked PRs + assignees so crowded bounties are immediately visible (even when `assignees` is empty).
  - Hides closed issues and issues with a merged fix PR from the default list.
- **Deterministic, config-driven tech stack tagging (no AI):**
  - Tags from repo languages, root files, and `package.json` dependencies first, then narrows multi-stack repos using issue text/file paths.
  - Shows which parts of **MERN** matched (e.g. `MERN (React, Node.js)`).
  - Add new stacks (e.g. `Rust`, `Go`) purely by editing `server/src/config/stackTags.json`.
- **Incremental, rate-limit-friendly sync:**
  - Idempotent PostgreSQL upserts via `UNIQUE (repo, issue_number)`.
  - Skips re-fetching GitHub details for unchanged issues (using `Date.parse()` timestamp comparison).
  - In-memory per-sync caching for repo snapshots and recent PRs.
  - HTTP ETag (`If-None-Match` / `304 Not Modified`) caching when re-checking stored open issues for closures.
  - Graceful `SIGINT`/`SIGTERM` shutdown so interrupted runs mark `sync_runs` cleanly instead of staying stuck in `running`.
- **On-demand AI complexity & solution advice (Phase 5):**
  - Provider-agnostic `analyze()` interface (currently implemented with `@google/genai`, free tier available).
  - Sends bounded, grounded context (issue, key comments, `CONTRIBUTING.md`, filtered repo tree, and up to 3 referenced files that exist in the tree).
  - Prompt-injection defenses: separate `systemInstruction`, `<untrusted_*>` delimiters, and closing-tag neutralization.
  - Double-validated structured JSON output with Zod (`Easy` / `Medium` / `Hard`, reason, summary, skills needed, files to check, approaches, risks, confidence).
  - Cached in PostgreSQL; regenerated only when `issue_updated_at` changes.
  - Protected by a sliding-window rate limiter (`5 req/min`), durable daily request cap, and daily estimated cost cap in PostgreSQL.
- **Desktop web UI with dark mode:**
  - Built with React 19, Vite 8, Tailwind CSS v4, React Router, and TanStack Query v5.
  - Same-origin Vite dev proxy (`/api` → `http://127.0.0.1:3001`) — no wildcard CORS.
  - Defaults to `Verified` open bounties; filter by status, multi-select stack (persisted in `localStorage`), complexity, prize range, sort, search (250ms debounce + `AbortSignal`), and pagination.
  - Class-based dark/light mode toggle persisted in `localStorage`.
  - Safe Markdown rendering via `react-markdown` + `remark-gfm` (no `rehype-raw` / no raw HTML execution) and strict `http:`/`https:` link validation.
  - Runtime Zod validation of all API responses on the client to prevent contract drift.

---

## Tech Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 24 LTS (native TypeScript type stripping + `--env-file`) |
| Language | TypeScript (strict, ESM) |
| Backend | Express 5, `pg` (node-postgres, raw SQL — no ORM), Octokit 5, Zod 4 |
| Database | Local PostgreSQL (schema in `server/db/schema.sql`) |
| AI | Google Gemini API via `@google/genai` (behind a swappable `AnalyzeFn`) |
| Frontend | React 19, Vite 8, Tailwind CSS v4, React Router, TanStack Query v5, `react-markdown`, Zod 4 |
| Testing | Vitest 5 & Supertest 7 |

---

## Architecture

```
GitHub Search / Repo APIs ──┐
                            ├──► Source Adapters ──► Verify & Classify ──► PostgreSQL
Superteam Earn API ─────────┘                                                  │
                                                                               ▼
React UI (localhost:5173) ◄── Vite /api Proxy ──► Express 5 API (127.0.0.1:3001)
                                                        │
                                                        ▼ (on demand, cached)
                                                  Context Builder ──► Gemini API
```

---

## Project Structure

```text
bounty_hunter/
├── client/                         React + Vite frontend (separate package.json)
│   ├── src/
│   │   ├── components/
│   │   │   ├── AnalysisCard.tsx    AI analysis trigger, display, & complexity badge
│   │   │   ├── StatusBadge.tsx     Verified / Unconfirmed / Suspicious pill
│   │   │   └── ThemaToogle.tsx     Dark / light mode toggle (persisted)
│   │   ├── lib/
│   │   │   ├── api.ts              Typed fetch helpers + Zod response schemas
│   │   │   └── format.ts           Currency (fiat & crypto), age, date, URL checks
│   │   ├── pages/
│   │   │   ├── BountyListPage.tsx  Filters, search, stack chips, cards, pagination
│   │   │   └── BountyDetailPage.tsx Prize, reasons, AI card, safe Markdown, PRs
│   │   ├── App.tsx                 Shell, header, live last-sync status, routes
│   │   ├── index.css               Tailwind v4 + class-based dark variant
│   │   └── main.tsx                QueryClientProvider + BrowserRouter
│   └── vite.config.ts              /api proxy -> http://127.0.0.1:3001
├── server/                         Express API & sync scripts (separate package.json)
│   ├── db/
│   │   └── schema.sql              bounties, http_cache, sync_runs, analyses, ai_usage
│   ├── src/
│   │   ├── config/
│   │   │   └── stackTags.json      Declarative tech stack rules
│   │   ├── jobs/
│   │   │   ├── migrate.ts          Idempotent schema runner
│   │   │   └── sync.ts             Multi-source sync + incremental closure re-checks
│   │   ├── queries/
│   │   │   ├── analyses.ts         Analysis cache & daily AI usage queries
│   │   │   ├── bounties.ts         Upsert, open refs, ETag cache, sync run logs
│   │   │   ├── bountiesRead.ts     Filtered/sorted/paginated reads + health query
│   │   │   └── db.ts               PostgreSQL Pool factory
│   │   ├── routes/
│   │   │   ├── bounties.ts         GET /api/bounties, GET /:id, POST /:id/analyze
│   │   │   └── health.ts           GET /api/health
│   │   ├── services/
│   │   │   ├── analysisContext.ts  Bounded repo context builder + fence sanitizer
│   │   │   ├── analyze.ts          Swappable AnalyzeFn + Gemini adapter + Zod schema
│   │   │   ├── classify.ts         Config-driven stack classifier (+ .test.ts)
│   │   │   ├── rateLimit.ts        Sliding-window in-memory rate limiter
│   │   │   └── verify.ts           Bot allow-list & repo-health verifier (+ .test.ts)
│   │   ├── sources/
│   │   │   ├── github.ts           GitHub issue search adapter
│   │   │   ├── githubDetails.ts    Comments, repo snapshots, PR matching, ETags
│   │   │   ├── superteam.ts        Superteam Earn public API adapter
│   │   │   └── types.ts            Shared RawBounty & BountySource contract
│   │   ├── app.ts                  Express app factory (no listen() for Supertest)
│   │   ├── app.test.ts             API integration tests (Supertest)
│   │   └── index.ts                Server entrypoint (binds to 127.0.0.1)
│   └── tsconfig.json               Strict TS config for Node 24 type stripping
├── .env.example                    Safe environment variable template
└── .gitignore                      Excludes .env, node_modules, dist, .agents
```

---

## Prerequisites

- **Node.js** `v24+` (uses native TypeScript type stripping, `--env-file`, and `--watch`)
- **PostgreSQL** running locally
- **GitHub Fine-Grained Personal Access Token** (read-only, **Public repositories** only — no write permissions)
- **Gemini API Key** *(optional — needed only for `POST /api/bounties/:id/analyze`; free tier available from Google AI Studio)*

---

## Setup

### 1. Install dependencies

`server/` and `client/` intentionally have separate `package.json` files for dependency isolation:

```powershell
cd server
npm install

cd ..\client
npm install
```

### 2. Create the PostgreSQL database

```powershell
createdb -U postgres bounty_finder
```

### 3. Configure environment variables

Copy `.env.example` to `.env` in the repository root and fill in your values (never commit `.env`):

```dotenv
GITHUB_TOKEN=github_pat_your_read_only_token
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/bounty_finder

# Express API port (optional, defaults to 3001)
PORT=3001

# Gemini API (optional — required only for AI analysis)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite

# Safety caps for POST /api/bounties/:id/analyze
AI_DAILY_MAX_REQUESTS=30
AI_DAILY_CAP_USD=0.50
```

### 4. Apply the database schema

```powershell
cd server
npm run migrate
```

The schema is idempotent (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`) and safe to re-run.

### 5. Sync real bounties

```powershell
cd server
npm run sync
```

To force re-fetching details for already-stored open GitHub issues (ignoring `updatedAt` skips):

```powershell
npm run sync -- --force
```

### 6. Start the app

Run in two separate terminals:

**Terminal 1 (API — `http://127.0.0.1:3001`):**
```powershell
cd server
npm run dev
```

**Terminal 2 (Frontend — `http://localhost:5173`):**
```powershell
cd client
npm run dev
```

---

## Available Scripts

### `server/`

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express API with Node `--watch` and `--env-file=../.env` |
| `npm run start` | Start Express API without watch mode |
| `npm run migrate` | Apply `server/db/schema.sql` to PostgreSQL |
| `npm run sync` | Sync GitHub + Superteam Earn bounties incrementally |
| `npm run sync -- --force` | Force re-fetch of GitHub details for all matched open issues |
| `npm run typecheck` | Run `tsc --noEmit` (Node strips types without checking them) |
| `npm test` | Run Vitest unit & Supertest integration tests (`30` tests) |

### `client/`

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server with `/api` proxy |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run lint` | Run ESLint |
| `npm run preview` | Preview built production bundle |

---

## API Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /api/health` | Returns server status, `lastSuccessfulSyncAt`, and `itemsFetched` |
| `GET /api/bounties` | Open, unmerged bounties. Query params: `status` (`verified` \| `unconfirmed` \| `suspicious` \| `all`, default `verified`), `stack` (comma-separated or repeated), `complexity` (`Easy` \| `Medium` \| `Hard`), `minPrize`, `maxPrize`, `search`, `sort` (`updated_desc` \| `updated_asc` \| `prize_desc` \| `prize_asc` \| `created_desc`), `page` (default `1`), `limit` (`1..50`, default `20`) |
| `GET /api/bounties/:id` | Full bounty details, verification reasons, `linkedPrs`, and cached `analysis` (`null` if not rated yet) |
| `POST /api/bounties/:id/analyze` | Returns cached analysis if `issue_updated_at` matches; otherwise checks AI config (`503`), rate limit (`429` + `Retry-After`), and daily caps (`429`), then runs AI analysis, logs usage, and caches the result |

---

## Extending the App

### Adding a new tech stack tag

Edit `server/src/config/stackTags.json` — no TypeScript changes required:

```json
{
  "Rust": {
    "languages": ["Rust"],
    "files": ["Cargo.toml"],
    "extensions": [".rs"],
    "keywords": ["rust", "cargo"]
  }
}
```

### Swapping the AI provider

Implement a factory returning `AnalyzeFn` (from `server/src/services/analyze.ts`) that returns Zod-validated `analysisOutputSchema` JSON, then plug it into `createApp(...)` in `server/src/index.ts`.

### Adding a new bounty source

Create a new adapter under `server/src/sources/` returning `RawBounty` (or calling `upsertBounty` directly if it has no GitHub repo structure like `superteam.ts`) and invoke it from `server/src/jobs/sync.ts`.

---

## Security & Safety Design

- **Server-only secrets:** Read-only `GITHUB_TOKEN`, `DATABASE_URL`, and `GEMINI_API_KEY` stay strictly on the server in `.env`.
- **Localhost binding:** Express binds to `127.0.0.1` (not `0.0.0.0`) so it is unreachable from other devices on the same Wi-Fi/LAN.
- **Same-origin dev proxy:** Vite proxies `/api` to avoid wildcard CORS exposure of `POST /api/bounties/:id/analyze`.
- **Injection defenses:** Parameterized SQL everywhere, allow-listed `ORDER BY` columns, Zod validation on all query/path params and LLM outputs, `systemInstruction` + `<untrusted_*>` delimiters around GitHub text, and safe Markdown rendering without raw HTML.
- **Cost & abuse guards:** Sliding-window rate limit (`5 req/min`), durable UTC daily request & cost caps in `ai_usage`, and hard context-size limits (`24,000` chars).

---

## Important Real-World Caveats

- **Algora bounty board shutdown (2026):** Algora wound down its bounty marketplace and pivoted to recruiting; old `algora-pbc[bot]` comments remain on older GitHub issues and their payout docs links now return `404`. Always confirm with a repo maintainer before working on an older Algora-tagged issue.
- **Verification ≠ guaranteed payout:** Always verify manually before coding that the issue is active, the project permits AI-assisted contributions, and the payout method works in your country (including fees and tax obligations).
- **No Stripe self-serve in India:** Platforms that rely solely on Stripe Connect onboarding may be blocked for individual Indian developers; check payout eligibility before investing time. For crypto payouts (e.g. USDC on Superteam Earn), verify applicable local tax/compliance rules.
- **Free-tier AI privacy:** On Gemini's free tier, sent text may be used to improve Google's products — this app only sends **public** repository and issue content.
