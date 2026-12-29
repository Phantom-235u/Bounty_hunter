import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ComplexityBadge } from "../components/AnalysisCard";
import { StatusBadge } from "../components/StatusBadge";
import {
    fetchBounties,
    type BountySort,
    type BountyStatus,
    type Complexity,
} from "../lib/api";
import { formatAge, formatPrize } from "../lib/format";

const STACK_OPTIONS = ["MERN", "Python", "C++", "Other"] as const;
const STACK_STORAGE_KEY = "bounty-finder:selected-stacks";
const PAGE_LIMIT = 12;

function loadSavedStacks(): string[] {
    try {
        const raw = localStorage.getItem(STACK_STORAGE_KEY);
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((item): item is string => typeof item === "string");
    } catch {
        return [];
    }
}

function saveStacks(stacks: string[]): void {
    try {
        localStorage.setItem(STACK_STORAGE_KEY, JSON.stringify(stacks));
    } catch {
        // Ignore storage errors (private mode / quota)
    }
}

export function BountyListPage() {
    const [status, setStatus] = useState<BountyStatus | "all">("verified");
    const [selectedStacks, setSelectedStacks] = useState<string[]>(loadSavedStacks);
    const [complexity, setComplexity] = useState<Complexity | "all">("all");
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [minPrize, setMinPrize] = useState("");
    const [maxPrize, setMaxPrize] = useState("");
    const [sort, setSort] = useState<BountySort>("updated_desc");
    const [page, setPage] = useState(1);

    useEffect(() => {
        saveStacks(selectedStacks);
    }, [selectedStacks]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedSearch(searchInput);
            setPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [searchInput]);

    const queryParams = {
        status,
        stacks: selectedStacks,
        complexity,
        minPrize,
        maxPrize,
        search: debouncedSearch,
        sort,
        page,
        limit: PAGE_LIMIT,
    };

    const bountiesQuery = useQuery({
        queryKey: ["bounties", queryParams],
        queryFn: ({ signal }) => fetchBounties(queryParams, signal),
    });

    function toggleStack(stack: string): void {
        setPage(1);
        setSelectedStacks((prev) =>
            prev.includes(stack) ? prev.filter((s) => s !== stack) : [...prev, stack]
        );
    }

    function resetFilters(): void {
        setStatus("verified");
        setSelectedStacks([]);
        setComplexity("all");
        setSearchInput("");
        setDebouncedSearch("");
        setMinPrize("");
        setMaxPrize("");
        setSort("updated_desc");
        setPage(1);
    }

    const data = bountiesQuery.data;

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="md:col-span-4">
                        <label
                            htmlFor="search"
                            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Search title or repo
                        </label>
                        <input
                            id="search"
                            type="search"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="e.g. onyx, connector, sql..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900/50"
                        />
                    </div>

                    <div className="md:col-span-2">
                        <label
                            htmlFor="status"
                            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Status
                        </label>
                        <select
                            id="status"
                            value={status}
                            onChange={(e) => {
                                setStatus(e.target.value as BountyStatus | "all");
                                setPage(1);
                            }}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-indigo-900/50"
                        >
                            <option value="verified">Verified</option>
                            <option value="unconfirmed">Unconfirmed</option>
                            <option value="suspicious">Suspicious</option>
                            <option value="all">All statuses</option>
                        </select>
                    </div>

                    <div className="md:col-span-2">
                        <label
                            htmlFor="sort"
                            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Sort
                        </label>
                        <select
                            id="sort"
                            value={sort}
                            onChange={(e) => {
                                setSort(e.target.value as BountySort);
                                setPage(1);
                            }}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-indigo-900/50"
                        >
                            <option value="updated_desc">Recently updated</option>
                            <option value="prize_desc">Highest prize</option>
                            <option value="prize_asc">Lowest prize</option>
                            <option value="created_desc">Newest created</option>
                            <option value="updated_asc">Oldest updated</option>
                        </select>
                    </div>

                    <div className="md:col-span-2">
                        <label
                            htmlFor="minPrize"
                            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Min prize ($)
                        </label>
                        <input
                            id="minPrize"
                            type="number"
                            min="0"
                            value={minPrize}
                            onChange={(e) => {
                                setMinPrize(e.target.value);
                                setPage(1);
                            }}
                            placeholder="0"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900/50"
                        />
                    </div>

                    <div className="md:col-span-2">
                        <label
                            htmlFor="maxPrize"
                            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Max prize ($)
                        </label>
                        <input
                            id="maxPrize"
                            type="number"
                            min="0"
                            value={maxPrize}
                            onChange={(e) => {
                                setMaxPrize(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Any"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900/50"
                        />
                    </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="mr-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                            Tech stack:
                        </span>
                        {STACK_OPTIONS.map((stack) => {
                            const active = selectedStacks.includes(stack);
                            return (
                                <button
                                    key={stack}
                                    type="button"
                                    onClick={() => toggleStack(stack)}
                                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${active
                                        ? "border-indigo-600 bg-indigo-600 text-white"
                                        : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-500"
                                        }`}
                                >
                                    {stack}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-3">
                        <select
                            aria-label="Filter by complexity"
                            value={complexity}
                            onChange={(e) => {
                                setComplexity(e.target.value as Complexity | "all");
                                setPage(1);
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                            <option value="all">Any complexity</option>
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                        </select>
                        <button
                            type="button"
                            onClick={resetFilters}
                            className="text-xs font-medium text-slate-500 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100"
                        >
                            Reset filters
                        </button>
                    </div>
                </div>
            </div>

            {bountiesQuery.isLoading && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {Array.from({ length: 4 }).map((_, idx) => (
                        <div
                            key={idx}
                            className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="mt-3 h-5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="mt-6 flex gap-2">
                                <div className="h-5 w-16 rounded-full bg-slate-200 dark:bg-slate-800" />
                                <div className="h-5 w-16 rounded-full bg-slate-200 dark:bg-slate-800" />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {bountiesQuery.isError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900 dark:bg-rose-950/40">
                    <p className="text-sm font-medium text-rose-800 dark:text-rose-300">
                        Could not load bounties: {bountiesQuery.error.message}
                    </p>
                    <button
                        type="button"
                        onClick={() => bountiesQuery.refetch()}
                        className="mt-3 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                        Retry
                    </button>
                </div>
            )}

            {data && data.items.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        No matching bounties found
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Try widening your status, stack, or prize filters.
                    </p>
                    <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                        Reset filters
                    </button>
                </div>
            )}

            {data && data.items.length > 0 && (
                <>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>
                            Showing <strong className="text-slate-700 dark:text-slate-200">{data.items.length}</strong>{" "}
                            of <strong className="text-slate-700 dark:text-slate-200">{data.total}</strong> open
                            bounties
                        </span>
                        <span>
                            Page {data.page} of {data.totalPages}
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {data.items.map((bounty) => (
                            <Link
                                key={bounty.id}
                                to={`/bounties/${bounty.id}`}
                                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
                            >
                                <div>
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                                                {bounty.repo}#{bounty.issueNumber}
                                            </p>
                                            <h2 className="mt-1 line-clamp-2 text-base font-semibold text-slate-900 group-hover:text-indigo-700 dark:text-slate-100 dark:group-hover:text-indigo-400">
                                                {bounty.title}
                                            </h2>
                                        </div>
                                        <div className="shrink-0 text-right">
                                            <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                                                {formatPrize(bounty.amount, bounty.currency)}
                                            </p>
                                        </div>
                                    </div>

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

                                        {bounty.complexity ? (
                                            <ComplexityBadge complexity={bounty.complexity} />
                                        ) : (
                                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                                Not rated yet
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <span
                                            className={
                                                bounty.isCrowded
                                                    ? "font-medium text-amber-700 dark:text-amber-400"
                                                    : "font-medium text-emerald-700 dark:text-emerald-400"
                                            }
                                        >
                                            {bounty.isCrowded ? "Crowded" : "Low competition"}
                                        </span>
                                        <span>
                                            {bounty.openPrCount} open · {bounty.closedPrCount} closed
                                            PRs
                                        </span>
                                        {bounty.assignees.length > 0 && (
                                            <span>{bounty.assignees.length} assigned</span>
                                        )}
                                    </div>
                                    <span>Updated {formatAge(bounty.issueUpdatedAt)}</span>
                                </div>
                            </Link>
                        ))}
                    </div>

                    {data.totalPages > 1 && (
                        <div className="flex items-center justify-center gap-3 pt-2">
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                                Previous
                            </button>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                                Page {data.page} of {data.totalPages}
                            </span>
                            <button
                                type="button"
                                disabled={page >= data.totalPages}
                                onClick={() => setPage((p) => p + 1)}
                                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                                Next
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}