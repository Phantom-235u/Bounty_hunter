import { z } from "zod";

export const itemKindSchema = z.enum(["bounty", "contribution"]);

export const trackStatusSchema = z.enum([
    "saved",
    "waiting",
    "in_progress",
    "pr_opened",
]);

export const bookmarkSchema = z.object({
    trackStatus: trackStatusSchema,
    note: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const bookmarkResponseSchema = z.object({
    bookmark: bookmarkSchema,
});

export const deleteBookmarkResponseSchema = z.object({
    removed: z.boolean(),
});

export const bountyStatusSchema = z.enum([
    "verified",
    "unconfirmed",
    "suspicious",
]);

export const complexitySchema = z.enum(["Easy", "Medium", "Hard"]);

export const analysisSchema = z.object({
    complexity: complexitySchema,
    reason: z.string(),
    summary: z.string(),
    skillsNeeded: z.array(z.string()),
    filesToCheck: z.array(z.string()),
    approaches: z.array(z.string()),
    risks: z.array(z.string()),
    confidence: z.enum(["Low", "Medium", "High"]),
    model: z.string(),
    issueUpdatedAt: z.string(),
    createdAt: z.string(),
});

export const analyzeResponseSchema = z.object({
    analysis: analysisSchema,
    cached: z.boolean(),
});

export const linkedPrSchema = z.object({
    number: z.number(),
    title: z.string(),
    state: z.enum(["open", "closed"]),
    merged: z.boolean(),
    url: z.string(),
});

export const bountySummarySchema = z.object({
    id: z.string(),
    source: z.string(),
    kind: itemKindSchema.default("bounty"),
    repo: z.string(),
    issueNumber: z.number(),
    url: z.string(),
    title: z.string(),
    language: z.string().nullable(),
    labels: z.array(z.string()),
    stackTags: z.array(z.string()),
    stackDetails: z.record(z.string(), z.array(z.string())),
    amount: z.number().nullable(),
    currency: z.string().nullable(),
    status: bountyStatusSchema,
    statusReasons: z.array(z.string()),
    assignees: z.array(z.string()),
    openPrCount: z.number(),
    closedPrCount: z.number(),
    hasOpenPr: z.boolean(),
    hasMergedFix: z.boolean(),
    isCrowded: z.boolean(),
    commentCount: z.number(),
    repoStars: z.number().nullable(),
    complexity: complexitySchema.nullable(),
    bookmark: bookmarkSchema.nullable().default(null),
    state: z.enum(["open", "closed"]),
    issueCreatedAt: z.string(),
    issueUpdatedAt: z.string(),
    lastCheckedAt: z.string(),
});

export const paginatedBountiesSchema = z.object({
    items: z.array(bountySummarySchema),
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
});

export const bountyDetailSchema = bountySummarySchema.extend({
    body: z.string().nullable(),
    linkedPrs: z.array(linkedPrSchema),
    repoCreatedAt: z.string().nullable(),
    analysis: analysisSchema.nullable(),
});

export const healthSchema = z.object({
    status: z.string(),
    lastSuccessfulSyncAt: z.string().nullable(),
    itemsFetched: z.number().nullable(),
});

export const metaSchema = z.object({
    stacks: z.array(z.string()),
    sources: z.array(
        z.object({
            name: z.string(),
            count: z.number(),
        })
    ),
    kindCounts: z
        .object({
            bounty: z.number(),
            contribution: z.number(),
        })
        .default({ bounty: 0, contribution: 0 }),
    savedCount: z.number().default(0),
    stats: z.object({
        totalOpen: z.number(),
        verified: z.number(),
        unconfirmed: z.number(),
        suspicious: z.number(),
    }),
});

export type ItemKind = z.infer<typeof itemKindSchema>;
export type TrackStatus = z.infer<typeof trackStatusSchema>;
export type Bookmark = z.infer<typeof bookmarkSchema>;
export type BountyStatus = z.infer<typeof bountyStatusSchema>;
export type Complexity = z.infer<typeof complexitySchema>;
export type Analysis = z.infer<typeof analysisSchema>;
export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;
export type BountySummary = z.infer<typeof bountySummarySchema>;
export type BountyDetail = z.infer<typeof bountyDetailSchema>;
export type PaginatedBounties = z.infer<typeof paginatedBountiesSchema>;
export type HealthResponse = z.infer<typeof healthSchema>;
export type MetaResponse = z.infer<typeof metaSchema>;

export type BountySort =
    | "updated_desc"
    | "updated_asc"
    | "prize_desc"
    | "prize_asc"
    | "created_desc";

export interface BountyQueryParams {
    kind: ItemKind | "all";
    status: BountyStatus | "all";
    saved?: boolean;
    stacks: string[];
    source?: string;
    complexity?: Complexity | "all";
    minPrize?: string;
    maxPrize?: string;
    search?: string;
    sort: BountySort;
    page: number;
    limit: number;
}

async function fetchJson<T>(
    url: string,
    schema: z.ZodType<T>,
    options?: RequestInit
): Promise<T> {
    const res = await fetch(url, options);

    if (!res.ok) {
        let message = `Request failed (${res.status})`;
        try {
            const body = (await res.json()) as { error?: string };
            if (body.error) message = body.error;
        } catch {
            // Ignore non-JSON error body
        }
        throw new Error(message);
    }

    const data: unknown = await res.json();
    return schema.parse(data);
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
    return fetchJson("/api/health", healthSchema, { signal });
}

export function fetchMeta(
    kind: ItemKind | "all" = "bounty",
    signal?: AbortSignal
): Promise<MetaResponse> {
    const qs = new URLSearchParams({ kind });
    return fetchJson(`/api/meta?${qs.toString()}`, metaSchema, { signal });
}

export function fetchBounties(
    params: BountyQueryParams,
    signal?: AbortSignal
): Promise<PaginatedBounties> {
    const qs = new URLSearchParams();
    qs.set("kind", params.kind);
    qs.set("status", params.status);
    qs.set("sort", params.sort);
    qs.set("page", String(params.page));
    qs.set("limit", String(params.limit));

    if (params.saved) {
        qs.set("saved", "true");
    }
    if (params.stacks.length > 0) {
        qs.set("stack", params.stacks.join(","));
    }
    if (params.source && params.source !== "all") {
        qs.set("source", params.source);
    }
    if (params.complexity && params.complexity !== "all") {
        qs.set("complexity", params.complexity);
    }
    if (params.minPrize && params.minPrize.trim() !== "") {
        qs.set("minPrize", params.minPrize.trim());
    }
    if (params.maxPrize && params.maxPrize.trim() !== "") {
        qs.set("maxPrize", params.maxPrize.trim());
    }
    if (params.search && params.search.trim() !== "") {
        qs.set("search", params.search.trim());
    }

    return fetchJson(`/api/bounties?${qs.toString()}`, paginatedBountiesSchema, {
        signal,
    });
}

export function fetchBountyDetail(
    id: string,
    signal?: AbortSignal
): Promise<BountyDetail> {
    return fetchJson(
        `/api/bounties/${encodeURIComponent(id)}`,
        bountyDetailSchema,
        { signal }
    );
}

export function analyzeBounty(id: string): Promise<AnalyzeResponse> {
    return fetchJson(
        `/api/bounties/${encodeURIComponent(id)}/analyze`,
        analyzeResponseSchema,
        { method: "POST" }
    );
}

export function saveBookmark(
    id: string,
    payload: { trackStatus: TrackStatus; note: string }
): Promise<{ bookmark: Bookmark }> {
    return fetchJson(
        `/api/bounties/${encodeURIComponent(id)}/bookmark`,
        bookmarkResponseSchema,
        {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        }
    );
}

export function removeBookmark(id: string): Promise<{ removed: boolean }> {
    return fetchJson(
        `/api/bounties/${encodeURIComponent(id)}/bookmark`,
        deleteBookmarkResponseSchema,
        { method: "DELETE" }
    );
}