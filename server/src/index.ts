import { createApp } from "./app.ts";
import { createPool } from "./queries/db.ts";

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

const pool = createPool(databaseUrl);
const app = createApp(pool);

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