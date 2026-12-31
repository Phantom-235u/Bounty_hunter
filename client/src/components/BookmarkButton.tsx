import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  removeBookmark,
  saveBookmark,
  type Bookmark,
  type TrackStatus,
} from "../lib/api";
import { formatTrackStatus } from "../lib/format";

export function TrackBadge({ status }: { status: TrackStatus }) {
  return (
    <span className="inline-flex items-center rounded-md border border-neutral-900 bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-neutral-900">
      {formatTrackStatus(status)}
    </span>
  );
}

export function BookmarkButton({
  bountyId,
  bookmark,
  compact = false,
}: {
  bountyId: string;
  bookmark: Bookmark | null;
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const isSaved = Boolean(bookmark);

  const toggleMutation = useMutation({
    mutationFn: async () => {
      if (isSaved) {
        await removeBookmark(bountyId);
      } else {
        await saveBookmark(bountyId, { trackStatus: "saved", note: "" });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bounties"] });
      queryClient.invalidateQueries({ queryKey: ["bounty", bountyId] });
      queryClient.invalidateQueries({ queryKey: ["meta"] });
    },
  });

  return (
    <button
      type="button"
      aria-label={isSaved ? "Remove bookmark" : "Save bookmark"}
      aria-pressed={isSaved}
      title={isSaved ? "Remove from Saved" : "Save for later"}
      disabled={toggleMutation.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleMutation.mutate();
      }}
      className={`inline-flex items-center justify-center rounded-md border transition disabled:opacity-50 ${
        compact ? "h-7 w-7 text-sm" : "gap-1.5 px-3 py-2 text-xs font-medium"
      } ${
        isSaved
          ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-neutral-900"
          : "border-neutral-300 bg-input text-neutral-700 hover:border-neutral-500 hover:text-neutral-950 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500 dark:hover:text-white"
      }`}
    >
      <span aria-hidden="true">{isSaved ? "★" : "☆"}</span>
      {!compact && <span>{isSaved ? "Saved" : "Save"}</span>}
    </button>
  );
}
