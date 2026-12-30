import { Octokit, RequestError } from "octokit";
import { splitRepo } from "../sources/githubDetails.ts";

const MAX_ISSUE_BODY_CHARS = 4_000;
const MAX_COMMENTS = 8;
const MAX_COMMENT_CHARS = 600;
const MAX_CONTRIBUTING_CHARS = 3_000;
const MAX_TREE_PATHS = 200;
const MAX_RELEVANT_FILES = 3;
const MAX_FILE_CHARS = 3_000;
const MAX_TOTAL_CONTEXT_CHARS = 24_000;

const IGNORED_PATH_REGEX =
    /(?:^|\/)(?:node_modules|\.git|dist|build|coverage|__pycache__|\.next)\/|\.(?:png|jpg|jpeg|gif|webp|ico|lock|map|woff2?)$/i;

const SENSITIVE_FILE_REGEX =
    /(?:^|\/)(?:\.env(?:\.[^/]+)?|id_(?:rsa|ed25519|ecdsa|dsa)|\.npmrc|\.pypirc|\.netrc|credentials(?:\.[^/]+)?|secrets?(?:\.[^/]+)?)|\.(?:pem|key|p12|pfx|jks|keystore)$/i;

export function isSensitivePath(filePath: string): boolean {
    return SENSITIVE_FILE_REGEX.test(filePath);
}

export interface AnalysisContextInput {
    repo: string;
    issueNumber: number;
    title: string;
    body: string | null;
    labels: string[];
    stackTags: string[];
}

export interface BuiltAnalysisContext {
    promptData: string;
    includedFiles: string[];
    hadContributingGuide: boolean;
    truncated: boolean;
}

function isHttpStatus(error: unknown, status: number): boolean {
    return error instanceof RequestError && error.status === status;
}

function truncate(text: string, maxChars: number): {
    text: string;
    wasTruncated: boolean;
} {
    if (text.length <= maxChars) {
        return { text, wasTruncated: false };
    }
    return {
        text: `${text.slice(0, maxChars)}\n...[truncated]...`,
        wasTruncated: true,
    };
}

function sanitizeFence(text: string): string {
    // Neutralize attempts to close our <untrusted_...> delimiters early
    return text.replaceAll(/<\/?untrusted_[a-z_]+>/gi, "[redacted-delimiter]");
}

function wrapUntrusted(tag: string, content: string): string {
    return `<untrusted_${tag}>\n${sanitizeFence(content)}\n</untrusted_${tag}>`;
}

function decodeBase64File(encoded: string): string {
    return Buffer.from(encoded, "base64").toString("utf8");
}

function pickRelevantFiles(
    issueText: string,
    treePaths: string[]
): string[] {
    const lowerIssue = issueText.toLowerCase();
    const matches: string[] = [];

    for (const filePath of treePaths) {
        if (isSensitivePath(filePath)) continue;
        const baseName = filePath.split("/").pop() ?? filePath;
        if (baseName.length < 4) continue;

        // Match full path first, or specific filename (avoid noisy names like index.ts)
        const noisyNames = new Set([
            "index.ts",
            "index.js",
            "main.ts",
            "main.py",
            "readme.md",
            "license",
        ]);
        const pathHit = lowerIssue.includes(filePath.toLowerCase());
        const nameHit =
            !noisyNames.has(baseName.toLowerCase()) &&
            lowerIssue.includes(baseName.toLowerCase());

        if (pathHit || nameHit) {
            matches.push(filePath);
            if (matches.length >= MAX_RELEVANT_FILES) break;
        }
    }

    return matches;
}

async function fetchTextFile(
    octokit: Octokit,
    owner: string,
    repo: string,
    path: string
): Promise<string | null> {
    try {
        const res = await octokit.rest.repos.getContent({ owner, repo, path });
        if (
            Array.isArray(res.data) ||
            res.data.type !== "file" ||
            !res.data.content
        ) {
            return null;
        }
        return decodeBase64File(res.data.content);
    } catch (error) {
        if (isHttpStatus(error, 404)) return null;
        throw error;
    }
}

