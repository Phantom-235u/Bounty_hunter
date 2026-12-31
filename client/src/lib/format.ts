import type { TrackStatus } from "./api";

export const TRACK_STATUS_OPTIONS: Array<{ id: TrackStatus; label: string }> = [
    { id: "saved", label: "Saved" },
    { id: "waiting", label: "Waiting" },
    { id: "in_progress", label: "In progress" },
    { id: "pr_opened", label: "PR opened" },
];

export function formatTrackStatus(status: TrackStatus): string {
    return (
        TRACK_STATUS_OPTIONS.find((opt) => opt.id === status)?.label ?? "Saved"
    );
}

export function formatPrize(
    amount: number | null,
    currency: string | null
): string {
    if (amount === null) return "Not confirmed";
    const code = (currency ?? "USD").toUpperCase();
    const hasCents = !Number.isInteger(amount);

    try {
        return new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: code,
            minimumFractionDigits: hasCents ? 2 : 0,
            maximumFractionDigits: 2,
        }).format(amount);
    } catch {
        // Non-ISO crypto tokens like USDC, USDG, SOL throw RangeError in Intl
        const formatted = new Intl.NumberFormat("en-US", {
            minimumFractionDigits: hasCents ? 2 : 0,
            maximumFractionDigits: 2,
        }).format(amount);
        return `${formatted} ${code}`;
    }
}

export function formatAge(isoDate: string): string {
    const created = Date.parse(isoDate);
    if (Number.isNaN(created)) return "—";

    const diffSeconds = Math.max(0, Math.floor((Date.now() - created) / 1000));
    if (diffSeconds < 60) return "just now";

    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes}m ago`;

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return `${diffDays}d ago`;

    const diffMonths = Math.floor(diffDays / 30);
    if (diffMonths < 12) return `${diffMonths}mo ago`;

    const diffYears = Math.floor(diffMonths / 12);
    return `${diffYears}y ago`;
}

export function formatDateTime(isoDate: string | null): string {
    if (!isoDate) return "Never";
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}

export function isSafeHttpUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
        return false;
    }
}

const BEGINNER_LABEL_SET = new Set([
    "good first issue",
    "good-first-issue",
    "beginner",
    "beginner-friendly",
    "first-timers-only",
    "starter",
    "easy",
]);

export function hasBeginnerLabel(labels: string[]): boolean {
    return labels.some((label) =>
        BEGINNER_LABEL_SET.has(label.trim().toLowerCase())
    );
}

export function formatSourceLabel(source: string): string {
    if (source === "github-label") return "GitHub";
    if (source === "github-direct-bounty") return "GitHub Direct";
    if (source === "superteam-earn") return "Superteam";
    if (source.startsWith("github-oss-")) {
        return `OSS · ${source.replace("github-oss-", "").replace(/-/g, " ")}`;
    }
    if (source.startsWith("github-label-")) {
        return `GitHub · ${source.replace("github-label-", "")}`;
    }
    return source;
}