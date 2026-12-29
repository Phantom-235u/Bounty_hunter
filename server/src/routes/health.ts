import { Router } from "express";
import type pg from "pg";
import { getLastSuccessfulSync } from "../queries/bountiesRead.ts";

export function createHealthRouter(pool: pg.Pool): Router {
    const router = Router();

    router.get("/", async (_req, res) => {
        const sync = await getLastSuccessfulSync(pool);
        res.json({
            status: "ok",
            lastSuccessfulSyncAt: sync.lastSuccessfulSyncAt,
            itemsFetched: sync.itemsFetched,
        });
    });

    return router;
}