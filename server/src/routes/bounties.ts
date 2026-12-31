import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import {
    getAnalysisByBountyId,
    getDailyAiUsage,
    recordAiUsage,
    upsertAnalysis,
} from "../queries/analyses.ts";
import {
    deleteBookmark,
    upsertBookmark,
} from "../queries/bookmarks.ts";
import { getBountyById, listBounties } from "../queries/bountiesRead.ts";
import type { AnalyzeFn } from "../services/analyze.ts";
import type {
    AnalysisContextInput,
    BuiltAnalysisContext,
} from "../services/analysisContext.ts";
import type { RateLimitDecision } from "../services/rateLimit.ts";

export interface AnalysisDeps {
    analyze: AnalyzeFn | null;
    buildContext: (input: AnalysisContextInput) => Promise<BuiltAnalysisContext>;
    checkRateLimit: (key: string) => RateLimitDecision;
    dailyMaxRequests: number;
    dailyCapUsd: number;
}

const listQuerySchema = z
    .object({
        kind: z.enum(["bounty", "contribution", "all"]).default("bounty"),
        status: z
            .enum(["verified", "unconfirmed", "suspicious", "all"])
            .default("verified"),
        saved: z.enum(["true", "false"]).optional(),
        stack: z.union([z.string(), z.array(z.string())]).optional(),
        source: z.string().trim().min(1).max(60).optional(),
        complexity: z.enum(["Easy", "Medium", "Hard"]).optional(),
        minPrize: z.coerce.number().min(0).optional(),
        maxPrize: z.coerce.number().min(0).optional(),
        search: z.string().trim().max(120).optional(),
        sort: z
            .enum([
                "updated_desc",
                "updated_asc",
                "prize_desc",
                "prize_asc",
                "created_desc",
            ])
            .default("updated_desc"),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(20),
    })
    .refine(
        (data) =>
            data.minPrize === undefined ||
            data.maxPrize === undefined ||
            data.minPrize <= data.maxPrize,
        {
            message: "minPrize cannot be greater than maxPrize",
            path: ["minPrize"],
        }
    );

const idParamSchema = z
    .string()
    .regex(/^\d+$/, "Bounty id must be a positive integer");

const bookmarkBodySchema = z.object({
    trackStatus: z
        .enum(["saved", "waiting", "in_progress", "pr_opened"])
        .default("saved"),
    note: z.string().trim().max(500).default(""),
});

function parseStacks(raw: string | string[] | undefined): string[] {
    if (!raw) return [];
    const parts = Array.isArray(raw) ? raw : [raw];
    return [
        ...new Set(
            parts
                .flatMap((item) => item.split(","))
                .map((s) => s.trim())
                .filter(Boolean)
        ),
    ];
}

