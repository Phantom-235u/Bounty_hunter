import { Octokit } from "octokit";
import type { BountySource, RawBounty } from "./types.ts";

const DEFAULT_QUERY =
    'is:issue is:open label:"💎 Bounty" -repo:ClankerNation/OpenAgents -repo:UnsafeLabs/Bounty-Hunters';
const REPO_API_PREFIX = "https://api.github.com/repos/";

export interface GitHubSourceOptions {
    token: string;
    name?: string;
    query?: string;
    perPage?: number;
    maxPages?: number;
}

function extractRepoName(repositoryUrl: string): string {
    if (!repositoryUrl.startsWith(REPO_API_PREFIX)) {
        throw new Error(`Unexpected repository_url format: ${repositoryUrl}`);
    }
    return repositoryUrl.slice(REPO_API_PREFIX.length);
}

export function createGitHubSource(options: GitHubSourceOptions): BountySource {
    const sourceName = options.name ?? "github-label";
    const query = options.query ?? DEFAULT_QUERY;
    const perPage = options.perPage ?? 30;
    const maxPages = options.maxPages ?? 1;

    const octokit = new Octokit({
        auth: options.token,
    });

    return {
        name: sourceName,

        async fetchBounties(): Promise<RawBounty[]> {
            const results: RawBounty[] = [];
            let page = 0;

            const iterator = octokit.paginate.iterator(
                octokit.rest.search.issuesAndPullRequests,
                {
                    q: query,
                    sort: "updated",
                    order: "desc",
                    per_page: perPage,
                }
            );

            for await (const response of iterator) {
                page += 1;
                const remaining = response.headers["x-ratelimit-remaining"];
                console.log(
                    `[${sourceName}] page ${page}: ${response.data.length} items (rate remaining: ${remaining ?? "unknown"})`
                );

                for (const item of response.data) {
                    if (item.pull_request) continue;

                    const labels = item.labels
                        .map((label) => (typeof label === "string" ? label : label.name))
                        .filter((name): name is string => Boolean(name));

                    const assignees = (item.assignees ?? []).map(
                        (assignee) => assignee.login
                    );

                    results.push({
                        source: sourceName,
                        repo: extractRepoName(item.repository_url),
                        issueNumber: item.number,
                        url: item.html_url,
                        title: item.title,
                        body: item.body ?? null,
                        labels,
                        assignees,
                        commentCount: item.comments,
                        state: item.state === "closed" ? "closed" : "open",
                        createdAt: item.created_at,
                        updatedAt: item.updated_at,
                    });
                }

                if (page >= maxPages) break;
            }

            return results;
        },
    };
}