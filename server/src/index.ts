import { createApp } from "./app.ts";
import { createPool } from "./queries/db.ts";
import { createGeminiAnalyzer } from "./services/analyze.ts";
import { buildAnalysisContext } from "./services/analysisContext.ts";
import { createRateLimiter } from "./services/rateLimit.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
    throw new Error(
        "DATABASE_URL is missing or empty. Set it in the root .env file."
    );
}

const rawPort = process.env.PORT?.trim() || "3001";
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${rawPort}`);
}

const githubToken = process.env.GITHUB_TOKEN?.trim() || "";
const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || "";
const geminiModel =
    process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const dailyMaxRequests = Number(process.env.AI_DAILY_MAX_REQUESTS || "30");
const dailyCapUsd = Number(process.env.AI_DAILY_CAP_USD || "0.50");

const pool = createPool(databaseUrl);
const app = createApp(pool, {
    analyze: geminiApiKey
        ? createGeminiAnalyzer({ apiKey: geminiApiKey, model: geminiModel })
        : null,
    buildContext: (input) => {
        if (!githubToken) {
            throw new Error("GITHUB_TOKEN is missing in .env.");
        }
        return buildAnalysisContext(githubToken, input);
    },
    checkRateLimit: createRateLimiter({
        maxRequests: 5,
        windowMs: 60_000,
    }),
    dailyMaxRequests:
        Number.isFinite(dailyMaxRequests) && dailyMaxRequests > 0
            ? dailyMaxRequests
            : 30,
    dailyCapUsd:
        Number.isFinite(dailyCapUsd) && dailyCapUsd > 0 ? dailyCapUsd : 0.5,
});

const server = app.listen(port, "127.0.0.1", () => {
    console.log(`Bounty Finder API listening at http://127.0.0.1:${port}`);
});

function shutdown(signal: string): void {
    console.log(`\nReceived ${signal}, shutting down...`);
    server.close(() => {
        pool.end().catch((error) => {
            console.error("Error closing DB pool:", error);
            process.exitCode = 1;
        });
    });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));