export function createBountiesRouter(
    pool: pg.Pool,
    analysisDeps?: AnalysisDeps
): Router {
    const router = Router();

    router.get("/", async (req, res) => {
        const parsed = listQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            res.status(400).json({
                error: "Invalid query parameters",
                details: parsed.error.issues.map((issue) => ({
                    field: issue.path.join("."),
                    message: issue.message,
                })),
            });
            return;
        }

        const q = parsed.data;

        const result = await listBounties(pool, {
            kind: q.kind,
            status: q.status,
            savedOnly: q.saved === "true",
            stacks: parseStacks(q.stack),
            source: q.source || undefined,
            complexity: q.complexity,
            minPrize: q.minPrize,
            maxPrize: q.maxPrize,
            search: q.search || undefined,
            sort: q.sort,
            page: q.page,
            limit: q.limit,
        });

        res.json(result);
    });

    router.get("/:id", async (req, res) => {
        const parsedId = idParamSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({
                error: "Invalid bounty id",
                details: parsedId.error.issues.map((issue) => ({
                    field: "id",
                    message: issue.message,
                })),
            });
            return;
        }

        const bounty = await getBountyById(pool, parsedId.data);
        if (!bounty) {
            res.status(404).json({ error: "Bounty not found" });
            return;
        }

        res.json(bounty);
    });

    router.put("/:id/bookmark", async (req, res) => {
        const parsedId = idParamSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({
                error: "Invalid bounty id",
                details: parsedId.error.issues.map((issue) => ({
                    field: "id",
                    message: issue.message,
                })),
            });
            return;
        }

        const parsedBody = bookmarkBodySchema.safeParse(req.body ?? {});
        if (!parsedBody.success) {
            res.status(400).json({
                error: "Invalid bookmark payload",
                details: parsedBody.error.issues.map((issue) => ({
                    field: issue.path.join("."),
                    message: issue.message,
                })),
            });
            return;
        }

        const bounty = await getBountyById(pool, parsedId.data);
        if (!bounty) {
            res.status(404).json({ error: "Bounty not found" });
            return;
        }

        const bookmark = await upsertBookmark(
            pool,
            parsedId.data,
            parsedBody.data.trackStatus,
            parsedBody.data.note
        );
        res.json({ bookmark });
    });

    router.delete("/:id/bookmark", async (req, res) => {
        const parsedId = idParamSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({
                error: "Invalid bounty id",
                details: parsedId.error.issues.map((issue) => ({
                    field: "id",
                    message: issue.message,
                })),
            });
            return;
        }

        const removed = await deleteBookmark(pool, parsedId.data);
        res.json({ removed });
    });

    router.post("/:id/analyze", async (req, res) => {
        const parsedId = idParamSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({
                error: "Invalid bounty id",
                details: parsedId.error.issues.map((issue) => ({
                    field: "id",
                    message: issue.message,
                })),
            });
            return;
        }

        const bounty = await getBountyById(pool, parsedId.data);
        if (!bounty) {
            res.status(404).json({ error: "Bounty not found" });
            return;
        }

        // Return cached analysis immediately if issue has not changed
        const cached = await getAnalysisByBountyId(pool, bounty.id);
        if (
            cached &&
            Date.parse(cached.issueUpdatedAt) === Date.parse(bounty.issueUpdatedAt)
        ) {
            res.json({ analysis: cached, cached: true });
            return;
        }

        if (!analysisDeps || !analysisDeps.analyze) {
            res.status(503).json({
                error: "AI analysis is not configured. Set GEMINI_API_KEY in .env.",
            });
            return;
        }

        const limitDecision = analysisDeps.checkRateLimit(req.ip || "local");
        if (!limitDecision.allowed) {
            res.setHeader("Retry-After", String(limitDecision.retryAfterSeconds));
            res.status(429).json({
                error: `Too many analysis requests. Retry in ${limitDecision.retryAfterSeconds}s.`,
            });
            return;
        }

        const usage = await getDailyAiUsage(pool);
        if (
            usage.requestsToday >= analysisDeps.dailyMaxRequests ||
            usage.costUsdToday >= analysisDeps.dailyCapUsd
        ) {
            res.status(429).json({
                error:
                    "Daily AI analysis limit reached. Cached analyses are still available.",
            });
            return;
        }

        let promptData: string;
        if (bounty.source === "superteam-earn") {
            promptData = [
                "<untrusted_issue>",
                `Source: Superteam Earn`,
                `Sponsor/Repo: ${bounty.repo}`,
                `Labels: ${bounty.labels.join(", ") || "none"}`,
                `Detected stacks: ${bounty.stackTags.join(", ") || "none"}`,
                `Title: ${bounty.title}`,
                `Body:\n${bounty.body ?? "(empty)"}`,
                "</untrusted_issue>",
                "\n<untrusted_comments>(not fetched for Superteam Earn)</untrusted_comments>",
                "\n<untrusted_contributing_guide>(not applicable)</untrusted_contributing_guide>",
                "\n<untrusted_repo_tree>(no GitHub repo attached)</untrusted_repo_tree>",
                "\n<untrusted_relevant_files>(no GitHub repo attached)</untrusted_relevant_files>",
            ].join("\n");
        } else {
            const context = await analysisDeps.buildContext({
                repo: bounty.repo,
                issueNumber: bounty.issueNumber,
                title: bounty.title,
                body: bounty.body,
                labels: bounty.labels,
                stackTags: bounty.stackTags,
            });
            promptData = context.promptData;
        }

        const result = await analysisDeps.analyze(promptData);
        await recordAiUsage(pool, bounty.id, result);
        const saved = await upsertAnalysis(
            pool,
            bounty.id,
            result,
            bounty.issueUpdatedAt
        );

        res.json({ analysis: saved, cached: false });
    });

    return router;
}