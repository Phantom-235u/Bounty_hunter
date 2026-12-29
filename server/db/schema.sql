CREATE TABLE IF NOT EXISTS bounties(
    id                BIGSERIAL PRIMARY KEY,
    source            TEXT NOT NULL,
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