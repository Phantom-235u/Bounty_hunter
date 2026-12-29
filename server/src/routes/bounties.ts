import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import { getBountyById, listBounties } from "../queries/bountiesRead.ts";

const listQuerySchema = z
    .object({
        status: z
            .enum(["verified", "unconfirmed", "suspicious", "all"])
            .default("verified"),
        stack: z.union([z.string(), z.array(z.string())]).optional(),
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

export function createBountiesRouter(pool: pg.Pool): Router {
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

        // Phase 5 adds the analyses table; until then no bounty has a complexity rating
        if (q.complexity) {
            res.json({
                items: [],
                page: q.page,
                limit: q.limit,
                total: 0,
                totalPages: 0,
            });
            return;
        }

        const result = await listBounties(pool, {
            status: q.status,
            stacks: parseStacks(q.stack),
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

    return router;
}