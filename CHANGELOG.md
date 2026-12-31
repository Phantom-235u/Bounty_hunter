# Changelog

All notable changes to **Bounty Finder** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.2.0] - 2026-12-31

### Added
- **Bookmarks & personal issue tracker (`bookmarks` table):** Separate PostgreSQL table (`bounty_id`, `track_status`: `saved` | `waiting` | `in_progress` | `pr_opened`, `note`, timestamps) with `ON DELETE CASCADE`, isolated from sync updates.
- **API endpoints:** `PUT /api/bounties/:id/bookmark`, `DELETE /api/bounties/:id/bookmark`, `GET /api/bounties?saved=true` (retains closed/merged items so tracked work is never lost), and `savedCount` on `GET /api/meta`.
- **UI Star & `Saved` tab:** Monochrome `☆` / `★` button on every card and detail page, **`Saved`** tab alongside **`Bounties | Open Source`**, tracking status badge + note preview on cards, and an inline **Personal Tracker** editor on detail pages.
- **Tests:** 2 new API test suites covering `GET /api/bounties?saved=true`, `PUT`/`DELETE` validation, `404`, and cross-origin `403` protection (**41 total server tests**).

### Changed
- **License:** Switched from MIT to **PolyForm Noncommercial License 1.0.0** (personal, educational, and non-commercial use only) going forward from `v1.2.0`. *(Earlier releases `v1.0.0`–`v1.1.0` remain under the license they were published with.)*

## [1.1.0] - 2026-12-30

### Added
- **Open-source contribution mode (`kind` column):** Additive idempotent migration adding `kind TEXT NOT NULL DEFAULT 'bounty' CHECK (kind IN ('bounty', 'contribution'))` plus composite index `idx_bounties_kind_status_state`.
- **OSS sync & health assessment:** Configurable `GITHUB_OSS_LABELS` (default `good first issue,help wanted`) and `ENABLE_OSS` toggle in `.env`. Pure `assessContribution()` evaluator flags inactive repos (`>= 20` PRs, `0` merged) and non-human-only labels while marking healthy open repos as `Active` (without requiring a bounty bot comment). Dual-labeled issues stay categorized as `bounty`.
- **API support:** `GET /api/bounties?kind=bounty|contribution|all` and `GET /api/meta?kind=...` returning separate stats, sources, and `kindCounts`.
- **UI switcher & difficulty discovery:** Minimalist monochrome **Bounties | Open Source** tab switcher with live counts, prominent **Difficulty (AI rating)** filter on Open Source mode, `Beginner-friendly` / `Open source` card labels, `Active` / `Flagged` status badges, and tailored `CONTRIBUTING.md` guidance on detail pages.
- **Tests:** 4 new unit tests for `assessContribution()` and 1 new API test for `?kind=contribution` (**39 total server tests**).

### Fixed
- **Tailwind v4 theme surface tokens:** Registered `--color-canvas`, `--color-header`, `--color-card`, `--color-elevated`, `--color-input`, and `--color-code` inside `@theme` so `dark:bg-elevated`, `hover:bg-elevated`, and `/opacity` variants compile natively. Added `color-scheme: light | dark` and applied `--bg-canvas` to both `html` and `body`.

## [1.0.0] - 2026-12-30

### Added
- **Multi-source discovery:** Read-only adapters for GitHub bounty label search (`GITHUB_BOUNTY_LABELS`, default `💎 Bounty,bounty`) and Superteam Earn's public listings API (`ENABLE_SUPERTEAM`), with repo exclusion filtering (`GITHUB_EXCLUDED_REPOS`).
- **Deterministic verification & repo health:** Exact bot allow-list (`algora-pbc[bot]`, `type === "Bot"`), stacked bounty summing, spoof/look-alike detection, new low-star repo check, non-human-only label check, and inactive-repo PR merge health checks.
- **Stack classification (zero AI):** Config-driven classifier (`server/src/config/stackTags.json`) detecting repo languages, dependency files, and MERN sub-parts, served to the UI via `GET /api/meta`.
- **PostgreSQL & incremental sync:** Parameterized queries, `NUMERIC(12, 2)` money, `TIMESTAMPTZ`, GIN index on `stack_tags`, per-sync repo/PR caching, persistent HTTP ETag conditional checks, and graceful `SIGINT`/`SIGTERM` handling.
- **On-demand AI analysis:** Provider-agnostic `AnalyzeFn` implemented with Gemini (`@google/genai`), bounded context builder with sensitive-file blocklist, `<untrusted_*>` prompt-injection defenses, Zod double-validation, DB caching, sliding-window rate limiter, and durable UTC daily usage/spend caps.
- **Minimalist monochrome UI:** React 19 + Tailwind CSS v4 frontend with Day/Night modes, clickable stats strip, multi-select stack/source/complexity/prize filters, debounced search, safe Markdown rendering, Zod runtime response validation, route-level `React.lazy()` code splitting, and read-only Workspace actions (`Open in VS Code`, `github.dev`, `Copy git clone`).
- **Security hardening:** `127.0.0.1` binding with Vite same-origin `/api` proxy, HTTP security headers, `Origin` check for state-changing requests, sensitive-file blocklist in AI context, sanitized error logging, and `npm audit --omit=dev` clean on both packages.
- **Documentation & release assets:** MIT `LICENSE`, portfolio `README.md`, Day-mode screenshots in `docs/`, and 34 automated server tests (`vitest` + `supertest`).
