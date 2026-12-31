# Bounty Finder

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24%20LTS-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0B1220)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pg%20(no%20ORM)-4169E1?logo=postgresql&logoColor=white)
![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm%20Noncommercial%201.0.0-lightgrey.svg)

A **local-first, advisory-only** full-stack web app that aggregates coding bounties and low-competition open-source issues from public APIs (GitHub and Superteam Earn), filters out spam and inactive repos, tags each listing by tech stack without AI, and generates grounded, cached AI complexity & solution estimates on demand.

> **Strictly read-only:** Bounty Finder never comments on issues, claims bounties, submits work, or opens pull requests.

---

## Why I Built This

Hunting open-source bounties by hand wastes hours:
- Spam repos flood GitHub search with fake `$9,000` labels and look-alike bots.
- Real bounty bot comments linger on abandoned repos with 80+ unmerged PRs.
- Issues marked `unassigned` often already have 20+ competing open PRs.
- Platforms shut down or restrict payouts by region (for example, Algora wound down its bounty board in 2026).

Bounty Finder solves those problems with deterministic verification, repo-health checks, transparent competition metrics, and a swappable multi-source adapter architecture — all running privately on your own computer.

---

## Features

- **Star / Bookmark & Personal Tracker (`Saved` tab):**
  - Star any bounty or open-source issue with `☆` / `★`, set a tracker status (`Saved`, `Waiting`, `In progress`, `PR opened`), and keep a personal note (e.g., *"Asked maintainer to assign me"*).
  - Stored in a separate `bookmarks` table so syncs never overwrite your notes, and closed/merged items stay visible inside **`Saved`**.
- **Open-source contribution mode (`Bounties | Open Source`):**
  - Tracks regular unpaid contribution issues (`GITHUB_OSS_LABELS`, default `good first issue,help wanted`; toggle with `ENABLE_OSS`) separately via a `kind` column (`'bounty' | 'contribution'`).
  - Evaluates repo health without requiring a payout bot comment, highlights **Beginner-friendly** labels, and puts the **Difficulty (AI rating)** filter (`Easy` / `Medium` / `Hard`) front and center.
- **Search what *you* want (configurable via `.env` & JSON):**
  - Configure GitHub bounty labels (`GITHUB_BOUNTY_LABELS`), excluded spam repos (`GITHUB_EXCLUDED_REPOS`), search depth (`GITHUB_MAX_PAGES`), and whether to include Superteam Earn (`ENABLE_SUPERTEAM`).
  - Add any tech stack (`MERN`, `Python`, `C++`, `Rust`, `Go`, `Java`, or your own!) in `server/src/config/stackTags.json` — the UI filter pills update automatically via `GET /api/meta` (**single source of truth**).
- **Trust & repo-health verification (no blind label trust):**
  - Allow-list bot check (`algora-pbc[bot]` with `type === "Bot"`), including summing stacked sponsor bounties.
  - Flags look-alike bots, non-bot spoofing, unverified crypto wallet solicitation, very new low-star repos, non-human-only labels (`"AI only allowed - no humans"`), and repos with `>= 20` recent PRs and `0` merged.
  - Tracks **open PRs**, **closed PR attempts**, and **assignees** separately so real competition is obvious at a glance.
  - Hides closed issues and issues with a merged fix PR.
- **Deterministic stack classification (zero AI cost):**
  - Classifies from repo languages, dependency files, and `package.json` dependencies first, then narrows multi-stack repos using issue text and file paths.
  - Shows which parts of **MERN** matched (e.g., `MERN (React, Node.js)`).
- **Incremental, rate-limit-friendly sync:**
  - Idempotent PostgreSQL upserts (`UNIQUE (repo, issue_number)`).
  - Skips unchanged GitHub issues using UTC timestamp comparisons.
  - Per-sync in-memory caching for repo snapshots and recent PRs.
  - Persistent HTTP **ETag** caching (`If-None-Match` / `304 Not Modified`) when re-checking stored open issues for closures.
  - Graceful `SIGINT` / `SIGTERM` handling so interrupted syncs never stay stuck in `running`.
- **On-demand, grounded AI analysis:**
  - Provider-agnostic `AnalyzeFn` interface (implemented with Google Gemini via `@google/genai`, free tier supported).
  - Sends bounded context (issue, key comments, `CONTRIBUTING.md`, filtered repo tree, and up to 3 referenced files that exist in the tree).
  - Prompt-injection defenses: separate `systemInstruction`, `<untrusted_*>` delimiters, and closing-tag neutralization.
  - Double-validated JSON output via Zod (`Easy` / `Medium` / `Hard`, reason, summary, skills, files to check, approaches, risks, confidence).
  - Cached in PostgreSQL; regenerates only when `issue_updated_at` changes.
  - Protected by a sliding-window rate limiter (`5 req/min`), durable UTC daily request cap, and daily estimated spend cap.