export async function buildAnalysisContext(
    token: string,
    input: AnalysisContextInput
): Promise<BuiltAnalysisContext> {
    const octokit = new Octokit({ auth: token });
    const { owner, repo } = splitRepo(input.repo);
    let truncated = false;

    // 1. Key comments (first page + latest few if needed — capped to save quota)
    const commentsRes = await octokit.rest.issues.listComments({
        owner,
        repo,
        issue_number: input.issueNumber,
        per_page: 30,
    });
    const selectedComments = commentsRes.data.slice(0, MAX_COMMENTS).map((c) => {
        const clipped = truncate(c.body ?? "", MAX_COMMENT_CHARS);
        if (clipped.wasTruncated) truncated = true;
        return `Author: ${c.user?.login ?? "unknown"} (${c.user?.type ?? "User"})\n${clipped.text}`;
    });

    // 2. Repo default branch + filtered file tree
    const repoRes = await octokit.rest.repos.get({ owner, repo });
    const defaultBranch = repoRes.data.default_branch;

    let treePaths: string[] = [];
    try {
        const treeRes = await octokit.rest.git.getTree({
            owner,
            repo,
            tree_sha: defaultBranch,
            recursive: "1",
        });

        if (treeRes.data.truncated) truncated = true;

        treePaths = treeRes.data.tree
            .filter((item) => item.type === "blob" && typeof item.path === "string")
            .map((item) => item.path as string)
            .filter(
                (path) => !IGNORED_PATH_REGEX.test(path) && !isSensitivePath(path)
            );
    } catch (error) {
        if (!isHttpStatus(error, 404) && !isHttpStatus(error, 409)) {
            throw error;
        }
    }

    const shownTreePaths = treePaths.slice(0, MAX_TREE_PATHS);
    if (treePaths.length > MAX_TREE_PATHS) truncated = true;

    // 3. Contributing guide (root or .github/)
    let contributingText =
        (await fetchTextFile(octokit, owner, repo, "CONTRIBUTING.md")) ??
        (await fetchTextFile(octokit, owner, repo, ".github/CONTRIBUTING.md"));
    const hadContributingGuide = contributingText !== null;

    if (contributingText !== null) {
        const clipped = truncate(contributingText, MAX_CONTRIBUTING_CHARS);
        contributingText = clipped.text;
        if (clipped.wasTruncated) truncated = true;
    }

    // 4. Up to 3 relevant files mentioned in the issue that exist in the tree
    const issueCombined = `${input.title}\n${input.body ?? ""}`;
    const candidateFiles = pickRelevantFiles(issueCombined, treePaths);
    const includedFiles: string[] = [];
    const fileSections: string[] = [];

    for (const filePath of candidateFiles) {
        const content = await fetchTextFile(octokit, owner, repo, filePath);
        if (content === null) continue;
        const clipped = truncate(content, MAX_FILE_CHARS);
        if (clipped.wasTruncated) truncated = true;
        includedFiles.push(filePath);
        fileSections.push(`File: ${filePath}\n${clipped.text}`);
    }

    const bodyClipped = truncate(input.body ?? "", MAX_ISSUE_BODY_CHARS);
    if (bodyClipped.wasTruncated) truncated = true;

    const sections: string[] = [
        wrapUntrusted(
            "issue",
            [
                `Repo: ${input.repo}`,
                `Issue: #${input.issueNumber}`,
                `Labels: ${input.labels.join(", ") || "none"}`,
                `Detected stacks: ${input.stackTags.join(", ") || "none"}`,
                `Title: ${input.title}`,
                `Body:\n${bodyClipped.text || "(empty)"}`,
            ].join("\n")
        ),
        wrapUntrusted(
            "comments",
            selectedComments.length > 0
                ? selectedComments.join("\n---\n")
                : "(no comments)"
        ),
        wrapUntrusted(
            "contributing_guide",
            contributingText ?? "(no CONTRIBUTING.md found)"
        ),
        wrapUntrusted(
            "repo_tree",
            shownTreePaths.length > 0
                ? shownTreePaths.join("\n")
                : "(tree unavailable)"
        ),
        wrapUntrusted(
            "relevant_files",
            fileSections.length > 0
                ? fileSections.join("\n===\n")
                : "(no matching files fetched)"
        ),
    ];

    const joined = truncate(sections.join("\n\n"), MAX_TOTAL_CONTEXT_CHARS);
    if (joined.wasTruncated) truncated = true;

    return {
        promptData: joined.text,
        includedFiles,
        hadContributingGuide,
        truncated,
    };
}