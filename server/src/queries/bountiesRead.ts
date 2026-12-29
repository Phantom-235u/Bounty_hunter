import type pg from "pg";
import type { BountyStatus, LinkedPr } from "../services/verify.ts";

export type BountySort =
    | "updated_desc"
    | "updated_asc"
    | "prize_desc"
    | "prize_asc"
    | "created_desc";

export interface BountyListFilters {
    status: BountyStatus | "all";
    stacks: string[];
    minPrize?: number;
    maxPrize?: number;
    search?: string;
    sort: BountySort;
    page: number;
    limit: number;
}

export interface BountySummary {
    id: string;
    source: string;
    repo: string;
    issueNumber: number;
    url: string;
    title: string;
    language: string | null;
    labels: string[];
    stackTags: string[];
    stackDetails: Record<string, string[]>;
    amount: number | null;
    currency: string | null;
    status: BountyStatus;
    statusReasons: string[];
    assignees: string[];
    openPrCount: number;
    closedPrCount: number;
    hasOpenPr: boolean;
    hasMergedFix: boolean;
    isCrowded: boolean;
    commentCount: number;
    repoStars: number | null;
    state: "open" | "closed";
    issueCreatedAt: string;
    issueUpdatedAt: string;
    lastCheckedAt: string;
}

export interface BountyDetail extends BountySummary {
    body: string | null;
    linkedPrs: LinkedPr[];
    repoCreatedAt: string | null;
    analysis: null;
}

export interface PaginatedBounties {
    items: BountySummary[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface LastSyncHealth {
    lastSuccessfulSyncAt: string | null;
    itemsFetched: number | null;
}

interface BountyRow {
    id: string;
    source: string;
    repo: string;
    issue_number: number;
    url: string;
    title: string;
    body?: string | null;
    language: string | null;
    labels: string[];
    stack_tags: string[];
    stack_details: Record<string, string[]>;
    amount: string | null;
    currency: string | null;
    status: BountyStatus;
    status_reasons: string[];
    assignees: string[];
    linked_prs: LinkedPr[];
    has_open_pr: boolean;
    has_merged_fix: boolean;
    comment_count: number;
    repo_stars: number | null;
    repo_created_at?: Date | null;
    state: "open" | "closed";
    issue_created_at: Date;
    issue_updated_at: Date;
    last_checked_at: Date;
}

const SORT_COLUMNS: Record<BountySort, string> = {
    updated_desc: "issue_updated_at DESC, id DESC",
    updated_asc: "issue_updated_at ASC, id ASC",
    prize_desc: "amount DESC NULLS LAST, issue_updated_at DESC",
    prize_asc: "amount ASC NULLS LAST, issue_updated_at DESC",
    created_desc: "issue_created_at DESC, id DESC",
};

function mapRowToSummary(row: BountyRow): BountySummary {
    const prs = Array.isArray(row.linked_prs) ? row.linked_prs : [];
    const openPrCount = prs.filter(
        (pr) => pr.state === "open" && !pr.merged
    ).length;
    const closedPrCount = prs.filter(
        (pr) => pr.state === "closed" && !pr.merged
    ).length;

    return {
        id: row.id,
        source: row.source,
        repo: row.repo,
        issueNumber: row.issue_number,
        url: row.url,
        title: row.title,
        language: row.language,
        labels: row.labels,
        stackTags: row.stack_tags,
        stackDetails: row.stack_details ?? {},
        amount: row.amount === null ? null : Number(row.amount),
        currency: row.currency,
        status: row.status,
        statusReasons: row.status_reasons,
        assignees: row.assignees,
        openPrCount,
        closedPrCount,
        hasOpenPr: row.has_open_pr,
        hasMergedFix: row.has_merged_fix,
        isCrowded: row.assignees.length > 0 || row.has_open_pr,
        commentCount: row.comment_count,
        repoStars: row.repo_stars,
        state: row.state,
        issueCreatedAt: row.issue_created_at.toISOString(),
        issueUpdatedAt: row.issue_updated_at.toISOString(),
        lastCheckedAt: row.last_checked_at.toISOString(),
    };
}

export async function listBounties(
    pool: pg.Pool,
    filters: BountyListFilters
): Promise<PaginatedBounties> {
    const conditions: string[] = ["state = 'open'", "has_merged_fix = FALSE"];
    const params: unknown[] = [];

    if (filters.status !== "all") {
        params.push(filters.status);
        conditions.push(`status = $${params.length}`);
    }

    if (filters.stacks.length > 0) {
        params.push(filters.stacks);
        conditions.push(`stack_tags && $${params.length}::text[]`);
    }

    if (filters.minPrize !== undefined) {
        params.push(filters.minPrize);
        conditions.push(`amount >= $${params.length}`);
    }

    if (filters.maxPrize !== undefined) {
        params.push(filters.maxPrize);
        conditions.push(`amount <= $${params.length}`);
    }

    if (filters.search) {
        params.push(`%${filters.search}%`);
        conditions.push(
            `(title ILIKE $${params.length} OR repo ILIKE $${params.length})`
        );
    }

    const whereClause = `WHERE ${conditions.join(" AND ")}`;
    const orderBy = SORT_COLUMNS[filters.sort];

    const countResult = await pool.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM bounties ${whereClause}`,
        params
    );
    const total = Number(countResult.rows[0]?.count ?? "0");

    const offset = (filters.page - 1) * filters.limit;
    const pageParams = [...params, filters.limit, offset];
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const dataResult = await pool.query<BountyRow>(
        `
    SELECT
      id, source, repo, issue_number, url, title, language, labels,
      stack_tags, stack_details, amount, currency, status, status_reasons,
      assignees, linked_prs, has_open_pr, has_merged_fix, comment_count,
      repo_stars, state, issue_created_at, issue_updated_at, last_checked_at
    FROM bounties
    ${whereClause}
    ORDER BY ${orderBy}
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `,
        pageParams
    );

    return {
        items: dataResult.rows.map(mapRowToSummary),
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / filters.limit),
    };
}

export async function getBountyById(
    pool: pg.Pool,
    id: string
): Promise<BountyDetail | null> {
    const result = await pool.query<BountyRow>(
        `
    SELECT
      id, source, repo, issue_number, url, title, body, language, labels,
      stack_tags, stack_details, amount, currency, status, status_reasons,
      assignees, linked_prs, has_open_pr, has_merged_fix, comment_count,
      repo_stars, repo_created_at, state, issue_created_at, issue_updated_at,
      last_checked_at
    FROM bounties
    WHERE id = $1
    `,
        [id]
    );

    const row = result.rows[0];
    if (!row) return null;

    return {
        ...mapRowToSummary(row),
        body: row.body ?? null,
        linkedPrs: Array.isArray(row.linked_prs) ? row.linked_prs : [],
        repoCreatedAt: row.repo_created_at ? row.repo_created_at.toISOString() : null,
        analysis: null,
    };
}

export async function getLastSuccessfulSync(
    pool: pg.Pool
): Promise<LastSyncHealth> {
    const result = await pool.query<{
        finished_at: Date;
        items_fetched: number;
    }>(
        `
    SELECT finished_at, items_fetched
    FROM sync_runs
    WHERE status = 'succeeded'
    ORDER BY finished_at DESC
    LIMIT 1
    `
    );

    const row = result.rows[0];
    return {
        lastSuccessfulSyncAt: row ? row.finished_at.toISOString() : null,
        itemsFetched: row ? row.items_fetched : null,
    };
}