import type pg from "pg";
import type { BountyStatus, LinkedPr } from "../services/verify.ts";

export type ItemKind = "bounty" | "contribution";

export interface BountyRecord {
    source: string;
    kind: ItemKind;
    repo: string;
    issueNumber: number;
    url: string;
    title: string;
    body: string | null;
    language: string | null;
    labels: string[];
    stackTags: string[];
    stackDetails: Record<string, string[]>;
    amount: number | null;
    currency: string | null;
    status: BountyStatus;
    statusReasons: string[];
    assignees: string[];
    linkedPrs: LinkedPr[];
    hasOpenPr: boolean;
    hasMergedFix: boolean;
    commentCount: number;
    repoStars: number | null;
    repoCreatedAt: string | null;
    state: "open" | "closed";
    issueCreatedAt: string;
    issueUpdatedAt: string;
}

export interface StoredOpenBounty {
    repo: string;
    issueNumber: number;
    issueUpdatedAt: string;
}

export async function upsertBounty(
    pool: pg.Pool,
    record: BountyRecord
): Promise<void> {
    await pool.query(
        `
    INSERT INTO bounties (
      source, kind, repo, issue_number, url, title, body, language, labels,
      stack_tags, stack_details, amount, currency, status, status_reasons,
      assignees, linked_prs, has_open_pr, has_merged_fix, comment_count,
      repo_stars, repo_created_at, state, issue_created_at, issue_updated_at,
      last_checked_at
    )
    VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9,
      $10, $11::jsonb, $12, $13, $14, $15,
      $16, $17::jsonb, $18, $19, $20,
      $21, $22, $23, $24, $25,
      NOW()
    )
    ON CONFLICT (repo, issue_number) DO UPDATE SET
      source = EXCLUDED.source,
      kind = EXCLUDED.kind,
      url = EXCLUDED.url,
      title = EXCLUDED.title,
      body = EXCLUDED.body,
      language = EXCLUDED.language,
      labels = EXCLUDED.labels,
      stack_tags = EXCLUDED.stack_tags,
      stack_details = EXCLUDED.stack_details,
      amount = EXCLUDED.amount,
      currency = EXCLUDED.currency,
      status = EXCLUDED.status,
      status_reasons = EXCLUDED.status_reasons,
      assignees = EXCLUDED.assignees,
      linked_prs = EXCLUDED.linked_prs,
      has_open_pr = EXCLUDED.has_open_pr,
      has_merged_fix = EXCLUDED.has_merged_fix,
      comment_count = EXCLUDED.comment_count,
      repo_stars = EXCLUDED.repo_stars,
      repo_created_at = EXCLUDED.repo_created_at,
      state = EXCLUDED.state,
      issue_created_at = EXCLUDED.issue_created_at,
      issue_updated_at = EXCLUDED.issue_updated_at,
      last_checked_at = NOW()
    `,
        [
            record.source,
            record.kind,
            record.repo,
            record.issueNumber,
            record.url,
            record.title,
            record.body,
            record.language,
            record.labels,
            record.stackTags,
            JSON.stringify(record.stackDetails),
            record.amount,
            record.currency,
            record.status,
            record.statusReasons,
            record.assignees,
            JSON.stringify(record.linkedPrs),
            record.hasOpenPr,
            record.hasMergedFix,
            record.commentCount,
            record.repoStars,
            record.repoCreatedAt,
            record.state,
            record.issueCreatedAt,
            record.issueUpdatedAt,
        ]
    );
}

export async function getStoredOpenBounties(
    pool: pg.Pool
): Promise<StoredOpenBounty[]> {
    const result = await pool.query<{
        repo: string;
        issue_number: number;
        issue_updated_at: Date;
    }>(
        `
    SELECT repo, issue_number, issue_updated_at
    FROM bounties
    WHERE state = 'open'
    `
    );

    return result.rows.map((row) => ({
        repo: row.repo,
        issueNumber: row.issue_number,
        issueUpdatedAt: row.issue_updated_at.toISOString(),
    }));
}

export async function markBountyClosed(
    pool: pg.Pool,
    repo: string,
    issueNumber: number,
    reason: string
): Promise<void> {
    await pool.query(
        `
    UPDATE bounties
    SET state = 'closed',
        status_reasons = CASE
          WHEN $3 = ANY(status_reasons) THEN status_reasons
          ELSE array_append(status_reasons, $3)
        END,
        last_checked_at = NOW()
    WHERE repo = $1 AND issue_number = $2
    `,
        [repo, issueNumber, reason]
    );
}

export async function getCachedEtag(
    pool: pg.Pool,
    cacheKey: string
): Promise<string | null> {
    const result = await pool.query<{ etag: string }>(
        `SELECT etag FROM http_cache WHERE cache_key = $1`,
        [cacheKey]
    );
    return result.rows[0]?.etag ?? null;
}

export async function saveCachedEtag(
    pool: pg.Pool,
    cacheKey: string,
    etag: string
): Promise<void> {
    await pool.query(
        `
    INSERT INTO http_cache (cache_key, etag, updated_at)
    VALUES ($1, $2, NOW())
    ON CONFLICT (cache_key) DO UPDATE SET
      etag = EXCLUDED.etag,
      updated_at = NOW()
    `,
        [cacheKey, etag]
    );
}

export async function startSyncRun(pool: pg.Pool): Promise<string> {
    const result = await pool.query<{ id: string }>(
        `INSERT INTO sync_runs (status) VALUES ('running') RETURNING id`
    );
    const id = result.rows[0]?.id;
    if (!id) {
        throw new Error("Failed to create sync_runs row.");
    }
    return id;
}

export async function finishSyncRun(
    pool: pg.Pool,
    id: string,
    status: "succeeded" | "failed",
    itemsFetched: number,
    errorSummary: string | null = null
): Promise<void> {
    await pool.query(
        `
    UPDATE sync_runs
    SET finished_at = NOW(),
        status = $2,
        items_fetched = $3,
        error_summary = $4
    WHERE id = $1
    `,
        [id, status, itemsFetched, errorSummary]
    );
}