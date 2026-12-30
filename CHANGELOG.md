# Changelog

All notable changes to **Bounty Finder** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Planned (`1.1.0`)
- Dedicated open-source contribution mode (`github-oss` source adapter) so unpaid `good first issue` / `help wanted` issues are cleanly separated from unconfirmed bounties.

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
