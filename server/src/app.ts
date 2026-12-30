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
    app.use((_req, res, next) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Cache-Control", "no-store");
        next();
    });
    app.use(express.json({ limit: "100kb" }));

    // Block cross-site browser POSTs (e.g., from another open tab) while allowing local clients/curl
    app.use("/api", (req, res, next) => {
        const isMutating =
            req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
        const origin = req.headers.origin;

        if (isMutating && origin) {
            try {
                const parsed = new URL(origin);
                const isLocal =
                    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
                if (!isLocal) {
                    res.status(403).json({ error: "Cross-origin request blocked" });
                    return;
                }
            } catch {
                res.status(403).json({ error: "Invalid Origin header" });
                return;
            }
        }
        next();
    });

    app.use("/api/health", createHealthRouter(pool));
    app.use("/api/meta", createMetaRouter(pool));
    app.use("/api/bounties", createBountiesRouter(pool, analysisDeps));

    app.use((_req, res) => {
        res.status(404).json({ error: "Not found" });
    });

    // Express requires all 4 parameters to recognize this as an error handler
    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error("Unhandled API error:", message);
        if (res.headersSent) return;
        res.status(500).json({ error: "Internal server error" });
    });

    return app;
}