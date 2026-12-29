import type pg from "pg";
import type { AnalysisOutput, AnalyzeResult } from "../services/analyze.ts";

export interface StoredAnalysis extends AnalysisOutput {
    model: string;
    issueUpdatedAt: string;
    createdAt: string;
}

export interface DailyAiUsage {
    requestsToday: number;
    costUsdToday: number;
}

interface AnalysisRow {
    complexity: "Easy" | "Medium" | "Hard";
    reason: string;
    summary: string;
    skills_needed: string[];
    files_to_check: string[];
    approaches: string[];
    risks: string[];
    confidence: "Low" | "Medium" | "High";
    model: string;
    issue_updated_at: Date;
    created_at: Date;
}

function mapAnalysisRow(row: AnalysisRow): StoredAnalysis {
    return {
        complexity: row.complexity,
        reason: row.reason,
        summary: row.summary,
        skillsNeeded: row.skills_needed,
        filesToCheck: row.files_to_check,
        approaches: row.approaches,
        risks: row.risks,
        confidence: row.confidence,
        model: row.model,
        issueUpdatedAt: row.issue_updated_at.toISOString(),
        createdAt: row.created_at.toISOString(),
    };
}

export async function getAnalysisByBountyId(
    pool: pg.Pool,
    bountyId: string
): Promise<StoredAnalysis | null> {
    const result = await pool.query<AnalysisRow>(
        `
    SELECT
      complexity, reason, summary, skills_needed, files_to_check,
      approaches, risks, confidence, model, issue_updated_at, created_at
    FROM analyses
    WHERE bounty_id = $1
    `,
        [bountyId]
    );

    const row = result.rows[0];
    return row ? mapAnalysisRow(row) : null;
}

export async function upsertAnalysis(
    pool: pg.Pool,
    bountyId: string,
    result: AnalyzeResult,
    issueUpdatedAt: string
): Promise<StoredAnalysis> {
    const a = result.analysis;
    const queryResult = await pool.query<AnalysisRow>(
        `
    INSERT INTO analyses (
      bounty_id, complexity, reason, summary, skills_needed, files_to_check,
      approaches, risks, confidence, model, issue_updated_at, created_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
    ON CONFLICT (bounty_id) DO UPDATE SET
      complexity = EXCLUDED.complexity,
      reason = EXCLUDED.reason,
      summary = EXCLUDED.summary,
      skills_needed = EXCLUDED.skills_needed,
      files_to_check = EXCLUDED.files_to_check,
      approaches = EXCLUDED.approaches,
      risks = EXCLUDED.risks,
      confidence = EXCLUDED.confidence,
      model = EXCLUDED.model,
      issue_updated_at = EXCLUDED.issue_updated_at,
      created_at = NOW()
    RETURNING
      complexity, reason, summary, skills_needed, files_to_check,
      approaches, risks, confidence, model, issue_updated_at, created_at
    `,
        [
            bountyId,
            a.complexity,
            a.reason,
            a.summary,
            a.skillsNeeded,
            a.filesToCheck,
            a.approaches,
            a.risks,
            a.confidence,
            result.model,
            issueUpdatedAt,
        ]
    );

    const row = queryResult.rows[0];
    if (!row) {
        throw new Error("Failed to save analysis.");
    }
    return mapAnalysisRow(row);
}

export async function getDailyAiUsage(pool: pg.Pool): Promise<DailyAiUsage> {
    const result = await pool.query<{
        requests: string;
        cost: string;
    }>(
        `
    SELECT
      COUNT(*)::text AS requests,
      COALESCE(SUM(estimated_cost_usd), 0)::text AS cost
    FROM ai_usage
    WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    `
    );

    const row = result.rows[0];
    return {
        requestsToday: Number(row?.requests ?? "0"),
        costUsdToday: Number(row?.cost ?? "0"),
    };
}

export async function recordAiUsage(
    pool: pg.Pool,
    bountyId: string,
    result: AnalyzeResult
): Promise<void> {
    await pool.query(
        `
    INSERT INTO ai_usage (
      bounty_id, model, input_tokens, output_tokens, estimated_cost_usd
    )
    VALUES ($1, $2, $3, $4, $5)
    `,
        [
            bountyId,
            result.model,
            result.inputTokens,
            result.outputTokens,
            result.estimatedCostUsd,
        ]
    );
}