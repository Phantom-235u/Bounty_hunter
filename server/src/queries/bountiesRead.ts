import type pg from "pg";
import type { BountyStatus, LinkedPr } from "../services/verify.ts";
import { getAnalysisByBountyId, type StoredAnalysis } from "./analyses.ts";
import type { Bookmark, TrackStatus } from "./bookmarks.ts";
import type { ItemKind } from "./bounties.ts";

export type BountySort =
    | "updated_desc"
    | "updated_asc"
    | "prize_desc"
    | "prize_asc"
    | "created_desc";

export interface BountyListFilters {
    kind: ItemKind | "all";
    status: BountyStatus | "all";
    savedOnly?: boolean;
    stacks: string[];
    source?: string;
    minPrize?: number;
    maxPrize?: number;
    search?: string;
    sort: BountySort;
    page: number;
    limit: number;
    complexity?: "Easy" | "Medium" | "Hard";
}

export interface BountySummary {
    id: string;
    source: string;
    kind: ItemKind;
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
    complexity: "Easy" | "Medium" | "Hard" | null;
    bookmark: Bookmark | null;
}

export interface BountyDetail extends BountySummary {
    body: string | null;
    linkedPrs: LinkedPr[];
    repoCreatedAt: string | null;
    analysis: StoredAnalysis | null;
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

export interface BountyStats {
    totalOpen: number;
    verified: number;
    unconfirmed: number;
    suspicious: number;
    sources: Array<{ name: string; count: number }>;
    kindCounts: Record<ItemKind, number>;
    savedCount: number;
}

interface BountyRow {
    id: string;
    source: string;
    kind?: ItemKind;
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
    complexity?: "Easy" | "Medium" | "Hard" | null;
    bm_track_status?: TrackStatus | null;
    bm_note?: string | null;
    bm_created_at?: Date | null;
    bm_updated_at?: Date | null;
}

const SORT_COLUMNS: Record<BountySort, string> = {
    updated_desc: "b.issue_updated_at DESC, b.id DESC",
    updated_asc: "b.issue_updated_at ASC, b.id ASC",
    prize_desc: "b.amount DESC NULLS LAST, b.issue_updated_at DESC, b.id DESC",
    prize_asc: "b.amount ASC NULLS LAST, b.issue_updated_at DESC, b.id DESC",
    created_desc: "b.issue_created_at DESC, b.id DESC",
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
        kind: row.kind === "contribution" ? "contribution" : "bounty",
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
        complexity: row.complexity ?? null,
        bookmark:
            row.bm_track_status && row.bm_created_at && row.bm_updated_at
                ? {
                    trackStatus: row.bm_track_status,
                    note: row.bm_note ?? "",
                    createdAt: row.bm_created_at.toISOString(),
                    updatedAt: row.bm_updated_at.toISOString(),
                }
                : null,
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
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.savedOnly) {
        // Keep closed/merged issues visible inside Saved so users never lose tracked items
        conditions.push("bm.bounty_id IS NOT NULL");
    } else {
        conditions.push("b.state = 'open'", "b.has_merged_fix = FALSE");
    }

    if (filters.kind !== "all") {
        params.push(filters.kind);
        conditions.push(`b.kind = $${params.length}`);
    }

    if (filters.status !== "all") {
        params.push(filters.status);
        conditions.push(`b.status = $${params.length}`);
    }

    if (filters.stacks.length > 0) {
        params.push(filters.stacks);
        conditions.push(`b.stack_tags && $${params.length}::text[]`);
    }

    if (filters.source) {
        params.push(filters.source);
        conditions.push(`b.source = $${params.length}`);
    }

    if (filters.complexity) {
        params.push(filters.complexity);
        conditions.push(`a.complexity = $${params.length}`);
    }

    if (filters.minPrize !== undefined) {
        params.push(filters.minPrize);
        conditions.push(`b.amount >= $${params.length}`);
    }

    if (filters.maxPrize !== undefined) {
        params.push(filters.maxPrize);
        conditions.push(`b.amount <= $${params.length}`);
    }

    if (filters.search) {
        params.push(`%${filters.search}%`);
        conditions.push(
            `(b.title ILIKE $${params.length} OR b.repo ILIKE $${params.length})`
        );
    }

    const whereClause = `WHERE ${conditions.join(" AND ")}`;
    const orderBy = SORT_COLUMNS[filters.sort];

