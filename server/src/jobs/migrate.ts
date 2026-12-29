import { readFile } from "node:fs/promises";
import { createPool } from "../queries/db.ts";
import { error } from "node:console";



async function main(): Promise<void> {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
        throw new Error(
            "DATABASE_URL is missing or empty. Set it to the root .env file."
        );
    }


    const schemaUrl = new URL("../../db/schema.sql", import.meta.url);
    const sql = await readFile(schemaUrl, "utf8");

    const Pool = createPool(databaseUrl);
    try {
        await Pool.query(sql);
        console.log("Database schema applied successfully. ");
    } finally {
        await Pool.end();
    }
}

main().catch((error) => {
    console.error("Migration failed:", error);
    process.exitCode = 1;
});