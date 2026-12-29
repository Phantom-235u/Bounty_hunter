export interface IssueComment {
    authorLogin: string;
    authorType: string;
    body: string;
}

export interface LinkedPr {
    number: number;
    title: string;
    state: "open" | "closed";
    merged: boolean;
    url: string;
}

export interface VerifyInput {
    repo: string;
    title: string;
    body: string | null;
    labels: string[];
    assignees: string[];
    state: "open" | "closed";
    comments: IssueComment[];
    linkedPrs: LinkedPr[];
    repoStars: number | null;
    repoCreatedAt: string | null;
    repoRecentPrCount?: number;
    repoRecentMergedCount?: number;
    now?: Date;
}

export type BountyStatus = "verified" | "unconfirmed" | "suspicious";

export interface VerificationResult {
    status: BountyStatus;
    reasons: string[];
    amount: number | null;
    currency: string | null;
    hasOpenPr: boolean;
    hasMergedFix: boolean;
    isCrowded: boolean;
    shouldHide: boolean;
}

// Verified against Algora's official GitHub App comment structure;
// double-check live API user.login when wiring sync.ts.
const TRUSTED_BOT_LOGINS = new Set(["algora-pbc[bot]"]);
const NEW_REPO_DAYS = 30;
const LOW_STAR_THRESHOLD = 5;

const BOUNTY_AMOUNT_REGEX = /\$\s*([\d,]+(?:\.\d{1,2})?)\s+bounty/gi;
const ATTEMPT_OR_CLAIM_REGEX = /\/(?:attempt|claim)\b/i;
const WALLET_SOLICITATION_REGEX =
    /\b(?:wallet address|monero|xmr|usdc|usdt|solana)\b/i;
const SPOOF_LOGIN_REGEX = /algora/i;
const NON_HUMAN_LABEL_REGEX =
    /(?:no humans|ai[\s-]+only|autonomou?s\s+agents?\s+only)/i;
const MIN_PRS_FOR_HEALTH_CHECK = 20;

function parseStackedUsdBounties(body: string): number[] {
    const amounts: number[] = [];
    for (const match of body.matchAll(BOUNTY_AMOUNT_REGEX)) {
        const raw = match[1]?.replaceAll(",", "");
        const value = Number(raw);
        if (Number.isFinite(value) && value > 0) {
            amounts.push(value);
        }
    }
    return amounts;
}

function isVeryNewLowStarRepo(
    repoCreatedAt: string | null,
    repoStars: number | null,
    now: Date
): boolean {
    if (!repoCreatedAt || repoStars === null) return false;
    const createdMs = Date.parse(repoCreatedAt);
    if (Number.isNaN(createdMs)) return false;

    const ageDays = (now.getTime() - createdMs) / (1000 * 60 * 60 * 24);
    return ageDays < NEW_REPO_DAYS && repoStars < LOW_STAR_THRESHOLD;
}

function collectRepoHealthSignals(input: VerifyInput): string[] {
    const signals: string[] = [];

    for (const label of input.labels) {
        if (NON_HUMAN_LABEL_REGEX.test(label)) {
            signals.push(
                `Label restricts or targets non-human contributors: "${label}".`
            );
            break;
        }
    }

    if (
        input.repoRecentPrCount !== undefined &&
        input.repoRecentMergedCount !== undefined &&
        input.repoRecentPrCount >= MIN_PRS_FOR_HEALTH_CHECK &&
        input.repoRecentMergedCount === 0
    ) {
        signals.push(
            `Repo has 0 merged PRs among ${input.repoRecentPrCount} recent PR(s) (inactive or unreviewed).`
        );
    }

    return signals;
}

