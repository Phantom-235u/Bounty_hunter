CREATE TABLE IF NOT EXISTS bounties(
    id                BIGSERIAL PRIMARY KEY,
    source            TEXT NOT NULL,
    kind              TEXT NOT NULL DEFAULT 'bounty'
                         CHECK (kind IN ('bounty', 'contribution')),
    repo              TEXT NOT NULL,
    issue_number      INTEGER NOT NULL,
    url               TEXT NOT NULL,
    title             TEXT NOT NULL,
    body              TEXT,
    language          TEXT,
    labels            TEXT[] NOT NULL DEFAULT '{}',
    stack_tags        TEXT[] NOT NULL DEFAULT '{}',
    stack_details     JSONB NOT NULL DEFAULT '{}'::jsonb,
    amount            NUMERIC(12, 2),
    currency          TEXT,
    status            TEXT NOT NULL
                         CHECK (status IN ('verified', 'unconfirmed', 'suspicious')),
    status_reasons    TEXT[] NOT NULL DEFAULT '{}',
    assignees         TEXT[] NOT NULL DEFAULT '{}',
    linked_prs        JSONB NOT NULL DEFAULT '[]'::jsonb,
    has_open_pr       BOOLEAN NOT NULL DEFAULT FALSE,
    has_merged_fix    BOOLEAN NOT NULL DEFAULT FALSE,
    comment_count     INTEGER NOT NULL DEFAULT 0,
    repo_stars        INTEGER,
    repo_created_at   TIMESTAMPTZ,
    state             TEXT NOT NULL
                         CHECK (state IN ('open', 'closed')),
    issue_created_at  TIMESTAMPTZ NOT NULL,
    issue_updated_at  TIMESTAMPTZ NOT NULL,
    last_checked_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (repo, issue_number)
);

CREATE INDEX IF NOT EXISTS idx_bounties_status_state
ON bounties (status, state);

ALTER TABLE bounties
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'bounty'
    CHECK (kind IN ('bounty', 'contribution'));

CREATE INDEX IF NOT EXISTS idx_bounties_kind_status_state
  ON bounties (kind, status, state);

CREATE INDEX IF NOT EXISTS idx_bounties_issue_updated_at
  ON bounties (issue_updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_bounties_stack_tags
  ON bounties USING GIN (stack_tags);

CREATE TABLE IF NOT EXISTS http_cache (
    cache_key         TEXT PRIMARY KEY,
    etag              TEXT NOT NULL,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE  IF NOT EXISTS sync_runs (
    id                  BIGSERIAL PRIMARY KEY,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at         TIMESTAMPTZ,
    status              TEXT NOT NULL
                            CHECK (status IN ('running', 'succeeded', 'failed')),
    items_fetched       INTEGER NOT NULL DEFAULT 0,
    error_summary       TEXT                 
);

CREATE TABLE IF NOT EXISTS analyses (
  id                BIGSERIAL PRIMARY KEY,
  bounty_id         BIGINT NOT NULL UNIQUE
                      REFERENCES bounties(id) ON DELETE CASCADE,
  complexity        TEXT NOT NULL
                      CHECK (complexity IN ('Easy', 'Medium', 'Hard')),
  reason            TEXT NOT NULL,
  summary           TEXT NOT NULL,
  skills_needed     TEXT[] NOT NULL DEFAULT '{}',
  files_to_check    TEXT[] NOT NULL DEFAULT '{}',
  approaches        TEXT[] NOT NULL DEFAULT '{}',
  risks             TEXT[] NOT NULL DEFAULT '{}',
  confidence        TEXT NOT NULL
                      CHECK (confidence IN ('Low', 'Medium', 'High')),
  model             TEXT NOT NULL,
  issue_updated_at  TIMESTAMPTZ NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id                  BIGSERIAL PRIMARY KEY,
  bounty_id           BIGINT REFERENCES bounties(id) ON DELETE SET NULL,
  model               TEXT NOT NULL,
  input_tokens        INTEGER NOT NULL DEFAULT 0,
  output_tokens       INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd  NUMERIC(10, 6) NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_created_at
  ON ai_usage (created_at);

CREATE TABLE IF NOT EXISTS bookmarks (
  bounty_id     BIGINT PRIMARY KEY
                  REFERENCES bounties(id) ON DELETE CASCADE,
  track_status  TEXT NOT NULL DEFAULT 'saved'
                  CHECK (track_status IN ('saved', 'waiting', 'in_progress', 'pr_opened')),
  note          TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);