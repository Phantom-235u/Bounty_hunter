import { createGitHubSource } from "../sources/github.ts";
import type { BountySource } from "../sources/types.ts";

async function main(): Promise<void> {
    const token = process.env.GITHUB_TOKEN?.trim();
    if (!token) {
        throw new Error(
            "GITHUB_TOKEN is missing or empty. Set it in the root .env file."
        );
    }

    const sources: BountySource[] = [
        createGitHubSource({ token, perPage: 30, maxPages: 1 }),
    ];

    let totalFetched = 0;

    for (const source of sources) {
        console.log(`\nRunning source: ${source.name}`);
        try {
            const bounties = await source.fetchBounties();
            totalFetched += bounties.length;

            for (const bounty of bounties) {
                const assigneeText =
                    bounty.assignees.length > 0
                        ? bounty.assignees.join(", ")
                        : "unassigned";

                console.log(
                    [
                        `----------------------------------------`,
                        `${bounty.repo}#${bounty.issueNumber} — ${bounty.title}`,
                        `  URL:       ${bounty.url}`,
                        `  Labels:    ${bounty.labels.join(", ") || "none"}`,
                        `  Assignees: ${assigneeText}`,
                        `  Comments:  ${bounty.commentCount}`,
                        `  Updated:   ${bounty.updatedAt}`,
                    ].join("\n")
                );
            }

            console.log(
                `\n[${source.name}] Done: ${bounties.length} issue(s) printed.`
            );
        } catch (error) {
            console.error(`[${source.name}] Failed:`, error);
            process.exitCode = 1;
        }
    }

    console.log(`\nSync finished. Total issues fetched: ${totalFetched}`);
}

main().catch((error) => {
    console.error("Sync aborted:", error);
    process.exitCode = 1;
});