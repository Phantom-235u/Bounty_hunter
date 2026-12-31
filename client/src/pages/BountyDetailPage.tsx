import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Markdown from "react-markdown";
import { Link, useParams } from "react-router";
import remarkGfm from "remark-gfm";
import { AnalysisCard } from "../components/AnalysisCard";
import { BookmarkButton } from "../components/BookmarkButton";
import { StatusBadge } from "../components/StatusBadge";
import {
  fetchBountyDetail,
  saveBookmark,
  type Bookmark,
  type TrackStatus,
} from "../lib/api";
import {
  formatAge,
  formatDateTime,
  formatPrize,
  formatSourceLabel,
  hasBeginnerLabel,
  isSafeHttpUrl,
  TRACK_STATUS_OPTIONS,
} from "../lib/format";

const SAFE_GITHUB_REPO_REGEX = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

function PersonalTracker({
  bountyId,
  bookmark,
}: {
  bountyId: string;
  bookmark: Bookmark;
}) {
  const queryClient = useQueryClient();
  const [trackStatus, setTrackStatus] = useState<TrackStatus>(
    bookmark.trackStatus
  );
  const [note, setNote] = useState(bookmark.note);
  const [savedFlag, setSavedFlag] = useState(false);

  const mutation = useMutation({
    mutationFn: () => saveBookmark(bountyId, { trackStatus, note }),
    onSuccess: () => {
      setSavedFlag(true);
      queryClient.invalidateQueries({ queryKey: ["bounties"] });
      queryClient.invalidateQueries({ queryKey: ["bounty", bountyId] });
      queryClient.invalidateQueries({ queryKey: ["meta"] });
      window.setTimeout(() => setSavedFlag(false), 1800);
    },
  });

  return (
    <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <div>
        <label
          htmlFor="track-status"
          className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
        >
          Tracker status
        </label>
        <select
          id="track-status"
          value={trackStatus}
          onChange={(e) => setTrackStatus(e.target.value as TrackStatus)}
          className="rounded-md border border-neutral-300 bg-input px-2.5 py-1.5 text-xs text-neutral-900 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:focus:border-neutral-400"
        >
          {TRACK_STATUS_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="min-w-[200px] flex-1">
        <label
          htmlFor="track-note"
          className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
        >
          Personal note
        </label>
        <input
          id="track-note"
          type="text"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Asked maintainer to assign me on Dec 31..."
          className="w-full rounded-md border border-neutral-300 bg-input px-3 py-1.5 text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
        />
      </div>
      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
        className="rounded-md bg-neutral-950 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-200 dark:text-neutral-900 dark:hover:bg-neutral-300"
      >
        {mutation.isPending ? "Saving..." : savedFlag ? "Saved" : "Update"}
      </button>
    </div>
  );
}

export function BountyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [copiedClone, setCopiedClone] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const detailQuery = useQuery({
    queryKey: ["bounty", id],
    queryFn: ({ signal }) => fetchBountyDetail(id ?? "", signal),
    enabled: Boolean(id),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="h-48 animate-pulse rounded-lg border border-neutral-200 bg-card p-6 dark:border-neutral-800" />
        <div className="h-64 animate-pulse rounded-lg border border-neutral-200 bg-card p-6 dark:border-neutral-800" />
      </div>
    );
  }

  if (detailQuery.isError) {
    return (
      <div className="rounded-lg border border-neutral-900 bg-elevated p-6 dark:border-neutral-600">
        <h1 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
          Could not load bounty
        </h1>
        <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
          {detailQuery.error.message}
        </p>
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={() => detailQuery.refetch()}
            className="rounded-md bg-neutral-950 px-4 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-neutral-200 dark:text-neutral-900 dark:hover:bg-neutral-300"
          >
            Retry
          </button>
          <Link
            to="/"
            className="rounded-md border border-neutral-300 bg-card px-4 py-1.5 text-xs font-medium text-neutral-800 hover:bg-elevated dark:border-neutral-700 dark:text-neutral-200"
          >
            Back to bounties
          </Link>
        </div>
      </div>
    );
  }

  const bounty = detailQuery.data;
  if (!bounty) {
    return (
      <div className="rounded-lg border border-neutral-200 bg-card p-10 text-center dark:border-neutral-800">
        <h1 className="text-base font-semibold">Bounty not found</h1>
        <Link
          to="/"
          className="mt-4 inline-block text-sm font-medium text-neutral-950 underline underline-offset-4 hover:opacity-70 dark:text-neutral-100"
        >
          Back to bounties
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center text-xs font-medium text-neutral-500 transition hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
      >
        ← Back to bounties
      </Link>

      <div className="rounded-lg border border-neutral-200 bg-card p-6 dark:border-neutral-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-mono">
                {bounty.source === "superteam-earn"
                  ? bounty.repo
                  : `${bounty.repo}#${bounty.issueNumber}`}
              </span>
              <span className="rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                {formatSourceLabel(bounty.source)}
              </span>
              <span>
                · Created {formatAge(bounty.issueCreatedAt)} · Updated{" "}
                {formatAge(bounty.issueUpdatedAt)}
              </span>
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-100">
              {bounty.title}
            </h1>

            <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={bounty.status} kind={bounty.kind} />
              {bounty.stackTags.map((tag) => {
                const parts = bounty.stackDetails[tag];
                const label =
                  parts && parts.length > 0
                    ? `${tag} (${parts.join(", ")})`
                    : tag;
                return (
                  <span
                    key={tag}
                    className="rounded-full border border-neutral-200 bg-elevated/60 px-2.5 py-0.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-elevated dark:text-neutral-300"
                  >
                    {label}
                  </span>
                );
              })}
              {bounty.language &&
                !bounty.stackTags.some(
                  (tag) => tag.toLowerCase() === bounty.language?.toLowerCase(),
                ) && (
                  <span className="rounded-full border border-neutral-200 px-2.5 py-0.5 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                    {bounty.language}
                  </span>
                )}
              {bounty.repoStars !== null && (
                <span className="rounded-full border border-neutral-200 px-2.5 py-0.5 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                  ★ {bounty.repoStars.toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            {bounty.kind === "contribution" ? (
              <p className="inline-block rounded-md border border-neutral-200 bg-elevated/60 px-2.5 py-1 text-xs font-medium text-neutral-800 dark:border-neutral-700 dark:bg-elevated dark:text-neutral-200">
                {hasBeginnerLabel(bounty.labels)
                  ? "Beginner-friendly"
                  : "Open source"}
              </p>
            ) : (
              <p className="text-3xl font-semibold tabular-nums tracking-tight text-neutral-950 dark:text-neutral-100">
                {formatPrize(bounty.amount, bounty.currency)}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <BookmarkButton
                bountyId={bounty.id}
                bookmark={bounty.bookmark}
              />
              {isSafeHttpUrl(bounty.url) && (
                <a
                  href={bounty.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-md bg-neutral-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800 dark:bg-neutral-200 dark:text-neutral-900 dark:hover:bg-neutral-300"
                >
                  Open ↗
                </a>
              )}
            </div>
          </div>
        </div>

        {bounty.bookmark && (
          <PersonalTracker
            key={bounty.bookmark.updatedAt}
            bountyId={bounty.id}
            bookmark={bounty.bookmark}
          />
        )}

        {bounty.source !== "superteam-earn" &&
          SAFE_GITHUB_REPO_REGEX.test(bounty.repo) && (() => {
            const cloneUrl = `https://github.com/${bounty.repo}.git`;
            const cloneCmd = `git clone ${cloneUrl}`;
            const vscodeCloneUrl = `vscode://vscode.git/clone?url=${encodeURIComponent(cloneUrl)}`;
            const githubDevUrl = `https://github.dev/${bounty.repo}`;

            const handleCopyClone = async () => {
              try {
                await navigator.clipboard.writeText(cloneCmd);
                setCopiedClone(true);
                if (copyTimerRef.current !== null) {
                  window.clearTimeout(copyTimerRef.current);
                }
                copyTimerRef.current = window.setTimeout(() => {
                  setCopiedClone(false);
                }, 2000);
              } catch {
                window.prompt("Copy git clone command:", cloneCmd);
              }
            };

            return (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Workspace
                  </span>
                  <a
                    href={vscodeCloneUrl}
                    className="inline-flex items-center rounded-md border border-neutral-300 bg-input px-3 py-1.5 text-xs font-medium text-neutral-900 transition hover:bg-elevated dark:border-neutral-700 dark:text-neutral-200"
                  >
                    Open in VS Code
                  </a>
                  <a
                    href={githubDevUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-md border border-neutral-300 bg-input px-3 py-1.5 text-xs font-medium text-neutral-900 transition hover:bg-elevated dark:border-neutral-700 dark:text-neutral-200"
                  >
                    github.dev ↗
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyClone}
                    className="inline-flex items-center rounded-md border border-neutral-300 bg-input px-3 py-1.5 text-xs font-medium text-neutral-900 transition hover:bg-elevated dark:border-neutral-700 dark:text-neutral-200"
                  >
                    {copiedClone ? "Copied" : "Copy git clone"}
                  </button>
                </div>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Keep VS Code Workspace Trust enabled for unfamiliar repos.
                </span>
              </div>
            );
          })()}
      </div>

      <div className="rounded-lg border border-dashed border-neutral-300 bg-card p-4 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
        <strong className="text-neutral-950 dark:text-neutral-100">
          Before starting work:
        </strong>{" "}
        {bounty.source === "superteam-earn"
          ? "Check the full listing requirements, deadline, eligibility rules, and local crypto tax regulations before submitting."
          : bounty.kind === "contribution"
            ? "Check CONTRIBUTING.md and this repository's rules on AI-assisted contributions, and comment on the issue to confirm it's still open before starting."
            : "Check this repository's rules on AI-assisted contributions, confirm payout terms/eligibility for your country, and ask the maintainer if you can take the issue."}{" "}
        This app only advises and never posts, submits, or claims on external
        platforms.
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <AnalysisCard bountyId={bounty.id} analysis={bounty.analysis} />

          <section className="rounded-lg border border-neutral-200 bg-card p-6 dark:border-neutral-800">
            <h2 className="mb-3 text-sm font-semibold tracking-tight text-neutral-950 dark:text-neutral-100">
              Description
            </h2>
            {bounty.body ? (
              <div className="space-y-3 break-words text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 [&_a]:text-neutral-950 dark:[&_a]:text-neutral-100 [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-elevated dark:[&_code]:bg-elevated [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-neutral-200 dark:[&_pre]:border-neutral-800 [&_pre]:bg-code dark:[&_pre]:bg-code [&_pre]:p-3 [&_pre]:text-neutral-100 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5">
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    a: ({ href, children }) =>
                      href && isSafeHttpUrl(href) ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {children}
                        </a>
                      ) : (
                        <span>{children}</span>
                      ),
                  }}
                >
                  {bounty.body}
                </Markdown>
              </div>
            ) : (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                No description provided.
              </p>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-lg border border-neutral-200 bg-card p-5 dark:border-neutral-800">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Verification Reasons
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
              {bounty.statusReasons.map((reason, idx) => (
                <li
                  key={idx}
                  className="rounded-md border border-neutral-200 bg-elevated/60 px-3 py-2 dark:border-neutral-800 dark:bg-elevated"
                >
                  {reason}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-neutral-400 dark:text-neutral-500">
              Last checked: {formatDateTime(bounty.lastCheckedAt)}
            </p>
          </section>

          <section className="rounded-lg border border-neutral-200 bg-card p-5 dark:border-neutral-800">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Competition &amp; Linked PRs
            </h2>
            <dl className="mt-3 space-y-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex justify-between">
                <dt>Assignees</dt>
                <dd className="font-medium text-neutral-950 dark:text-neutral-100">
                  {bounty.assignees.length > 0
                    ? bounty.assignees.join(", ")
                    : "None"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Open PRs</dt>
                <dd className="font-medium tabular-nums text-neutral-950 dark:text-neutral-100">
                  {bounty.openPrCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Closed PRs</dt>
                <dd className="font-medium tabular-nums text-neutral-950 dark:text-neutral-100">
                  {bounty.closedPrCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Comments</dt>
                <dd className="font-medium tabular-nums text-neutral-950 dark:text-neutral-100">
                  {bounty.commentCount}
                </dd>
              </div>
            </dl>

            {bounty.linkedPrs.length > 0 && (
              <ul className="mt-4 max-h-64 space-y-2 overflow-y-auto border-t border-neutral-200 pt-3 dark:border-neutral-800">
                {bounty.linkedPrs.map((pr) => (
                  <li
                    key={pr.number}
                    className="flex items-start justify-between gap-2 text-xs"
                  >
                    {isSafeHttpUrl(pr.url) ? (
                      <a
                        href={pr.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-1 text-neutral-800 hover:underline dark:text-neutral-200"
                      >
                        #{pr.number} {pr.title}
                      </a>
                    ) : (
                      <span className="line-clamp-1 text-neutral-700 dark:text-neutral-300">
                        #{pr.number} {pr.title}
                      </span>
                    )}
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                        pr.merged
                          ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-neutral-900"
                          : pr.state === "open"
                            ? "border-neutral-400 text-neutral-800 dark:border-neutral-500 dark:text-neutral-200"
                            : "border-neutral-200 text-neutral-400 dark:border-neutral-800 dark:text-neutral-500"
                      }`}
                    >
                      {pr.merged ? "merged" : pr.state}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
