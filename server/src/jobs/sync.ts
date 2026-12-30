import {
    finishSyncRun,
    getCachedEtag,
    getStoredOpenBounties,
    markBountyClosed,
    saveCachedEtag,
    startSyncRun,
    upsertBounty,
    type ItemKind,
} from "../queries/bounties.ts";
import { createPool } from "../queries/db.ts";
import { classifyStack } from "../services/classify.ts";
import { assessContribution } from "../services/contribution.ts";
import { verifyBounty } from "../services/verify.ts";
import { createGitHubSource } from "../sources/github.ts";
import {
    createGitHubDetailsClient,
    matchLinkedPrs,
} from "../sources/githubDetails.ts";
import { syncSuperteamListings } from "../sources/superteam.ts";
import type { BountySource } from "../sources/types.ts";

function makeIssueKey(repo: string, issueNumber: number): string {
    return `${repo}#${issueNumber}`;
}

function formatSafeError(error: unknown): string {
    if (error && typeof error === "object") {
        const err = error as { status?: unknown; message?: unknown };
        const status =
            typeof err.status === "number" ? `HTTP ${err.status}: ` : "";
        const message =
            typeof err.message === "string" ? err.message : String(error);
        return `${status}${message}`;
    }
    return String(error);
}

function parseCsvEnv(raw: string | undefined, fallback: string[]): string[] {
    if (!raw || !raw.trim()) return fallback;
    return [
        ...new Set(
            raw
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean)
        ),
    ];
}

interface TaggedSource {
    kind: ItemKind;
    source: BountySource;
}

