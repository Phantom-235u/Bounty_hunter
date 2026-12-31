import type pg from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";

function makeFakePool(
    handler: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>
): pg.Pool {
    return {
        query: vi.fn(handler),
    } as unknown as pg.Pool;
}

const SAMPLE_ROW = {
    id: "1",
    source: "github-label",
    kind: "bounty",
    repo: "example/project",
    issue_number: 42,
    url: "https://github.com/example/project/issues/42",
    title: "Fix API bug",
    body: "Detailed issue body",
    language: "TypeScript",
    labels: ["💎 Bounty"],
    stack_tags: ["MERN"],
    stack_details: { MERN: ["Express", "Node.js"] },
    amount: "75.00",
    currency: "USD",
    status: "verified",
    status_reasons: ["Confirmed by official bot algora-pbc[bot] ($75 USD)."],
    assignees: [],
    linked_prs: [
        {
            number: 101,
            title: "Open attempt",
            state: "open",
            merged: false,
            url: "https://github.com/example/project/pull/101",
        },
        {
            number: 99,
            title: "Closed attempt",
            state: "closed",
            merged: false,
            url: "https://github.com/example/project/pull/99",
        },
    ],
    has_open_pr: true,
    has_merged_fix: false,
    comment_count: 5,
    repo_stars: 400,
    repo_created_at: new Date("2022-01-01T00:00:00Z"),
    state: "open",
    issue_created_at: new Date("2026-12-01T00:00:00Z"),
    issue_updated_at: new Date("2026-12-20T00:00:00Z"),
    last_checked_at: new Date("2026-12-29T00:00:00Z"),
};

