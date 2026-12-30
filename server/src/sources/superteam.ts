import { z } from "zod";
import { upsertBounty } from "../queries/bounties.ts";
import type pg from "pg";
import { classifyStack } from "../services/classify.ts";

const SUPERTEAM_LISTINGS_URL = "https://superteam.fun/api/listings?take=50";

const superteamListingSchema = z.object({
    id: z.string().min(1),
    slug: z.string().min(1),
    title: z.string().min(1),
    type: z.string().default("bounty"),
    status: z.string(),
    rewardAmount: z.number().nullable().optional(),
    token: z.string().nullable().optional(),
    deadline: z.string().nullable().optional(),
    isWinnersAnnounced: z.boolean().optional(),
    agentAccess: z.string().nullable().optional(),
    _count: z
        .object({
            Comments: z.number().optional(),
            Submission: z.number().optional(),
        })
        .optional(),
    sponsor: z.object({
        name: z.string().min(1),
        slug: z.string().min(1),
        isVerified: z.boolean().optional(),
    }),
});

const superteamResponseSchema = z.array(superteamListingSchema);

export type SuperteamListing = z.infer<typeof superteamListingSchema>;

/** Deterministic positive 31-bit integer so Postgres UNIQUE(repo, issue_number) stays idempotent. */
export function hashIdToIssueNumber(externalId: string): number {
    let hash = 2166136261;
    for (let i = 0; i < externalId.length; i += 1) {
        hash ^= externalId.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const positive = hash & 0x7fffffff;
    return positive === 0 ? 1 : positive;
}

export async function fetchSuperteamListings(): Promise<SuperteamListing[]> {
    const response = await fetch(SUPERTEAM_LISTINGS_URL, {
        headers: {
            Accept: "application/json",
        },
    });

    if (!response.ok) {
        throw new Error(`Superteam API returned HTTP ${response.status}`);
    }

    const raw: unknown = await response.json();
    return superteamResponseSchema.parse(raw);
}

export async function syncSuperteamListings(
    pool: pg.Pool
): Promise<{
    fetched: number;
    upserted: number;
    verified: number;
    unconfirmed: number;
}> {
    const listings = await fetchSuperteamListings();
    const now = new Date();
    const nowIso = now.toISOString();

    let upserted = 0;
    let verified = 0;
    let unconfirmed = 0;

    for (const item of listings) {
        if (item.status.toUpperCase() !== "OPEN") continue;
        if (item.isWinnersAnnounced) continue;

        const deadlineMs = item.deadline ? Date.parse(item.deadline) : NaN;
        if (!Number.isNaN(deadlineMs) && deadlineMs < now.getTime()) continue;

        const isSponsorVerified = Boolean(item.sponsor.isVerified);
        const status = isSponsorVerified ? "verified" : "unconfirmed";
        const submissions = item._count?.Submission ?? 0;
        const comments = item._count?.Comments ?? 0;
        const reward =
            typeof item.rewardAmount === "number" && item.rewardAmount > 0
                ? item.rewardAmount
                : null;
        const currency = item.token?.trim() || (reward !== null ? "USDC" : null);

        const reasons: string[] = [];
        if (isSponsorVerified) {
            reasons.push(
                `Verified sponsor "${item.sponsor.name}" on Superteam Earn.`
            );
        } else {
            reasons.push(
                `Sponsor "${item.sponsor.name}" is not marked verified on Superteam Earn.`
            );
        }
        if (item.agentAccess) {
            reasons.push(`Access: ${item.agentAccess}.`);
        }
        if (item.deadline) {
            reasons.push(`Deadline: ${item.deadline}.`);
        }
        if (submissions > 0) {
            reasons.push(`${submissions} submission(s) so far on Superteam Earn.`);
        }

        const classification = classifyStack({
            languages: [],
            filePaths: [],
            packageDependencies: [],
            issueTitle: item.title,
            issueBody: null,
        });

        const labels = ["Superteam Earn", item.type];
        if (item.agentAccess) labels.push(item.agentAccess);

        const bodyLines = [
            `**Sponsor:** ${item.sponsor.name}${isSponsorVerified ? " (Verified)" : ""}`,
            `**Type:** ${item.type}`,
            reward !== null && currency ? `**Reward:** ${reward} ${currency}` : null,
            item.deadline ? `**Deadline:** ${item.deadline}` : null,
            item.agentAccess ? `**Access:** ${item.agentAccess}` : null,
            `**Submissions:** ${submissions}`,
            "",
            "Open the listing on Superteam Earn to view the full requirements and payout details.",
        ].filter((line): line is string => line !== null);

        await upsertBounty(pool, {
            source: "superteam-earn",
            kind: "bounty",
            repo: `superteam/${item.sponsor.slug}`,
            issueNumber: hashIdToIssueNumber(item.id),
            url: `https://superteam.fun/earn/listing/${item.slug}`,
            title: item.title,
            body: bodyLines.join("\n"),
            language: null,
            labels,
            stackTags: classification.tags,
            stackDetails: classification.details,
            amount: reward,
            currency,
            status,
            statusReasons: reasons,
            assignees: [],
            linkedPrs: [],
            hasOpenPr: submissions > 0,
            hasMergedFix: false,
            commentCount: comments,
            repoStars: null,
            repoCreatedAt: null,
            state: "open",
            issueCreatedAt: nowIso,
            issueUpdatedAt: nowIso,
        });

        upserted += 1;
        if (status === "verified") verified += 1;
        else unconfirmed += 1;
    }

    return { fetched: listings.length, upserted, verified, unconfirmed };
}