- **Polished minimalist UI (Day & Night modes):**
  - Two monochrome themes switched from the header and persisted in `localStorage`:
    - **Day:** Richer neutral greys with softer off-white cards to avoid glare.
    - **Night:** Balanced soft charcoal (`#171717` / `#1f1f1f`) for comfortable dark browsing.
  - Clickable live stats strip (`Open`, `Verified`, `Unconfirmed`, `Suspicious`).
  - Defaults to `Verified`; filter by status, source, multi-select stack (remembered in `localStorage`), complexity, prize range, sort, debounced search (`250ms` + `AbortSignal`), and pagination.
  - Formats both fiat (`USD`) and crypto tokens (`USDC`, `USDG`, `SOL`) safely.
  - Renders untrusted Markdown safely with `react-markdown` + `remark-gfm` (no raw HTML execution) and strict `http:` / `https:` URL checks.
  - Validates all API responses at runtime with Zod to prevent frontend/backend contract drift.
  - One-click **Workspace** actions on GitHub bounties: `Open in VS Code` (`vscode://` clone deep link), `github.dev ↗` (instant browser IDE), and `Copy git clone` — with strict `owner/repo` validation and zero server-side shell execution.

---

## Screenshots

> **Live preview unavailable** — Bounty Finder is a local-first app that runs with your own PostgreSQL database and read-only GitHub token.

![Bounty Finder list view (Day mode)](docs/list-day.png)
![Bounty Finder list view (Night mode)](docs/list-night.png)
![Bounty Finder detail view and AI complexity analysis](docs/detail-analysis.png)

---

## Architecture

```text
GitHub Search / Repo APIs ──┐
                            ├──► Source Adapters ──► Verify & Classify ──► PostgreSQL
Superteam Earn Public API ──┘                                                  │
                                                                               ▼
React UI (localhost:5173) ◄── Vite /api Proxy ──► Express 5 API (127.0.0.1:3001)
                                                        │
                                                        ▼ (on demand, cached)
                                                  Context Builder ──► Gemini API
```

### Engineering & System Design Highlights

| Concern | Decision | Why |
| --- | --- | --- |
| Package isolation | Separate `client/package.json` and `server/package.json` | Prevents frontend bundlers from importing server-only packages (`pg`, secrets) and decouples upgrades |
| API contract drift | Zod validation on both Express inputs and React fetches | Catches schema mismatches loudly at the boundary instead of rendering `undefined` |
| Money & time storage | `NUMERIC(12, 2)` and `TIMESTAMPTZ` | Avoids floating-point rounding bugs and IST/UTC timezone bugs |
| Array filtering | PostgreSQL `GIN` index on `stack_tags` | Fast inverted-index lookup for read-heavy multi-stack queries |
| Dynamic sorting | Allow-listed `ORDER BY` map + unique `id` tie-breaker | Blocks SQL injection and prevents duplicate/skipped items across pages |
| Trust verification | Exact bot allow-list (fail-closed) + repo-health signals | Prevents renamed/look-alike scam bots from sneaking in as verified |
| Network exposure | Bind Express to `127.0.0.1` + Vite same-origin `/api` proxy | Keeps API and paid AI route unreachable from other devices or random browser tabs |
| AI safety & cost | Separate `systemInstruction`, `<untrusted_*>` fences, Zod double-check, DB cache, rate limit, durable `ai_usage` table | Limits prompt injection, blocks malformed output, and caps spending across restarts |

---

## Quick Start (5 Minutes)

