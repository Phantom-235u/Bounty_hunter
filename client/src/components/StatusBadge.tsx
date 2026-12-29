import type { BountyStatus } from "../lib/api";

const STYLES: Record<BountyStatus, string> = {
    verified:
        "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    unconfirmed:
        "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
    suspicious:
        "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
};

const LABELS: Record<BountyStatus, string> = {
    verified: "Verified",
    unconfirmed: "Unconfirmed",
    suspicious: "Suspicious",
};

export function StatusBadge({ status }: { status: BountyStatus }) {
    return (
        <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STYLES[status]}`
            }
        >
            {LABELS[status]}
        </span>
    );
}