    const countResult = await pool.query<{ count: string }>(
        `
    SELECT COUNT(*) AS count
    FROM bounties b
    LEFT JOIN analyses a ON a.bounty_id = b.id
    LEFT JOIN bookmarks bm ON bm.bounty_id = b.id
    ${whereClause}
    `,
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
      b.id, b.source, b.kind, b.repo, b.issue_number, b.url, b.title, b.language, b.labels,
      b.stack_tags, b.stack_details, b.amount, b.currency, b.status, b.status_reasons,
      b.assignees, b.linked_prs, b.has_open_pr, b.has_merged_fix, b.comment_count,
      b.repo_stars, a.complexity,
      bm.track_status AS bm_track_status, bm.note AS bm_note,
      bm.created_at AS bm_created_at, bm.updated_at AS bm_updated_at,
      b.state, b.issue_created_at, b.issue_updated_at, b.last_checked_at
    FROM bounties b
    LEFT JOIN analyses a ON a.bounty_id = b.id
    LEFT JOIN bookmarks bm ON bm.bounty_id = b.id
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
      b.id, b.source, b.kind, b.repo, b.issue_number, b.url, b.title, b.body, b.language,
      b.labels, b.stack_tags, b.stack_details, b.amount, b.currency, b.status,
      b.status_reasons, b.assignees, b.linked_prs, b.has_open_pr, b.has_merged_fix,
      b.comment_count, b.repo_stars, a.complexity,
      bm.track_status AS bm_track_status, bm.note AS bm_note,
      bm.created_at AS bm_created_at, bm.updated_at AS bm_updated_at,
      b.repo_created_at, b.state, b.issue_created_at, b.issue_updated_at, b.last_checked_at
    FROM bounties b
    LEFT JOIN analyses a ON a.bounty_id = b.id
    LEFT JOIN bookmarks bm ON bm.bounty_id = b.id
    WHERE b.id = $1
    `,
        [id]
    );

    const row = result.rows[0];
    if (!row) return null;

    const analysis = await getAnalysisByBountyId(pool, id);

    return {
        ...mapRowToSummary(row),
        body: row.body ?? null,
        linkedPrs: Array.isArray(row.linked_prs) ? row.linked_prs : [],
        repoCreatedAt: row.repo_created_at ? row.repo_created_at.toISOString() : null,
        analysis,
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

export async function getBountyStats(
    pool: pg.Pool,
    kind: ItemKind | "all" = "bounty"
): Promise<BountyStats> {
    const kindParams: unknown[] = kind === "all" ? [] : [kind];
    const kindFilter = kind === "all" ? "" : " AND kind = $1";

    const kindResult = await pool.query<{
        kind: ItemKind;
        count: string;
    }>(
        `
    SELECT kind, COUNT(*)::text AS count
    FROM bounties
    WHERE state = 'open' AND has_merged_fix = FALSE
    GROUP BY kind
    `
    );

    const statusResult = await pool.query<{
        status: BountyStatus;
        count: string;
    }>(
        `
    SELECT status, COUNT(*)::text AS count
    FROM bounties
    WHERE state = 'open' AND has_merged_fix = FALSE${kindFilter}
    GROUP BY status
    `,
        kindParams
    );

    const sourceResult = await pool.query<{
        source: string;
        count: string;
    }>(
        `
    SELECT source, COUNT(*)::text AS count
    FROM bounties
    WHERE state = 'open' AND has_merged_fix = FALSE${kindFilter}
    GROUP BY source
    ORDER BY COUNT(*) DESC, source ASC
    `,
        kindParams
    );

    const savedResult = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM bookmarks`
    );

    const kindCounts: Record<ItemKind, number> = {
        bounty: 0,
        contribution: 0,
    };
    for (const row of kindResult.rows) {
        if (row.kind === "bounty" || row.kind === "contribution") {
            kindCounts[row.kind] = Number(row.count);
        }
    }

    const counts: Record<BountyStatus, number> = {
        verified: 0,
        unconfirmed: 0,
        suspicious: 0,
    };

    for (const row of statusResult.rows) {
        counts[row.status] = Number(row.count);
    }

    return {
        totalOpen: counts.verified + counts.unconfirmed + counts.suspicious,
        verified: counts.verified,
        unconfirmed: counts.unconfirmed,
        suspicious: counts.suspicious,
        sources: sourceResult.rows.map((row) => ({
            name: row.source,
            count: Number(row.count),
        })),
        kindCounts,
        savedCount: Number(savedResult.rows[0]?.count ?? "0"),
    };
}