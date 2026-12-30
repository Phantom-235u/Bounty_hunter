import type { BountyStatus, ItemKind } from "../lib/api";

const STYLES: Record<BountyStatus, string> = {
  verified:
    "border-neutral-300 bg-neutral-100 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100",
  unconfirmed:
    "border-neutral-200 bg-transparent text-neutral-600 dark:border-neutral-700 dark:text-neutral-300",
  suspicious:
    "border-dashed border-neutral-300 bg-transparent text-neutral-500 dark:border-neutral-700 dark:text-neutral-500",
};

const DOT_STYLES: Record<BountyStatus, string> = {
  verified: "bg-neutral-900 dark:bg-neutral-100",
  unconfirmed:
    "border border-neutral-500 bg-transparent dark:border-neutral-400",
  suspicious: "bg-neutral-400 dark:bg-neutral-600",
};

const BOUNTY_LABELS: Record<BountyStatus, string> = {
  verified: "Verified",
  unconfirmed: "Unconfirmed",
  suspicious: "Suspicious",
};

const CONTRIBUTION_LABELS: Record<BountyStatus, string> = {
  verified: "Active",
  unconfirmed: "Needs review",
  suspicious: "Flagged",
};

export function StatusBadge({
  status,
  kind = "bounty",
}: {
  status: BountyStatus;
  kind?: ItemKind;
}) {
  const label =
    kind === "contribution"
      ? CONTRIBUTION_LABELS[status]
      : BOUNTY_LABELS[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[status]}`} />
      {label}
    </span>
  );
}
