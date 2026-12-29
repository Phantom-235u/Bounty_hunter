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
        expect(calls[0]?.[1]).toEqual(["verified"]);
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
        expect(dataSql).toContain("ORDER BY amount DESC NULLS LAST");
        expect(calls[1]?.[1]).toEqual([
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

    it("GET /api/bounties returns empty list for complexity filter before Phase 5", async () => {
        const pool = makeFakePool(async () => ({ rows: [] }));

        const res = await request(createApp(pool)).get(
            "/api/bounties?complexity=Easy"
        );

        expect(res.status).toBe(200);
        expect(res.body.items).toEqual([]);
        expect(res.body.total).toBe(0);
        expect(pool.query).not.toHaveBeenCalled();
    });

    it("GET /api/bounties/:id validates id, handles 404, and returns detail with analysis: null", async () => {
        const pool = makeFakePool(async (_sql, params) => {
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