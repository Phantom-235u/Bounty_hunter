import { describe, expect, it } from "vitest";
import { assessContribution, hasBeginnerLabel } from "./contribution.ts";

describe("assessContribution", () => {
    it("marks a beginner-friendly issue in an active repo as verified (active)", () => {
        const result = assessContribution({
            labels: ["good first issue", "bug"],
            assignees: [],
            state: "open",
            linkedPrs: [],
            repoRecentPrCount: 25,
            repoRecentMergedCount: 12,
        });

        expect(result.status).toBe("verified");
        expect(result.isCrowded).toBe(false);
        expect(result.reasons[0]).toContain("beginner-friendly");
    });

    it("flags inactive repos with 20+ PRs and 0 merged as suspicious", () => {
        const result = assessContribution({
            labels: ["help wanted"],
            assignees: [],
            state: "open",
            linkedPrs: [],
            repoRecentPrCount: 30,
            repoRecentMergedCount: 0,
        });

        expect(result.status).toBe("suspicious");
        expect(result.reasons.some((r) => r.includes("0 merged PRs"))).toBe(true);
    });

    it("flags non-human-only labels as suspicious", () => {
        const result = assessContribution({
            labels: ["good first issue", "AI only"],
            assignees: [],
            state: "open",
            linkedPrs: [],
            repoRecentPrCount: 5,
            repoRecentMergedCount: 2,
        });

        expect(result.status).toBe("suspicious");
        expect(result.reasons[0]).toContain("non-human");
    });

    it("tracks crowded open PRs and merged fix PRs accurately", () => {
        const result = assessContribution({
            labels: ["help wanted"],
            assignees: ["octocat"],
            state: "open",
            linkedPrs: [
                {
                    number: 10,
                    title: "WIP",
                    state: "open",
                    merged: false,
                    url: "https://github.com/org/repo/pull/10",
                },
                {
                    number: 11,
                    title: "Fix",
                    state: "closed",
                    merged: true,
                    url: "https://github.com/org/repo/pull/11",
                },
            ],
            repoRecentPrCount: 10,
            repoRecentMergedCount: 5,
        });

        expect(result.hasOpenPr).toBe(true);
        expect(result.hasMergedFix).toBe(true);
        expect(result.isCrowded).toBe(true);
        expect(hasBeginnerLabel(["good first issue"])).toBe(true);
        expect(hasBeginnerLabel(["help wanted"])).toBe(false);
    });
});
