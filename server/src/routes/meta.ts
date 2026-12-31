import { Router } from "express";
import type pg from "pg";
import { z } from "zod";
import stackTagsJson from "../config/stackTags.json" with { type: "json" };
import { getBountyStats } from "../queries/bountiesRead.ts";

const metaQuerySchema = z.object({
  kind: z.enum(["bounty", "contribution", "all"]).default("bounty"),
});

export function createMetaRouter(pool: pg.Pool): Router {
  const router = Router();
  const stacks = [...Object.keys(stackTagsJson), "Other"];

  router.get("/", async (req, res) => {
    const parsed = metaQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid kind parameter" });
      return;
    }

    const stats = await getBountyStats(pool, parsed.data.kind);
    res.json({
      stacks,
      sources: stats.sources,
      kindCounts: stats.kindCounts,
      savedCount: stats.savedCount,
      stats: {
        totalOpen: stats.totalOpen,
        verified: stats.verified,
        unconfirmed: stats.unconfirmed,
        suspicious: stats.suspicious,
      },
    });
  });

  return router;
}