export function verifyBounty(input: VerifyInput): VerificationResult {
    const now = input.now ?? new Date();
    const reasons: string[] = [];

    const hasOpenPr = input.linkedPrs.some(
        (pr) => pr.state === "open" && !pr.merged
    );
    const hasMergedFix = input.linkedPrs.some((pr) => pr.merged);
    const isCrowded = input.assignees.length > 0 || hasOpenPr;
    const shouldHide = input.state === "closed" || hasMergedFix;

    // 1. Check trusted platform bot confirmations first
    let verifiedAmount: number | null = null;
    let verifiedBot: string | null = null;
    let verifiedCount = 0;

    for (const comment of input.comments) {
        const login = comment.authorLogin.toLowerCase();
        const isTrustedBot =
            TRUSTED_BOT_LOGINS.has(login) && comment.authorType === "Bot";

        if (!isTrustedBot) continue;

        const amounts = parseStackedUsdBounties(comment.body);
        if (amounts.length === 0) continue;

        verifiedBot = comment.authorLogin;
        verifiedAmount =
            Math.round(amounts.reduce((sum, n) => sum + n, 0) * 100) / 100;
        verifiedCount = amounts.length;
        break;
    }

    let status: BountyStatus;
    let amount: number | null = null;
    let currency: string | null = null;

    const repoHealthSignals = collectRepoHealthSignals(input);

    if (verifiedBot !== null && verifiedAmount !== null) {
        amount = verifiedAmount;
        currency = "USD";
        const lineNote =
            verifiedCount > 1 ? ` across ${verifiedCount} sponsor entries` : "";
        reasons.push(
            `Confirmed by official bot ${verifiedBot} ($${verifiedAmount} USD${lineNote}).`
        );

        if (repoHealthSignals.length > 0) {
            status = "suspicious";
            reasons.push(...repoHealthSignals);
        } else {
            status = "verified";
        }
    } else {
        // 2. Check concrete suspicious signals
        const suspiciousSignals: string[] = [];

        for (const comment of input.comments) {
            const login = comment.authorLogin.toLowerCase();
            const isTrusted =
                TRUSTED_BOT_LOGINS.has(login) && comment.authorType === "Bot";
            if (isTrusted) continue;

            if (SPOOF_LOGIN_REGEX.test(login)) {
                suspiciousSignals.push(
                    `Look-alike or non-bot account "${comment.authorLogin}" mimicking Algora.`
                );
            }

            const hasTemplateAmount = parseStackedUsdBounties(comment.body).length > 0;
            const hasTemplateCommands = ATTEMPT_OR_CLAIM_REGEX.test(comment.body);

            if (
                comment.authorType === "Bot" &&
                hasTemplateAmount &&
                hasTemplateCommands
            ) {
                suspiciousSignals.push(
                    `Unrecognized bot "${comment.authorLogin}" uses an Algora-style bounty template.`
                );
            }

            if (
                (hasTemplateAmount || hasTemplateCommands) &&
                WALLET_SOLICITATION_REGEX.test(comment.body)
            ) {
                suspiciousSignals.push(
                    `Unverified comment from "${comment.authorLogin}" requests crypto wallet/payment details.`
                );
            }
        }

        if (isVeryNewLowStarRepo(input.repoCreatedAt, input.repoStars, now)) {
            suspiciousSignals.push(
                `Very new repo (< ${NEW_REPO_DAYS} days old) with low stars (${input.repoStars}).`
            );
        }

        suspiciousSignals.push(...repoHealthSignals);

        if (suspiciousSignals.length > 0) {
            status = "suspicious";
            reasons.push(...new Set(suspiciousSignals));
        } else {
            status = "unconfirmed";
            reasons.push(
                "No official platform bot confirmation found (label or issue text only)."
            );
        }
    }

    // 3. Append competition & lifecycle reasons regardless of trust status
    if (input.state === "closed") {
        reasons.push("Issue is closed.");
    }
    if (hasMergedFix) {
        reasons.push("A linked pull request has already been merged.");
    }
    if (input.assignees.length > 0) {
        reasons.push(`Already assigned to: ${input.assignees.join(", ")}.`);
    }
    if (hasOpenPr) {
        const openCount = input.linkedPrs.filter(
            (pr) => pr.state === "open" && !pr.merged
        ).length;
        reasons.push(`${openCount} open linked pull request(s) found (crowded).`);
    }

    return {
        status,
        reasons,
        amount,
        currency,
        hasOpenPr,
        hasMergedFix,
        isCrowded,
        shouldHide,
    };
}