function buildGitHubLabelSources(token: string): TaggedSource[] {
    const labels = parseCsvEnv(process.env.GITHUB_BOUNTY_LABELS, [
        "💎 Bounty",
        "bounty",
    ]);
    const excludedRepos = parseCsvEnv(process.env.GITHUB_EXCLUDED_REPOS, [
        "ClankerNation/OpenAgents",
        "UnsafeLabs/Bounty-Hunters",
    ]);
    const rawMaxPages = Number(process.env.GITHUB_MAX_PAGES || "1");
    const maxPages =
        Number.isInteger(rawMaxPages) && rawMaxPages >= 1 && rawMaxPages <= 10
            ? rawMaxPages
            : 1;

    const excludeClause = excludedRepos
        .map((repo) => `-repo:${repo}`)
        .join(" ");

    const bountySources: TaggedSource[] = labels.map((label, index) => {
        const quotedLabel = /\s|[^\x20-\x7e]/.test(label) ? `"${label}"` : label;
        const prevExcludes = labels
            .slice(0, index)
            .map((prev) =>
                `-label:${/\s|[^\x20-\x7e]/.test(prev) ? `"${prev}"` : prev}`
            )
            .join(" ");
        const slug = label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
        const name =
            label === "💎 Bounty"
                ? "github-label"
                : label.toLowerCase() === "bounty"
                    ? "github-direct-bounty"
                    : `github-label-${slug || index + 1}`;
        const query = ["is:issue", "is:open", `label:${quotedLabel}`, prevExcludes, excludeClause]
            .filter(Boolean)
            .join(" ");

        return {
            kind: "bounty",
            source: createGitHubSource({ token, name, query, perPage: 50, maxPages }),
        };
    });

    const enableOss =
        (process.env.ENABLE_OSS?.trim().toLowerCase() ?? "true") !== "false";
    if (!enableOss) return bountySources;

    const ossLabels = parseCsvEnv(process.env.GITHUB_OSS_LABELS, [
        "good first issue",
        "help wanted",
    ]);
    const ossSources: TaggedSource[] = ossLabels.map((label, index) => {
        const quotedLabel = /\s|[^\x20-\x7e]/.test(label) ? `"${label}"` : label;
        const prevExcludes = ossLabels
            .slice(0, index)
            .map((prev) =>
                `-label:${/\s|[^\x20-\x7e]/.test(prev) ? `"${prev}"` : prev}`
            )
            .join(" ");
        const slug = label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
        const name = `github-oss-${slug || index + 1}`;
        const query = ["is:issue", "is:open", `label:${quotedLabel}`, prevExcludes, excludeClause]
            .filter(Boolean)
            .join(" ");

        return {
            kind: "contribution",
            source: createGitHubSource({ token, name, query, perPage: 50, maxPages }),
        };
    });

    // Run bounty sources first so dual-labeled issues stay categorized as bounties.
    return [...bountySources, ...ossSources];
}

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN?.trim();
    const databaseUrl = process.env.DATABASE_URL?.trim();
    const force = process.argv.includes("--force");

    if (!token) {
        throw new Error(
            "GITHUB_TOKEN is missing or empty. Set it in the root .env file."
        );
    }
    if (!databaseUrl) {
        throw new Error(
            "DATABASE_URL is missing or empty. Set it in the root .env file."
        );
    }

    const pool = createPool(databaseUrl);
    const runId = await startSyncRun(pool);

    let aborted = false;
    const handleAbort = () => {
        aborted = true;
        console.warn("\nAbort requested — finishing current item cleanly...");
    };
    process.once("SIGINT", handleAbort);
    process.once("SIGTERM", handleAbort);

    const enableSuperteam =
        (process.env.ENABLE_SUPERTEAM?.trim().toLowerCase() ?? "true") !== "false";
    const sources: TaggedSource[] = buildGitHubLabelSources(token);
    const details = createGitHubDetailsClient(token);

    let totalFetched = 0;
    let upserted = 0;
    let skippedUnchanged = 0;
    let closedCount = 0;
    let errorCount = 0;
    const counts = { verified: 0, unconfirmed: 0, suspicious: 0 };
    const seenOpenKeys = new Set<string>();

    try {
        const storedOpen = await getStoredOpenBounties(pool);
        const storedByKey = new Map(
            storedOpen.map((row) => [makeIssueKey(row.repo, row.issueNumber), row])
        );

        for (const { kind, source } of sources) {
            if (aborted) break;
            console.log(
                `\nRunning source: ${source.name} (${kind})${force ? " (force)" : ""}`
            );
            const rawBounties = await source.fetchBounties();
            totalFetched += rawBounties.length;

            for (const raw of rawBounties) {
                if (aborted) break;
                const key = makeIssueKey(raw.repo, raw.issueNumber);
                if (seenOpenKeys.has(key)) continue;
                seenOpenKeys.add(key);

                const existing = storedByKey.get(key);
                if (
                    !force &&
                    existing &&
                    Date.parse(existing.issueUpdatedAt) === Date.parse(raw.updatedAt)
                ) {
                    skippedUnchanged += 1;
                    continue;
                }

                try {
                    // Sequential calls per issue avoid GitHub secondary rate-limit bursts
                    const comments = await details.fetchAllComments(
                        raw.repo,
                        raw.issueNumber
                    );
                    const repoPrs = await details.fetchRepoPrs(raw.repo);
                    const repoSnapshot = await details.fetchRepoSnapshot(raw.repo);

                    const trustedBotBodies = comments
                        .filter(
                            (c) =>
                                c.authorLogin.toLowerCase() === "algora-pbc[bot]" &&
                                c.authorType === "Bot"
                        )
                        .map((c) => c.body);

                    const linkedPrs = matchLinkedPrs(
                        raw.issueNumber,
                        repoPrs,
                        trustedBotBodies
                    );

                    const assessment =
                        kind === "contribution"
                            ? (() => {
                                const res = assessContribution({
                                    labels: raw.labels,
                                    assignees: raw.assignees,
                                    state: raw.state,
                                    linkedPrs,
                                    repoRecentPrCount: repoPrs.length,
                                    repoRecentMergedCount: repoPrs.filter((pr) => pr.merged)
                                        .length,
                                });
                                return {
                                    ...res,
                                    amount: null as number | null,
                                    currency: null as string | null,
                                };
                            })()
                            : verifyBounty({
                                repo: raw.repo,
                                title: raw.title,
                                body: raw.body,
                                labels: raw.labels,
                                assignees: raw.assignees,
                                state: raw.state,
                                comments,
                                linkedPrs,
                                repoStars: repoSnapshot.stars,
                                repoCreatedAt: repoSnapshot.createdAt,
                                repoRecentPrCount: repoPrs.length,
                                repoRecentMergedCount: repoPrs.filter((pr) => pr.merged)
                                    .length,
                            });

                    const languages = [...repoSnapshot.languages];
                    if (
                        repoSnapshot.primaryLanguage &&
                        !languages.includes(repoSnapshot.primaryLanguage)
                    ) {
                        languages.unshift(repoSnapshot.primaryLanguage);
                    }

                    const classification = classifyStack({
                        languages,
                        filePaths: repoSnapshot.filePaths,
                        packageDependencies: repoSnapshot.packageDependencies,
                        issueTitle: raw.title,
                        issueBody: raw.body,
                    });

                    await upsertBounty(pool, {
                        source: raw.source,
                        kind,
                        repo: raw.repo,
                        issueNumber: raw.issueNumber,
                        url: raw.url,
                        title: raw.title,
                        body: raw.body,
                        language: repoSnapshot.primaryLanguage,
                        labels: raw.labels,
                        stackTags: classification.tags,
                        stackDetails: classification.details,
                        amount: assessment.amount,
                        currency: assessment.currency,
                        status: assessment.status,
                        statusReasons: assessment.reasons,
                        assignees: raw.assignees,
                        linkedPrs,
                        hasOpenPr: assessment.hasOpenPr,
                        hasMergedFix: assessment.hasMergedFix,
                        commentCount: raw.commentCount,
                        repoStars: repoSnapshot.stars,
                        repoCreatedAt: repoSnapshot.createdAt,
                        state: raw.state,
                        issueCreatedAt: raw.createdAt,
                        issueUpdatedAt: raw.updatedAt,
                    });

                    upserted += 1;
                    counts[assessment.status] += 1;

                    console.log(
                        `  [${kind.toUpperCase()}:${assessment.status.toUpperCase()}] ${key} | stacks=${classification.tags.join(",")} | amount=${assessment.amount ?? "-"} | prs=${linkedPrs.length} | crowded=${assessment.isCrowded}`
                    );
                } catch (error) {
                    errorCount += 1;
                    console.error(
                        `  [ERROR] Failed to process ${key}:`,
                        formatSafeError(error)
                    );
                }
            }
        }

        if (!aborted && enableSuperteam) {
            console.log("\nRunning source: superteam-earn");
            try {
                const st = await syncSuperteamListings(pool);
                totalFetched += st.fetched;
                upserted += st.upserted;
                counts.verified += st.verified;
                counts.unconfirmed += st.unconfirmed;
                console.log(
                    `[superteam-earn] Done: fetched=${st.fetched}, upserted=${st.upserted} (verified=${st.verified}, unconfirmed=${st.unconfirmed})`
                );
            } catch (error) {
                errorCount += 1;
                console.error(
                    "  [ERROR] Failed to sync superteam-earn:",
                    formatSafeError(error)
                );
            }
        }

        if (!aborted) {
            for (const stored of storedOpen) {
                if (aborted) break;
                if (stored.repo.startsWith("superteam/")) continue;
                const key = makeIssueKey(stored.repo, stored.issueNumber);
                if (seenOpenKeys.has(key)) continue;

                const cacheKey = `issue:${key}`;
                try {
                    const cachedEtag = await getCachedEtag(pool, cacheKey);
                    const check = await details.fetchIssueState(
                        stored.repo,
                        stored.issueNumber,
                        cachedEtag
                    );

                    if (check.notModified) continue;
                    if (check.etag) {
                        await saveCachedEtag(pool, cacheKey, check.etag);
                    }
                    if (check.state === "closed") {
                        await markBountyClosed(
                            pool,
                            stored.repo,
                            stored.issueNumber,
                            "Issue closed on GitHub (detected during sync re-check)."
                        );
                        closedCount += 1;
                        console.log(`  [CLOSED] ${key}`);
                    }
                } catch (error) {
                    errorCount += 1;
                    console.error(
                        `  [ERROR] Failed to re-check ${key}:`,
                        formatSafeError(error)
                    );
                }
            }
        }

        if (aborted) {
            await finishSyncRun(
                pool,
                runId,
                "failed",
                totalFetched,
                "Aborted by user."
            );
            process.exitCode = 1;
        } else {
            const summary =
                errorCount > 0 ? `Completed with ${errorCount} item error(s).` : null;
            await finishSyncRun(pool, runId, "succeeded", totalFetched, summary);
        }

        console.log(
            `\nSync ${aborted ? "aborted" : "complete"}: fetched=${totalFetched}, upserted=${upserted}, skipped_unchanged=${skippedUnchanged}, closed=${closedCount}, errors=${errorCount}`
        );
        console.log(
            `Status breakdown (this run): verified=${counts.verified}, unconfirmed=${counts.unconfirmed}, suspicious=${counts.suspicious}`
        );
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await finishSyncRun(pool, runId, "failed", totalFetched, message);
        throw error;
    } finally {
        process.removeListener("SIGINT", handleAbort);
        process.removeListener("SIGTERM", handleAbort);
        await pool.end();
    }
}

main().catch((error) => {
    console.error("Sync aborted:", formatSafeError(error));
    process.exitCode = 1;
});