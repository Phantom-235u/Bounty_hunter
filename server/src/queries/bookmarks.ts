import type pg from "pg";

export type TrackStatus = "saved" | "waiting" | "in_progress" | "pr_opened";

export interface Bookmark {
    trackStatus: TrackStatus;
    note: string;
    createdAt: string;
    updatedAt: string;
}

interface BookmarkRow {
    track_status: TrackStatus;
    note: string;
    created_at: Date;
    updated_at: Date;
}

function mapBookmark(row: BookmarkRow): Bookmark {
    return {
        trackStatus: row.track_status,
        note: row.note,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
    };
}

export async function upsertBookmark(
    pool: pg.Pool,
    bountyId: string,
    trackStatus: TrackStatus,
    note: string
): Promise<Bookmark> {
    const result = await pool.query<BookmarkRow>(
        `
    INSERT INTO bookmarks (bounty_id, track_status, note, created_at, updated_at)
    VALUES ($1, $2, $3, NOW(), NOW())
    ON CONFLICT (bounty_id) DO UPDATE SET
      track_status = EXCLUDED.track_status,
      note = EXCLUDED.note,
      updated_at = NOW()
    RETURNING track_status, note, created_at, updated_at
    `,
        [bountyId, trackStatus, note]
    );

    const row = result.rows[0];
    if (!row) {
        throw new Error("Failed to save bookmark.");
    }
    return mapBookmark(row);
}

export async function deleteBookmark(
    pool: pg.Pool,
    bountyId: string
): Promise<boolean> {
    const result = await pool.query(
        `DELETE FROM bookmarks WHERE bounty_id = $1`,
        [bountyId]
    );
    return (result.rowCount ?? 0) > 0;
}
