import { useQuery } from "@tanstack/react-query";
import Markdown from "react-markdown";
import { Link, useParams } from "react-router";
import remarkGfm from "remark-gfm";
import { StatusBadge } from "../components/StatusBadge";
import { fetchBountyDetail } from "../lib/api";
import { AnalysisCard } from "../components/AnalysisCard";
import {
    formatAge,
    formatDateTime,
    formatPrize,
    isSafeHttpUrl,
} from "../lib/format";

export function BountyDetailPage() {
    const { id } = useParams<{ id: string }>();

    const detailQuery = useQuery({
        queryKey: ["bounty", id],
        queryFn: ({ signal }) => fetchBountyDetail(id ?? "", signal),
        enabled: Boolean(id),
    });

    if (detailQuery.isLoading) {
        return (
            <div className="space-y-4">
                <div className="h-4 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900" />
                <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900" />
            </div>
        );
    }

    if (detailQuery.isError) {
        return (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 dark:border-rose-900 dark:bg-rose-950/40">
                <h1 className="text-base font-semibold text-rose-800 dark:text-rose-300">
                    Could not load bounty
                </h1>
                <p className="mt-1 text-sm text-rose-700 dark:text-rose-300">
                    {detailQuery.error.message}
                </p>
                <div className="mt-4 flex gap-3">
                    <button
                        type="button"
                        onClick={() => detailQuery.refetch()}
                        className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                        Retry
                    </button>
                    <Link
                        to="/"
                        className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-base font-semibold">Bounty not found</h1>
                <Link
                    to="/"
                    className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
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
                className="inline-flex items-center text-xs font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
                ← Back to bounties
            </Link>

            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {bounty.repo}#{bounty.issueNumber} · Created{" "}
                            {formatAge(bounty.issueCreatedAt)} · Updated{" "}
                            {formatAge(bounty.issueUpdatedAt)}
                        </p>
                        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                            {bounty.title}
                        </h1>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <StatusBadge status={bounty.status} />
                            {bounty.stackTags.map((tag) => {
                                const parts = bounty.stackDetails[tag];
                                const label =
                                    parts && parts.length > 0
                                        ? `${tag} (${parts.join(", ")})`
                                        : tag;
                                return (
                                    <span
                                        key={tag}
                                        className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                                    >
                                        {label}
                                    </span>
                                );
                            })}
                            {bounty.language && (
                                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    Primary: {bounty.language}
                                </span>
                            )}
                            {bounty.repoStars !== null && (
                                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    ★ {bounty.repoStars.toLocaleString()}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="shrink-0 text-right">
                        <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                            {formatPrize(bounty.amount, bounty.currency)}
                        </p>
                        {isSafeHttpUrl(bounty.url) && (
                            <a
                                href={bounty.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                            >
                                Open on GitHub ↗
                            </a>
                        )}
                    </div>
                </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
                <strong>Before writing code:</strong> Check this repository&apos;s rules
                on AI-assisted contributions, confirm payout terms/eligibility for your
                country, and ask the maintainer if you can take the issue. This app only
                advises and never posts or claims on GitHub.
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    <AnalysisCard bountyId={bounty.id} analysis={bounty.analysis} />

                    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                        <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                            Issue Description
                        </h2>
                        {bounty.body ? (
                            <div className="space-y-3 break-words text-sm leading-relaxed text-slate-700 dark:text-slate-300 [&_a]:text-indigo-600 dark:[&_a]:text-indigo-400 [&_a]:underline [&_code]:rounded [&_code]:bg-slate-100 dark:[&_code]:bg-slate-800 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-slate-900 dark:[&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:text-slate-100 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5">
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
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                No issue description provided.
                            </p>
                        )}
                    </section>
                </div>

                <aside className="space-y-6">
                    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Verification Reasons
                        </h2>
                        <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                            {bounty.statusReasons.map((reason, idx) => (
                                <li
                                    key={idx}
                                    className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                    {reason}
                                </li>
                            ))}
                        </ul>
                        <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                            Last checked: {formatDateTime(bounty.lastCheckedAt)}
                        </p>
                    </section>

                    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Competition &amp; Linked PRs
                        </h2>
                        <dl className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                            <div className="flex justify-between">
                                <dt>Assignees</dt>
                                <dd className="font-medium text-slate-900 dark:text-slate-100">
                                    {bounty.assignees.length > 0
                                        ? bounty.assignees.join(", ")
                                        : "None"}
                                </dd>
                            </div>
                            <div className="flex justify-between">
                                <dt>Open PRs</dt>
                                <dd className="font-medium text-slate-900 dark:text-slate-100">
                                    {bounty.openPrCount}
                                </dd>
                            </div>
                            <div className="flex justify-between">
                                <dt>Closed PRs</dt>
                                <dd className="font-medium text-slate-900 dark:text-slate-100">
                                    {bounty.closedPrCount}
                                </dd>
                            </div>
                            <div className="flex justify-between">
                                <dt>Comments</dt>
                                <dd className="font-medium text-slate-900 dark:text-slate-100">
                                    {bounty.commentCount}
                                </dd>
                            </div>
                        </dl>

                        {bounty.linkedPrs.length > 0 && (
                            <ul className="mt-4 max-h-64 space-y-2 overflow-y-auto border-t border-slate-100 pt-3 dark:border-slate-800">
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
                                                className="line-clamp-1 text-indigo-600 hover:underline dark:text-indigo-400"
                                            >
                                                #{pr.number} {pr.title}
                                            </a>
                                        ) : (
                                            <span className="line-clamp-1 text-slate-700 dark:text-slate-300">
                                                #{pr.number} {pr.title}
                                            </span>
                                        )}
                                        <span
                                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${pr.merged
                                                ? "bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300"
                                                : pr.state === "open"
                                                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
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