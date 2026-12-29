import { describe, expect, it } from "vitest";
import { verifyBounty, type VerifyInput } from "./verify.ts";

const NOW = new Date("2026-12-29T00:00:00Z");

function makeInput(overrides: Partial<VerifyInput> = {}): VerifyInput {
    return {
        repo: "example/project",
        title: "Add feature X",
        body: "Please add feature X.",
        labels: ["💎 Bounty"],
        assignees: [],
        state: "open",
        comments: [],
        linkedPrs: [],
        repoStars: 250,
        repoCreatedAt: "2023-01-10T00:00:00Z",
        now: NOW,
        ...overrides,
    };
}

describe("verifyBounty", () => {
    it("verifies official Algora bot comments and sums stacked bounties", () => {
        const result = verifyBounty(
            makeInput({
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $50 bounty • gittare\n💎 $25 bounty • Arakoo.ai\n/attempt #290",
                    },
                ],
            })
        );

        expect(result.status).toBe("verified");
        expect(result.amount).toBe(75);
        expect(result.currency).toBe("USD");
        expect(result.shouldHide).toBe(false);
        expect(result.isCrowded).toBe(false);
        expect(result.reasons[0]).toContain("2 sponsor entries");
    });

    it("flags an unrecognized look-alike bot requesting crypto wallets as suspicious", () => {
        const result = verifyBounty(
            makeInput({
                title: "[ Bounty $9k ] Fix endpoint validation",
                comments: [
                    {
                        authorLogin: "clanker-journalist[bot]",
                        authorType: "Bot",
                        body: "💎 $9000 bounty\nComment /attempt #173\nPayment: USDC / XMR / Solana\nAddress: <your wallet address>",
                    },
                ],
            })
        );

        expect(result.status).toBe("suspicious");
        expect(result.amount).toBeNull();
        expect(result.currency).toBeNull();
        expect(result.reasons.some((r) => r.includes("clanker-journalist"))).toBe(
            true
        );
    });

    it("rejects a regular User account spoofing Algora", () => {
        const result = verifyBounty(
            makeInput({
                comments: [
                    {
                        authorLogin: "algora-pbc",
                        authorType: "User",
                        body: "💎 $500 bounty",
                    },
                ],
            })
        );

        expect(result.status).toBe("suspicious");
        expect(result.amount).toBeNull();
    });

    it("marks label-only or title-only issues as unconfirmed without trusting the amount", () => {
        const result = verifyBounty(
            makeInput({
                title: "[$200 bounty] Fix bug",
                labels: ["💎 Bounty", "$200"],
                comments: [],
            })
        );

        expect(result.status).toBe("unconfirmed");
        expect(result.amount).toBeNull();
        expect(result.currency).toBeNull();
    });

    it("flags assigned issues as crowded without hiding them", () => {
        const result = verifyBounty(
            makeInput({
                assignees: ["alice"],
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $100 bounty",
                    },
                ],
            })
        );

        expect(result.status).toBe("verified");
        expect(result.isCrowded).toBe(true);
        expect(result.shouldHide).toBe(false);
        expect(result.reasons.some((r) => r.includes("alice"))).toBe(true);
    });

    it("flags issues with an open linked PR as crowded", () => {
        const result = verifyBounty(
            makeInput({
                linkedPrs: [
                    {
                        number: 444,
                        title: "Attempt fix",
                        state: "open",
                        merged: false,
                        url: "https://github.com/example/project/pull/444",
                    },
                ],
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $100 bounty",
                    },
                ],
            })
        );

        expect(result.hasOpenPr).toBe(true);
        expect(result.isCrowded).toBe(true);
        expect(result.shouldHide).toBe(false);
    });

    it("hides closed issues and keeps the reason", () => {
        const result = verifyBounty(
            makeInput({
                state: "closed",
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $50 bounty",
                    },
                ],
            })
        );

        expect(result.status).toBe("verified");
        expect(result.shouldHide).toBe(true);
        expect(result.reasons).toContain("Issue is closed.");
    });

    it("hides open issues that already have a merged fix PR", () => {
        const result = verifyBounty(
            makeInput({
                state: "open",
                linkedPrs: [
                    {
                        number: 512,
                        title: "Fix issue",
                        state: "closed",
                        merged: true,
                        url: "https://github.com/example/project/pull/512",
                    },
                ],
            })
        );

        expect(result.hasMergedFix).toBe(true);
        expect(result.shouldHide).toBe(true);
    });

    it("flags a very new low-star repo as suspicious, but not a popular new repo", () => {
        const newLowStars = verifyBounty(
            makeInput({
                repoCreatedAt: "2026-12-20T00:00:00Z",
                repoStars: 1,
            })
        );
        expect(newLowStars.status).toBe("suspicious");

        const newPopular = verifyBounty(
            makeInput({
                repoCreatedAt: "2026-12-20T00:00:00Z",
                repoStars: 500,
            })
        );
        expect(newPopular.status).toBe("unconfirmed");
    });

    it("downgrades a bot-confirmed bounty when labels exclude humans", () => {
        const result = verifyBounty(
            makeInput({
                labels: ["💎 Bounty", "AI only allowed - no humans"],
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $900 bounty • Stacylia",
                    },
                ],
            })
        );

        expect(result.status).toBe("suspicious");
        expect(result.amount).toBe(900);
        expect(result.reasons.some((r) => r.includes("algora-pbc[bot]"))).toBe(
            true
        );
        expect(result.reasons.some((r) => r.includes("no humans"))).toBe(true);
    });

    it("downgrades a bot-confirmed bounty when a repo has many recent PRs and zero merged", () => {
        const result = verifyBounty(
            makeInput({
                repoRecentPrCount: 50,
                repoRecentMergedCount: 0,
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $600 bounty",
                    },
                ],
            })
        );

        expect(result.status).toBe("suspicious");
        expect(result.reasons.some((r) => r.includes("0 merged PRs"))).toBe(
            true
        );
    });

    it("keeps a bot-confirmed bounty verified when the repo actively merges PRs", () => {
        const result = verifyBounty(
            makeInput({
                repoRecentPrCount: 50,
                repoRecentMergedCount: 8,
                comments: [
                    {
                        authorLogin: "algora-pbc[bot]",
                        authorType: "Bot",
                        body: "💎 $250 bounty",
                    },
                ],
            })
        );

        expect(result.status).toBe("verified");
        expect(result.amount).toBe(250);
    });
});