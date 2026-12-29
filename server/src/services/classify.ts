import defaultConfigJson from "../config/stackTags.json" with { type: "json" };

export interface StackPartRule {
    hasPackageJson?: boolean;
    languages?: string[];
    packageDeps?: string[];
    keywords?: string[];
}

export interface StackTagRule {
    languages?: string[];
    files?: string[];
    extensions?: string[];
    keywords?: string[];
    parts?: Record<string, StackPartRule>;
}

export type StackTagConfig = Record<string, StackTagRule>;

export interface ClassifyInput {
    languages: string[];
    filePaths: string[];
    packageDependencies: string[];
    issueTitle: string;
    issueBody: string | null;
}

export interface ClassificationResult {
    tags: string[];
    details: Record<string, string[]>;
}

const DEFAULT_CONFIG: StackTagConfig = defaultConfigJson;

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasKeyword(text: string, keyword: string): boolean {
    const escaped = escapeRegex(keyword.toLowerCase());
    const pattern = new RegExp(`(?:^|[^a-z0-9_])${escaped}(?=$|[^a-z0-9_])`, "i");
    return pattern.test(text);
}

function hasExtensionInText(text: string, ext: string): boolean {
    const escaped = escapeRegex(ext.toLowerCase());
    const pattern = new RegExp(`\\S+${escaped}(?=$|[^a-z0-9_])`, "i");
    return pattern.test(text);
}

function fileMatchesAny(filePaths: string[], targetFiles: string[]): boolean {
    const lowerTargets = new Set(targetFiles.map((f) => f.toLowerCase()));
    return filePaths.some((filePath) => {
        const baseName = filePath.split(/[/\\]/).pop()?.toLowerCase() ?? "";
        return lowerTargets.has(baseName);
    });
}

function fileMatchesExtension(filePaths: string[], extensions: string[]): boolean {
    const lowerExts = extensions.map((e) => e.toLowerCase());
    return filePaths.some((filePath) => {
        const lowerPath = filePath.toLowerCase();
        return lowerExts.some((ext) => lowerPath.endsWith(ext));
    });
}

export function classifyStack(
    input: ClassifyInput,
    config: StackTagConfig = DEFAULT_CONFIG
): ClassificationResult {
    const lowerLangs = new Set(input.languages.map((l) => l.toLowerCase()));
    const lowerDeps = new Set(input.packageDependencies.map((d) => d.toLowerCase()));
    const hasPackageJson = fileMatchesAny(input.filePaths, ["package.json"]);
    const issueText = `${input.issueTitle}\n${input.issueBody ?? ""}`;

    const repoMatchedTags: string[] = [];
    const issueMatchedTags: string[] = [];
    const details: Record<string, string[]> = {};

    for (const [tag, rule] of Object.entries(config)) {
        const ruleLangs = rule.languages ?? [];
        const ruleFiles = rule.files ?? [];
        const ruleExts = rule.extensions ?? [];
        const ruleKeywords = rule.keywords ?? [];

        let repoMatched = false;
        let issueMatched = false;

        if (rule.parts) {
            const matchedParts: string[] = [];

            for (const [partName, partRule] of Object.entries(rule.parts)) {
                const partDeps = partRule.packageDeps ?? [];
                const partLangs = partRule.languages ?? [];
                const partKeywords = partRule.keywords ?? [];

                const depHit = partDeps.some((dep) => lowerDeps.has(dep.toLowerCase()));
                const langHit =
                    Boolean(partRule.hasPackageJson) &&
                    hasPackageJson &&
                    partLangs.some((lang) => lowerLangs.has(lang.toLowerCase()));
                const keywordHit = partKeywords.some((kw) => hasKeyword(issueText, kw));

                if (depHit || langHit) {
                    repoMatched = true;
                    matchedParts.push(partName);
                }
                if (keywordHit) {
                    issueMatched = true;
                    if (!matchedParts.includes(partName)) {
                        matchedParts.push(partName);
                    }
                }
            }

            if (matchedParts.length > 0) {
                details[tag] = matchedParts;
            }
        } else {
            const langHit = ruleLangs.some((lang) => lowerLangs.has(lang.toLowerCase()));
            const fileHit =
                fileMatchesAny(input.filePaths, ruleFiles) ||
                fileMatchesExtension(input.filePaths, ruleExts);

            repoMatched = langHit || fileHit;

            const extInIssue = ruleExts.some((ext) => hasExtensionInText(issueText, ext));
            const fileInIssue = ruleFiles.some((file) => hasKeyword(issueText, file));
            const kwInIssue = ruleKeywords.some((kw) => hasKeyword(issueText, kw));

            issueMatched = extInIssue || fileInIssue || kwInIssue;
        }

        if (repoMatched) repoMatchedTags.push(tag);
        if (issueMatched) issueMatchedTags.push(tag);
    }

    // Narrow multi-stack repos when the issue text clearly targets specific stack(s)
    const narrowed =
        repoMatchedTags.length > 1 && issueMatchedTags.length > 0
            ? repoMatchedTags.filter((tag) => issueMatchedTags.includes(tag))
            : [];

    let tags: string[];
    if (narrowed.length > 0) {
        tags = narrowed;
    } else if (repoMatchedTags.length > 0) {
        tags = repoMatchedTags;
    } else if (issueMatchedTags.length > 0) {
        tags = issueMatchedTags;
    } else {
        tags = ["Other"];
    }

    // Keep details only for the final selected tags
    const finalDetails: Record<string, string[]> = {};
    for (const tag of tags) {
        if (details[tag]) {
            finalDetails[tag] = details[tag];
        }
    }

    return { tags, details: finalDetails };
}