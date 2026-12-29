import pg from "pg";
const { Pool } = pg;

export function createPool(connectionString: string): pg.Pool {
    if (!connectionString.trim()) {
        throw new Error("DATABASE_URL is missing or empty. ");
    }
    return new Pool({ connectionString });
}