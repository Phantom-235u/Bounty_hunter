export interface RawBounty {
    source: string;
    repo: string;
    issueNumber: number;
    url: string;
    title: string;
    body: string | null;
    labels: string[];
    assignees: string[];
    commentCount: number;
    state: "open" | "closed";
    createdAt: string;
    updatedAt: string;
}

export interface BountySource {
    readonly name: string;
    fetchBounties(): Promise<RawBounty[]>;
}