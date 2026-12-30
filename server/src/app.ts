import express, { type NextFunction, type Request, type Response } from "express";
import type pg from "pg";
import {
    createBountiesRouter,
    type AnalysisDeps,
} from "./routes/bounties.ts";
import { createHealthRouter } from "./routes/health.ts";
import { createMetaRouter } from "./routes/meta.ts";

export function createApp(
    pool: pg.Pool,
    analysisDeps?: AnalysisDeps
): express.Express {
    const app = express();

    app.disable("x-powered-by");
    app.use(express.json({ limit: "100kb" }));

    app.use("/api/health", createHealthRouter(pool));
    app.use("/api/meta", createMetaRouter(pool));
    app.use("/api/bounties", createBountiesRouter(pool, analysisDeps));

    app.use((_req, res) => {
        res.status(404).json({ error: "Not found" });
    });

    // Express requires all 4 parameters to recognize this as an error handler
    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
        console.error("Unhandled API error:", err);
        if (res.headersSent) return;
        res.status(500).json({ error: "Internal server error" });
    });

    return app;
}