describe("Bounty Finder API", () => {
    it("GET /api/health returns last successful sync", async () => {
        const pool = makeFakePool(async () => ({
            rows: [
                {
                    finished_at: new Date("2026-12-29T12:00:00Z"),
                    items_fetched: 30,
                },
            ],
        }));

        const res = await request(createApp(pool)).get("/api/health");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            status: "ok",
            lastSuccessfulSyncAt: "2026-12-29T12:00:00.000Z",
            itemsFetched: 30,
        });
    });

    it("GET /api/meta returns config-driven stacks, sources, kindCounts, and open stats", async () => {
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("FROM bookmarks")) {
                return { rows: [{ count: "3" }] };
            }
            if (sql.includes("GROUP BY kind")) {
                return {
                    rows: [
                        { kind: "bounty", count: "51" },
                        { kind: "contribution", count: "18" },
                    ],
                };
            }
            if (sql.includes("GROUP BY status")) {
                return {
                    rows: [
                        { status: "verified", count: "12" },
                        { status: "unconfirmed", count: "19" },
                        { status: "suspicious", count: "20" },
                    ],
                };
            }
            return {
                rows: [
                    { source: "github-label", count: "30" },
                    { source: "superteam-earn", count: "5" },
                ],
            };
        });

        const res = await request(createApp(pool)).get("/api/meta");

        expect(res.status).toBe(200);
        expect(res.body.stacks).toContain("MERN");
        expect(res.body.stacks).toContain("Rust");
        expect(res.body.stacks).toContain("Other");
        expect(res.body.kindCounts).toEqual({ bounty: 51, contribution: 18 });
        expect(res.body.savedCount).toBe(3);
        expect(res.body.sources).toEqual([
            { name: "github-label", count: 30 },
            { name: "superteam-earn", count: 5 },
        ]);
        expect(res.body.stats).toEqual({
            totalOpen: 51,
            verified: 12,
            unconfirmed: 19,
            suspicious: 20,
        });
    });

    it("GET /api/bounties defaults to verified, hides closed/merged, and computes PR counts", async () => {
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("COUNT(*)")) {
                return { rows: [{ count: "1" }] };
            }
            return { rows: [SAMPLE_ROW] };
        });

        const res = await request(createApp(pool)).get("/api/bounties");

        expect(res.status).toBe(200);
        expect(res.body.total).toBe(1);
        expect(res.body.totalPages).toBe(1);
        expect(res.body.items[0].amount).toBe(75);
        expect(res.body.items[0].openPrCount).toBe(1);
        expect(res.body.items[0].closedPrCount).toBe(1);
        expect(res.body.items[0].isCrowded).toBe(true);

        const calls = vi.mocked(pool.query).mock.calls;
        const countSql = String(calls[0]?.[0]);
        expect(countSql).toContain("state = 'open'");
        expect(countSql).toContain("has_merged_fix = FALSE");
        expect(countSql).toContain("b.kind = $1");
        expect(calls[0]?.[1]).toEqual(["bounty", "verified"]);
    });

    it("GET /api/bounties supports kind=contribution filtering", async () => {
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("COUNT(*)")) return { rows: [{ count: "0" }] };
            return { rows: [] };
        });

        const res = await request(createApp(pool)).get(
            "/api/bounties?kind=contribution&status=all"
        );

        expect(res.status).toBe(200);
        const calls = vi.mocked(pool.query).mock.calls;
        expect(String(calls[0]?.[0])).toContain("b.kind = $1");
        expect(calls[0]?.[1]).toEqual(["contribution"]);
    });

    it("GET /api/bounties parses filters, sort, and pagination safely", async () => {
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("COUNT(*)")) {
                return { rows: [{ count: "12" }] };
            }
            return { rows: [] };
        });

        const res = await request(createApp(pool)).get(
            "/api/bounties?status=all&stack=MERN,Python&minPrize=50&maxPrize=500&sort=prize_desc&page=2&limit=5&search=dozer"
        );

        expect(res.status).toBe(200);
        expect(res.body.page).toBe(2);
        expect(res.body.limit).toBe(5);
        expect(res.body.total).toBe(12);
        expect(res.body.totalPages).toBe(3);

        const calls = vi.mocked(pool.query).mock.calls;
        const dataSql = String(calls[1]?.[0]);
        expect(dataSql).toContain("ORDER BY b.amount DESC NULLS LAST");
        expect(calls[1]?.[1]).toEqual([
            "bounty",
            ["MERN", "Python"],
            50,
            500,
            "%dozer%",
            5,
            5,
        ]);
    });

    it("GET /api/bounties rejects limit above 50 and inverted prize ranges", async () => {
        const pool = makeFakePool(async () => ({ rows: [] }));
        const app = createApp(pool);

        const tooMany = await request(app).get("/api/bounties?limit=999");
        expect(tooMany.status).toBe(400);

        const badRange = await request(app).get(
            "/api/bounties?minPrize=500&maxPrize=100"
        );
        expect(badRange.status).toBe(400);
        expect(pool.query).not.toHaveBeenCalled();
    });

    it("GET /api/bounties filters by complexity using analyses join", async () => {
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("COUNT(*)")) return { rows: [{ count: "0" }] };
            return { rows: [] };
        });

        const res = await request(createApp(pool)).get(
            "/api/bounties?complexity=Easy"
        );

        expect(res.status).toBe(200);
        expect(res.body.items).toEqual([]);
        const calls = vi.mocked(pool.query).mock.calls;
        expect(String(calls[0]?.[0])).toContain("LEFT JOIN analyses a");
        expect(calls[0]?.[1]).toEqual(["bounty", "verified", "Easy"]);
    });

    it("GET /api/bounties/:id validates id, handles 404, and returns detail with analysis: null", async () => {
        const pool = makeFakePool(async (sql, params) => {
            if (sql.includes("FROM analyses")) return { rows: [] };
            if (params?.[0] === "999") return { rows: [] };
            return { rows: [SAMPLE_ROW] };
        });
        const app = createApp(pool);

        const badId = await request(app).get("/api/bounties/abc");
        expect(badId.status).toBe(400);

        const missing = await request(app).get("/api/bounties/999");
        expect(missing.status).toBe(404);

        const found = await request(app).get("/api/bounties/1");
        expect(found.status).toBe(200);
        expect(found.body.body).toBe("Detailed issue body");
        expect(found.body.analysis).toBeNull();
        expect(found.body.linkedPrs).toHaveLength(2);
    });

    it("POST /api/bounties/:id/analyze returns cached analysis without calling LLM or rate limit", async () => {
        const cachedAnalysis = {
            complexity: "Medium",
            reason: "Touches two modules.",
            summary: "Fix bug cleanly.",
            skills_needed: ["TypeScript"],
            files_to_check: ["src/api.ts"],
            approaches: ["Add validation"],
            risks: ["Check existing tests"],
            confidence: "Medium",
            model: "gemini-3.5-flash-lite",
            issue_updated_at: SAMPLE_ROW.issue_updated_at,
            created_at: new Date("2026-12-29T10:00:00Z"),
        };

        const analyzeSpy = vi.fn();
        const rateLimitSpy = vi.fn(() => ({ allowed: true, retryAfterSeconds: 0 }));

        const pool = makeFakePool(async (sql) => {
            if (sql.includes("FROM analyses")) return { rows: [cachedAnalysis] };
            return { rows: [SAMPLE_ROW] };
        });

        const app = createApp(pool, {
            analyze: analyzeSpy,
            buildContext: vi.fn(),
            checkRateLimit: rateLimitSpy,
            dailyMaxRequests: 30,
            dailyCapUsd: 0.5,
        });

        const res = await request(app).post("/api/bounties/1/analyze");

        expect(res.status).toBe(200);
        expect(res.body.cached).toBe(true);
        expect(res.body.analysis.complexity).toBe("Medium");
        expect(analyzeSpy).not.toHaveBeenCalled();
        expect(rateLimitSpy).not.toHaveBeenCalled();
    });

    it("POST /api/bounties/:id/analyze enforces rate limit (429 + Retry-After)", async () => {
        const analyzeSpy = vi.fn();
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("FROM analyses")) return { rows: [] };
            return { rows: [SAMPLE_ROW] };
        });

        const app = createApp(pool, {
            analyze: analyzeSpy,
            buildContext: vi.fn(),
            checkRateLimit: () => ({ allowed: false, retryAfterSeconds: 42 }),
            dailyMaxRequests: 30,
            dailyCapUsd: 0.5,
        });

        const res = await request(app).post("/api/bounties/1/analyze");

        expect(res.status).toBe(429);
        expect(res.headers["retry-after"]).toBe("42");
        expect(analyzeSpy).not.toHaveBeenCalled();
    });

    it("POST /api/bounties/:id/analyze enforces daily cap (429)", async () => {
        const analyzeSpy = vi.fn();
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("FROM analyses")) return { rows: [] };
            if (sql.includes("FROM ai_usage")) {
                return { rows: [{ requests: "30", cost: "0.02" }] };
            }
            return { rows: [SAMPLE_ROW] };
        });

        const app = createApp(pool, {
            analyze: analyzeSpy,
            buildContext: vi.fn(),
            checkRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
            dailyMaxRequests: 30,
            dailyCapUsd: 0.5,
        });

        const res = await request(app).post("/api/bounties/1/analyze");

        expect(res.status).toBe(429);
        expect(analyzeSpy).not.toHaveBeenCalled();
    });

    it("sets security headers and blocks cross-origin POST requests", async () => {
        const pool = makeFakePool(async () => ({
            rows: [{ finished_at: new Date("2026-12-29T12:00:00Z"), items_fetched: 1 }],
        }));
        const app = createApp(pool);

        const health = await request(app).get("/api/health");
        expect(health.headers["x-content-type-options"]).toBe("nosniff");
        expect(health.headers["x-frame-options"]).toBe("DENY");
        expect(health.headers["referrer-policy"]).toBe("no-referrer");
        expect(health.headers["cache-control"]).toBe("no-store");

        const blocked = await request(app)
            .post("/api/bounties/1/analyze")
            .set("Origin", "https://evil.example");
        expect(blocked.status).toBe(403);
        expect(pool.query).toHaveBeenCalledTimes(1); // Only the /api/health query ran
    });

    it("GET /api/bounties?saved=true includes closed/merged bookmarked items", async () => {
        const pool = makeFakePool(async (sql) => {
            if (sql.includes("COUNT(*)")) return { rows: [{ count: "1" }] };
            return {
                rows: [
                    {
                        ...SAMPLE_ROW,
                        bm_track_status: "waiting",
                        bm_note: "Asked maintainer",
                        bm_created_at: new Date("2026-12-31T10:00:00Z"),
                        bm_updated_at: new Date("2026-12-31T10:00:00Z"),
                    },
                ],
            };
        });

        const res = await request(createApp(pool)).get(
            "/api/bounties?saved=true&kind=all&status=all"
        );

        expect(res.status).toBe(200);
        expect(res.body.items[0].bookmark).toEqual({
            trackStatus: "waiting",
            note: "Asked maintainer",
            createdAt: "2026-12-31T10:00:00.000Z",
            updatedAt: "2026-12-31T10:00:00.000Z",
        });
        const calls = vi.mocked(pool.query).mock.calls;
        expect(String(calls[0]?.[0])).toContain("bm.bounty_id IS NOT NULL");
        expect(String(calls[0]?.[0])).not.toContain("b.state = 'open'");
    });

    it("PUT and DELETE /api/bounties/:id/bookmark validate and persist bookmarks", async () => {
        const pool = makeFakePool(async (sql, params) => {
            if (sql.includes("FROM analyses")) return { rows: [] };
            if (sql.includes("INSERT INTO bookmarks")) {
                return {
                    rows: [
                        {
                            track_status: params?.[1],
                            note: params?.[2],
                            created_at: new Date("2026-12-31T12:00:00Z"),
                            updated_at: new Date("2026-12-31T12:00:00Z"),
                        },
                    ],
                };
            }
            if (sql.includes("DELETE FROM bookmarks")) {
                return { rows: [], rowCount: 1 } as unknown as { rows: unknown[] };
            }
            if (params?.[0] === "999") return { rows: [] };
            return { rows: [SAMPLE_ROW] };
        });
        const app = createApp(pool);

        const missing = await request(app)
            .put("/api/bounties/999/bookmark")
            .send({ trackStatus: "waiting" });
        expect(missing.status).toBe(404);

        const invalid = await request(app)
            .put("/api/bounties/1/bookmark")
            .send({ trackStatus: "bogus" });
        expect(invalid.status).toBe(400);

        const saved = await request(app)
            .put("/api/bounties/1/bookmark")
            .send({ trackStatus: "waiting", note: "Asked @owner" });
        expect(saved.status).toBe(200);
        expect(saved.body.bookmark.trackStatus).toBe("waiting");
        expect(saved.body.bookmark.note).toBe("Asked @owner");

        const crossOrigin = await request(app)
            .put("/api/bounties/1/bookmark")
            .set("Origin", "https://evil.example")
            .send({ trackStatus: "saved" });
        expect(crossOrigin.status).toBe(403);

        const removed = await request(app).delete("/api/bounties/1/bookmark");
        expect(removed.status).toBe(200);
        expect(removed.body).toEqual({ removed: true });
    });

    it("returns clean 404 for unknown routes and 500 without leaking DB errors", async () => {
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { });
        const pool = makeFakePool(async () => {
            throw new Error("secret postgres connection string");
        });
        const app = createApp(pool);

        const notFound = await request(app).get("/api/does-not-exist");
        expect(notFound.status).toBe(404);

        const serverError = await request(app).get("/api/health");
        expect(serverError.status).toBe(500);
        expect(serverError.body).toEqual({ error: "Internal server error" });
        expect(JSON.stringify(serverError.body)).not.toContain("secret");

        errorSpy.mockRestore();
    });
});