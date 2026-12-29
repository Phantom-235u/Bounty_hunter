import { Octokit, RequestError } from "octokit";
import type { IssueComment, LinkedPr } from "../services/verify.ts";

export interface RepoSnapshot {
    stars: number | null;
    createdAt: string | null;
    primaryLanguage: string | null;
    languages: string[];
    filePaths: string[];
    packageDependencies: string[];
}

export interface IssueStateCheck {
    notModified: boolean;
    state: "open" | "closed" | null;
    etag: string | null;
}

export interface RepoPrSummary {
    number: number;
    title: string;
    body: string;
    state: "open" | "closed";
    merged: boolean;
    url: string;
}

export function splitRepo(repoFullName: string): {
    owner: string;
    repo: string;
} {
    const parts = repoFullName.split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error(`Invalid repo name: ${repoFullName}`);
    }
    return { owner: parts[0], repo: parts[1] };
}

function isHttpStatus(error: unknown, status: number): boolean {
    return error instanceof RequestError && error.status === status;
}

function extractPackageDeps(encodedContent: string): string[] {
    try {
        const raw = Buffer.from(encodedContent, "base64").toString("utf8");
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null) return [];

        const pkg = parsed as {
            dependencies?: Record<string, unknown>;
            devDependencies?: Record<string, unknown>;
        };

        return [
            ...Object.keys(pkg.dependencies ?? {}),
            ...Object.keys(pkg.devDependencies ?? {}),
        ];
    } catch {
        return [];
    }
}

export function matchLinkedPrs(
    issueNumber: number,
    repoPrs: RepoPrSummary[],
    trustedBotCommentBodies: string[]
): LinkedPr[] {
    const issueRefRegex = new RegExp(`(?<!\\w)#${issueNumber}(?!\\d)`);
    const botPrNumbers = new Set<number>();

    for (const body of trustedBotCommentBodies) {
        for (const match of body.matchAll(/\/pull\/(\d+)\b/g)) {
            const num = Number(match[1]);
            if (Number.isInteger(num) && num > 0) {
                botPrNumbers.add(num);
            }
        }
    }

    const matched: LinkedPr[] = [];
    for (const pr of repoPrs) {
        const mentionedInPr =
            issueRefRegex.test(pr.title) || issueRefRegex.test(pr.body);
        const listedByBot = botPrNumbers.has(pr.number);

        if (mentionedInPr || listedByBot) {
            matched.push({
                number: pr.number,
                title: pr.title,
                state: pr.state,
                merged: pr.merged,
                url: pr.url,
            });
        }
    }

    return matched;
}

export function createGitHubDetailsClient(token: string) {
    const octokit = new Octokit({ auth: token });
    const repoCache = new Map<string, RepoSnapshot>();
    const prCache = new Map<string, RepoPrSummary[]>();

    async function fetchAllComments(
        repoFullName: string,
        issueNumber: number
    ): Promise<IssueComment[]> {
        const { owner, repo } = splitRepo(repoFullName);
        const comments: IssueComment[] = [];

        const iterator = octokit.paginate.iterator(
            octokit.rest.issues.listComments,
            {
                owner,
                repo,
                issue_number: issueNumber,
                per_page: 100,
            }
        );

        for await (const response of iterator) {
            for (const comment of response.data) {
                comments.push({
                    authorLogin: comment.user?.login ?? "unknown",
                    authorType: comment.user?.type ?? "User",
                    body: comment.body ?? "",
                });
            }
        }

        return comments;
    }

    async function fetchRepoPrs(repoFullName: string): Promise<RepoPrSummary[]> {
        const cached = prCache.get(repoFullName);
        if (cached) return cached;

        const { owner, repo } = splitRepo(repoFullName);
        const prs: RepoPrSummary[] = [];

        const response = await octokit.rest.pulls.list({
            owner,
            repo,
            state: "all",
            sort: "updated",
            direction: "desc",
            per_page: 100,
        });

        for (const pr of response.data) {
            prs.push({
                number: pr.number,
                title: pr.title,
                body: pr.body ?? "",
                state: pr.state === "closed" ? "closed" : "open",
                merged: Boolean(pr.merged_at),
                url: pr.html_url,
            });
        }

        prCache.set(repoFullName, prs);
        return prs;
    }

    async function fetchRepoSnapshot(repoFullName: string): Promise<RepoSnapshot> {
        const cached = repoCache.get(repoFullName);
        if (cached) return cached;

        const { owner, repo } = splitRepo(repoFullName);

        const repoRes = await octokit.rest.repos.get({ owner, repo });
        const langRes = await octokit.rest.repos.listLanguages({ owner, repo });

        let filePaths: string[] = [];
        let packageDependencies: string[] = [];

        try {
            const rootRes = await octokit.rest.repos.getContent({
                owner,
                repo,
                path: "",
            });

            if (Array.isArray(rootRes.data)) {
                filePaths = rootRes.data.map((entry) => entry.name);
            }
        } catch (error) {
            if (!isHttpStatus(error, 404)) throw error;
        }

        if (filePaths.includes("package.json")) {
            try {
                const pkgRes = await octokit.rest.repos.getContent({
                    owner,
                    repo,
                    path: "package.json",
                });

                if (
                    !Array.isArray(pkgRes.data) &&
                    pkgRes.data.type === "file" &&
                    pkgRes.data.content
                ) {
                    packageDependencies = extractPackageDeps(pkgRes.data.content);
                }
            } catch (error) {
                if (!isHttpStatus(error, 404)) throw error;
            }
        }

        const snapshot: RepoSnapshot = {
            stars: repoRes.data.stargazers_count,
            createdAt: repoRes.data.created_at,
            primaryLanguage: repoRes.data.language ?? null,
            languages: Object.keys(langRes.data),
            filePaths,
            packageDependencies,
        };

        repoCache.set(repoFullName, snapshot);
        return snapshot;
    }

    async function fetchIssueState(
        repoFullName: string,
        issueNumber: number,
        cachedEtag: string | null
    ): Promise<IssueStateCheck> {
        const { owner, repo } = splitRepo(repoFullName);

        try {
            const response = await octokit.rest.issues.get({
                owner,
                repo,
                issue_number: issueNumber,
                headers: cachedEtag ? { "if-none-match": cachedEtag } : {},
            });

            return {
                notModified: false,
                state: response.data.state === "closed" ? "closed" : "open",
                etag: response.headers.etag ?? null,
            };
        } catch (error) {
            if (isHttpStatus(error, 304)) {
                return {
                    notModified: true,
                    state: null,
                    etag: cachedEtag,
                };
            }
            throw error;
        }
    }

    return {
        fetchAllComments,
        fetchRepoPrs,
        fetchRepoSnapshot,
        fetchIssueState,
    };
}