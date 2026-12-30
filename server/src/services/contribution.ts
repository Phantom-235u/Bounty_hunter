import type { BountyStatus, LinkedPr } from "./verify.ts";

export interface ContributionInput {
    labels: string[];
    assignees: string[];
    state: "open" | "closed";
    linkedPrs: LinkedPr[];
    repoRecentPrCount: number;
    repoRecentMergedCount: number;
}

export interface ContributionAssessment {
    status: BountyStatus;
    reasons: string[];
    hasOpenPr: boolean;
    hasMergedFix: boolean;
    isCrowded: boolean;
}

const NON_HUMAN_LABEL_PATTERNS: RegExp[] = [
    /\bno\s+humans?\b/i,
    /\bai\s+only\b/i,
    /\bautonomo?us\s+agents?\s+only\b/i,
    /\bagents?\s+only\b/i,
];

const BEGINNER_LABELS = new Set([
    "good first issue",
    "good-first-issue",
    "beginner",
    "beginner-friendly",
    "first-timers-only",
    "starter",
    "easy",
]);

export function hasBeginnerLabel(labels: string[]): boolean {
    return labels.some((label) => BEGINNER_LABELS.has(label.trim().toLowerCase()));
}

export function assessContribution(
    input: ContributionInput
): ContributionAssessment {
    const reasons: string[] = [];
    const openPrs = input.linkedPrs.filter((pr) => pr.state === "open" && !pr.merged);
    const mergedPrs = input.linkedPrs.filter((pr) => pr.merged);
    const hasOpenPr = openPrs.length > 0;
    const hasMergedFix = mergedPrs.length > 0;
    const isCrowded = input.assignees.length > 0 || hasOpenPr;

    let status: BountyStatus = "verified";

    if (input.state === "closed") {
        reasons.push("Issue is already closed.");
    }
    if (hasMergedFix) {
        reasons.push(
            `${mergedPrs.length} linked pull request(s) already merged.`
        );
    }

    const nonHumanLabel = input.labels.find((label) =>
        NON_HUMAN_LABEL_PATTERNS.some((pattern) => pattern.test(label))
    );
    if (nonHumanLabel) {
        status = "suspicious";
        reasons.push(
            `Label restricts or targets non-human contributors: "${nonHumanLabel}".`
        );
    }

    if (input.repoRecentPrCount >= 20 && input.repoRecentMergedCount === 0) {
        status = "suspicious";
        reasons.push(
            `Repo has 0 merged PRs among ${input.repoRecentPrCount} recent PR(s) (inactive or unreviewed).`
        );
    }

    if (status === "verified") {
        if (hasBeginnerLabel(input.labels)) {
            reasons.push("Tagged beginner-friendly for open-source contributors.");
        } else {
            reasons.push("Open-source contribution issue in an active repository.");
        }
    }

    if (input.assignees.length > 0) {
        reasons.push(`Assigned to ${input.assignees.join(", ")} (crowded).`);
    }
    if (hasOpenPr) {
        reasons.push(`${openPrs.length} open linked pull request(s) found (crowded).`);
    }

    return {
        status,
        reasons,
        hasOpenPr,
        hasMergedFix,
        isCrowded,
    };
}
