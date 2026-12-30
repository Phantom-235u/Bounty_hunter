import { Router } from "express";
import type pg from "pg";
import stackTagsJson from "../config/stackTags.json" with { type: "json" };
import { getBountyStats } from "../queries/bountiesRead.ts";

export function createMetaRouter(pool: pg.Pool): Router {
  const router = Router();
  const stacks = [...Object.keys(stackTagsJson), "Other"];

  router.get("/", async (_req, res) => {
    const stats = await getBountyStats(pool);
    res.json({
      stacks,
      sources: stats.sources,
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