### Prerequisites
- **Node.js 24+** (uses native TypeScript type stripping, `--env-file`, and `--watch`)
- **PostgreSQL** running locally
- **GitHub Fine-Grained Personal Access Token** (read-only, **Public repositories** only — zero write permissions)
- **Gemini API Key** *(optional — only required for AI analysis; free tier available at [Google AI Studio](https://aistudio.google.com/apikey))*

### 1. Clone & install

```powershell
git clone https://github.com/Phantom-235u/Bounty_hunter.git
cd Bounty_hunter

cd server
npm install

cd ..\client
npm install
```

### 2. Create the database

```powershell
createdb -U postgres bounty_finder
```

### 3. Configure `.env`

Copy `.env.example` to `.env` in the repo root and fill in your values (never commit `.env`):

```dotenv
GITHUB_TOKEN=github_pat_your_read_only_token
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/bounty_finder

# Customize what npm run sync searches for (optional)
GITHUB_BOUNTY_LABELS=💎 Bounty,bounty
GITHUB_OSS_LABELS=good first issue,help wanted
ENABLE_OSS=true
GITHUB_EXCLUDED_REPOS=ClankerNation/OpenAgents,UnsafeLabs/Bounty-Hunters
GITHUB_MAX_PAGES=1
ENABLE_SUPERTEAM=true

# Express API port (optional)
PORT=3001

# AI analysis (optional)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
AI_DAILY_MAX_REQUESTS=30
AI_DAILY_CAP_USD=0.50
```

### 4. Apply schema & sync real bounties

```powershell
cd server
npm run migrate
npm run sync
```

*(Pass `-- --force` to re-fetch GitHub details even for issues whose `updated_at` has not changed.)*

### 5. Run the API & frontend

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

Open **`http://localhost:5173`** in your browser.

---

## Customize It for Your Own Stack

### Track different GitHub labels or exclude noisy repos
Edit `.env` — no code changes needed:
```dotenv
GITHUB_BOUNTY_LABELS=bounty,cash-reward,paid
GITHUB_EXCLUDED_REPOS=owner/spam-repo
GITHUB_MAX_PAGES=2
ENABLE_SUPERTEAM=false
```
Then run `npm run sync` inside `server/`.

### Add a new tech stack tag
Add an entry to `server/src/config/stackTags.json` — the backend classifier **and** frontend filter pills both read it automatically via `GET /api/meta`:

```json
{
  "TypeScript": {
    "languages": ["TypeScript"],
    "files": ["tsconfig.json"],
    "extensions": [".ts", ".tsx"],
    "keywords": ["typescript"]
  }
}
```

### Swap the AI provider
Implement a factory returning `AnalyzeFn` in `server/src/services/analyze.ts` (matching `analysisOutputSchema`) and pass it into `createApp(...)` in `server/src/index.ts`.

### Add a new bounty source (multiple sites in one sync)
One `npm run sync` run automatically scans **all** configured sources in sequence with per-source fault isolation — if one platform goes down, the others still finish syncing.

To add another supported site (e.g., Opire, Polar, Bugcrowd):
1. Confirm the site is active and offers a **public API or official GitHub bot** (arbitrary HTML scraping is intentionally avoided because it breaks easily and cannot verify funding trust).
2. Create a Zod-validated adapter under `server/src/sources/` following `types.ts` (or `superteam.ts` for non-GitHub feeds).
3. Call it from `server/src/jobs/sync.ts`. The UI source filter and counts update automatically via `GET /api/meta`.

---

## API Reference

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Server status, `lastSuccessfulSyncAt`, and `itemsFetched` |
| `GET /api/meta` | Dynamic stack options, active sources, `kindCounts`, and open status stats. Supports `kind` (`bounty`, `contribution`, `all`) |
| `GET /api/bounties` | Open, unmerged items. Supports `kind`, `status`, `source`, `stack`, `complexity`, `minPrize`, `maxPrize`, `search`, `sort`, `page`, `limit` (`1..50`) |
| `GET /api/bounties/:id` | Full detail, verification reasons, `linkedPrs`, and cached `analysis` |
| `PUT /api/bounties/:id/bookmark` | Saves or updates a bookmark (`trackStatus`, `note`) |
| `DELETE /api/bounties/:id/bookmark` | Removes a bookmark |
| `POST /api/bounties/:id/analyze` | Returns cached analysis if `issue_updated_at` matches; otherwise enforces AI config (`503`), rate limit (`429` + `Retry-After`), and daily caps (`429`) before calling the LLM |

---

## Tests & Quality Checks

```powershell
# Server: strict typecheck + Vitest & Supertest suite (41 tests)
cd server
npm run typecheck
npm test

# Client: TypeScript check + production build + lint
cd ..\client
npm run build
npm run lint
```

---

## Honest Real-World Caveats

- **Not affiliated:** Bounty Finder is an independent tool and is not affiliated with or endorsed by GitHub, Superteam Earn, Algora, Atlassian/Jira, or any listed repository.
- **Verification ≠ guaranteed payout:** Always check manually before writing code that the issue is still active, the repo allows AI-assisted contributions, and the payout rail works in your country (fees + tax rules).
- **Algora bounty board shutdown (2026):** Algora wound down its bounty marketplace and pivoted to recruiting; historical `algora-pbc[bot]` comments still exist on older GitHub issues with dead payout links.
- **Regional payout friction:** Platforms that rely solely on Stripe Connect may block self-serve onboarding in regions where Stripe is invite-only (such as India). Crypto-paid bounties (e.g., USDC on Superteam Earn) carry local tax/compliance obligations.
- **Free-tier AI privacy:** Gemini's free tier may use prompts to improve products; this app sends only **public** repository and issue text.

---

## Feedback & Feature Requests

Using Bounty Finder and want a new feature, source adapter, bug fix, or improvement?

Open or comment on an issue in the [Issues tab](https://github.com/Phantom-235u/Bounty_hunter/issues) — I check it when planning future updates.

---

## License

Released under the [PolyForm Noncommercial License 1.0.0](LICENSE) — personal, educational, and non-commercial use only. Commercial use requires permission.
