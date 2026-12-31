import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ComplexityBadge } from "../components/AnalysisCard";
import { BookmarkButton, TrackBadge } from "../components/BookmarkButton";
import { StatusBadge } from "../components/StatusBadge";
import {
  fetchBounties,
  fetchMeta,
  type BountySort,
  type BountyStatus,
  type Complexity,
  type ItemKind,
} from "../lib/api";
import {
  formatAge,
  formatPrize,
  formatSourceLabel,
  hasBeginnerLabel,
} from "../lib/format";

const FALLBACK_STACKS = ["MERN", "Python", "C++", "Rust", "Go", "Java", "Other"];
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

type ViewTab = ItemKind | "saved";

export function BountyListPage() {
  const [viewTab, setViewTab] = useState<ViewTab>("bounty");
  const [status, setStatus] = useState<BountyStatus | "all">("verified");
  const [selectedStacks, setSelectedStacks] = useState<string[]>(loadSavedStacks);
  const [source, setSource] = useState<string>("all");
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

  const isSavedTab = viewTab === "saved";
  const isOss = viewTab === "contribution";
  const metaKind: ItemKind | "all" = isSavedTab ? "all" : viewTab;

  const metaQuery = useQuery({
    queryKey: ["meta", metaKind],
    queryFn: ({ signal }) => fetchMeta(metaKind, signal),
    staleTime: 60_000,
  });

  const queryParams = {
    kind: metaKind,
    status: isSavedTab ? ("all" as const) : status,
    saved: isSavedTab,
    stacks: selectedStacks,
    source: isSavedTab ? "all" : source,
    complexity,
    minPrize: viewTab === "bounty" ? minPrize : "",
    maxPrize: viewTab === "bounty" ? maxPrize : "",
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

  function switchTab(nextTab: ViewTab): void {
    if (nextTab === viewTab) return;
    setViewTab(nextTab);
    setStatus(nextTab === "saved" ? "all" : "verified");
    setSource("all");
    if (nextTab !== "bounty") {
      setMinPrize("");
      setMaxPrize("");
      if (sort === "prize_desc" || sort === "prize_asc") {
        setSort("updated_desc");
      }
    }
    setPage(1);
  }

  function resetFilters(): void {
    setStatus(isSavedTab ? "all" : "verified");
    setSelectedStacks([]);
    setSource("all");
    setComplexity("all");
    setSearchInput("");
    setDebouncedSearch("");
    setMinPrize("");
    setMaxPrize("");
    setSort("updated_desc");
    setPage(1);
  }

  const stackOptions = metaQuery.data?.stacks ?? FALLBACK_STACKS;
  const sourceOptions = metaQuery.data?.sources ?? [];
  const stats = metaQuery.data?.stats;
  const kindCounts = metaQuery.data?.kindCounts;
  const savedCount = metaQuery.data?.savedCount;
  const data = bountiesQuery.data;

  const statCards: Array<{
    key: BountyStatus | "all";
    label: string;
    value: number | string;
  }> = isOss
    ? [
        { key: "all", label: "Open", value: stats?.totalOpen ?? "—" },
        { key: "verified", label: "Active", value: stats?.verified ?? "—" },
        { key: "suspicious", label: "Flagged", value: stats?.suspicious ?? "—" },
      ]
    : [
        { key: "all", label: "Open", value: stats?.totalOpen ?? "—" },
        { key: "verified", label: "Verified", value: stats?.verified ?? "—" },
        { key: "unconfirmed", label: "Unconfirmed", value: stats?.unconfirmed ?? "—" },
        { key: "suspicious", label: "Flagged", value: stats?.suspicious ?? "—" },
      ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-100">
              {isSavedTab
                ? "Saved issues"
                : isOss
                  ? "Open-source issues"
                  : "Open-source bounties"}
            </h1>
            <div
              role="tablist"
              aria-label="Issue type"
              className="inline-flex rounded-md border border-neutral-300 bg-card p-0.5 text-xs dark:border-neutral-700"
            >
              {(
                [
                  { id: "bounty", label: "Bounties", count: kindCounts?.bounty },
                  {
                    id: "contribution",
                    label: "Open Source",
                    count: kindCounts?.contribution,
                  },
                  { id: "saved", label: "Saved", count: savedCount },
                ] as const
              ).map((tab) => {
                const active = viewTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchTab(tab.id)}
                    className={`rounded px-2.5 py-1 font-medium transition ${
                      active
                        ? "bg-neutral-950 text-white dark:bg-neutral-200 dark:text-neutral-900"
                        : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100"
                    }`}
                  >
                    {tab.label}
                    {tab.count !== undefined && (
                      <span
                        className={`ml-1.5 font-mono text-[10px] ${
                          active
                            ? "text-neutral-300 dark:text-neutral-600"
                            : "text-neutral-400 dark:text-neutral-500"
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {isSavedTab
              ? "Your bookmarked bounties and open-source issues — kept here even if they close or sync updates."
              : isOss
                ? "Low-competition contribution issues from active GitHub repos · Filtered by stack and AI difficulty."
                : "Verified across GitHub & Superteam Earn · Filtered by stack, competition, and AI complexity."}
          </p>
        </div>
        {!isSavedTab && sourceOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            {sourceOptions.map((opt) => (
              <span
                key={opt.name}
                className="rounded-md border border-neutral-200 bg-card px-2 py-1 dark:border-neutral-800"
              >
                {formatSourceLabel(opt.name)}{" "}
                <span className="font-mono text-neutral-800 dark:text-neutral-200">
                  {opt.count}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {!isSavedTab && (
        <section
          className={`grid grid-cols-2 gap-3 ${
            isOss ? "md:grid-cols-3" : "md:grid-cols-4"
          }`}
        >
          {statCards.map((card) => {
            const isActive = status === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => {
                  setStatus(card.key);
                  setPage(1);
                }}
                className={`relative overflow-hidden rounded-lg border p-4 text-left transition ${
                  isActive
                    ? "border-neutral-900 bg-elevated text-neutral-950 dark:border-neutral-500 dark:bg-elevated dark:text-neutral-100"
                    : "border-neutral-200 bg-card text-neutral-900 hover:border-neutral-400 dark:border-neutral-800 dark:text-neutral-200 dark:hover:border-neutral-700"
                }`}
              >
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-neutral-900 dark:bg-neutral-200" />
                )}
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  {card.label}
                </p>
                <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">
                  {card.value}
                </p>
              </button>
            );
          })}
        </section>
      )}

      <div className="rounded-lg border border-neutral-200 bg-card p-5 dark:border-neutral-800">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <label
              htmlFor="search"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
            >
              Search
            </label>
            <input
              id="search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Title or repo..."
              className="w-full rounded-md border border-neutral-300 bg-input px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="status"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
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
              className="w-full rounded-md border border-neutral-300 bg-input px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:focus:border-neutral-400"
            >
              {isOss ? (
                <>
                  <option value="verified">Active</option>
                  <option value="suspicious">Flagged</option>
                  <option value="all">All statuses</option>
                </>
              ) : (
                <>
                  <option value="verified">Verified</option>
                  <option value="unconfirmed">Unconfirmed</option>
                  <option value="suspicious">Suspicious</option>
                  <option value="all">All statuses</option>
                </>
              )}
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="sort"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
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
              className="w-full rounded-md border border-neutral-300 bg-input px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:focus:border-neutral-400"
            >
              <option value="updated_desc">Recently updated</option>
              {!isOss && <option value="prize_desc">Highest prize</option>}
              {!isOss && <option value="prize_asc">Lowest prize</option>}
              <option value="created_desc">Newest created</option>
              <option value="updated_asc">Oldest updated</option>
            </select>
          </div>

          {isOss || isSavedTab ? (
            <div className="md:col-span-4">
              <label
                htmlFor="difficulty"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
              >
                Difficulty (AI rating)
              </label>
              <select
                id="difficulty"
                value={complexity}
                onChange={(e) => {
                  setComplexity(e.target.value as Complexity | "all");
                  setPage(1);
                }}
                className="w-full rounded-md border border-neutral-300 bg-input px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:focus:border-neutral-400"
              >
                <option value="all">Any difficulty</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
          ) : (
            <>
              <div className="md:col-span-2">
                <label
                  htmlFor="minPrize"
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
                >
                  Min prize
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
                  className="w-full rounded-md border border-neutral-300 bg-input px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="maxPrize"
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
                >
                  Max prize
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
                  className="w-full rounded-md border border-neutral-300 bg-input px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
                />
              </div>
            </>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1.5 text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Stack
            </span>
            {stackOptions.map((stack) => {
              const active = selectedStacks.includes(stack);
              return (
                <button
                  key={stack}
                  type="button"
                  onClick={() => toggleStack(stack)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "border-neutral-950 bg-neutral-950 text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-neutral-900"
                      : "border-neutral-300 bg-input text-neutral-700 hover:border-neutral-500 dark:border-neutral-700 dark:bg-elevated dark:text-neutral-300 dark:hover:border-neutral-500"
                  }`}
                >
                  {stack}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {sourceOptions.length > 0 && (
              <select
                aria-label="Filter by source"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-neutral-300 bg-input px-2.5 py-1 text-xs text-neutral-800 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:focus:border-neutral-400"
              >
                <option value="all">All sources</option>
                {sourceOptions.map((opt) => (
                  <option key={opt.name} value={opt.name}>
                    {formatSourceLabel(opt.name)} ({opt.count})
                  </option>
                ))}
              </select>
            )}

            {!isOss && !isSavedTab && (
              <select
                aria-label="Filter by complexity"
                value={complexity}
                onChange={(e) => {
                  setComplexity(e.target.value as Complexity | "all");
                  setPage(1);
                }}
                className="rounded-md border border-neutral-300 bg-input px-2.5 py-1 text-xs text-neutral-800 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:text-neutral-200 dark:focus:border-neutral-400"
              >
                <option value="all">Any complexity</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            )}

            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-neutral-500 underline-offset-4 hover:text-neutral-950 hover:underline dark:text-neutral-400 dark:hover:text-white"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {bountiesQuery.isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-lg border border-neutral-200 bg-card p-5 dark:border-neutral-800"
            >
              <div className="h-3 w-1/3 rounded bg-neutral-200 dark:bg-neutral-800" />
              <div className="mt-3 h-5 w-4/5 rounded bg-neutral-200 dark:bg-neutral-800" />
              <div className="mt-6 flex gap-2">
                <div className="h-5 w-16 rounded-full bg-neutral-200 dark:bg-neutral-800" />
                <div className="h-5 w-16 rounded-full bg-neutral-200 dark:bg-neutral-800" />
              </div>
            </div>
          ))}
        </div>
      )}

      {bountiesQuery.isError && (
        <div className="rounded-lg border border-neutral-900 bg-neutral-100 p-6 text-center dark:border-neutral-600 dark:bg-neutral-900">
          <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
            Could not load bounties: {bountiesQuery.error.message}
          </p>
          <button
            type="button"
            onClick={() => bountiesQuery.refetch()}
            className="mt-3 rounded-md bg-neutral-950 px-4 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            Retry
          </button>
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="rounded-lg border border-neutral-200 bg-card p-12 text-center dark:border-neutral-800">
          <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
            {isSavedTab
              ? "No saved issues yet"
              : isOss
                ? "No matching open-source issues"
                : "No matching bounties"}
          </h2>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {isSavedTab
              ? "Click the ☆ star on any bounty or open-source issue to keep track of it here."
              : isOss
                ? "Run npm run sync inside server/ to fetch contribution issues, or widen your filters."
                : "Try widening your status, source, stack, or prize filters."}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 rounded-md border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
          >
            Reset filters
          </button>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>
              Showing{" "}
              <strong className="font-medium text-neutral-950 dark:text-neutral-100">
                {data.items.length}
              </strong>{" "}
              of{" "}
              <strong className="font-medium text-neutral-950 dark:text-neutral-100">
                {data.total}
              </strong>{" "}
              {isSavedTab
                ? "saved items"
                : isOss
                  ? "open issues"
                  : "open bounties"}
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
                className="group flex flex-col justify-between rounded-lg border border-neutral-200 bg-card p-5 transition duration-150 hover:border-neutral-400 hover:bg-elevated/40 dark:border-neutral-800 dark:hover:border-neutral-600 dark:hover:bg-elevated/60"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="truncate font-mono">
                          {bounty.source === "superteam-earn"
                            ? bounty.repo
                            : `${bounty.repo}#${bounty.issueNumber}`}
                        </span>
                        <span className="shrink-0 rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                          {formatSourceLabel(bounty.source)}
                        </span>
                      </p>
                      <h2 className="mt-2 line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight text-neutral-950 transition group-hover:text-neutral-600 dark:text-neutral-100 dark:group-hover:text-white">
                        {bounty.title}
                      </h2>
                    </div>
                    <div className="flex shrink-0 items-start gap-2 text-right">
                      {bounty.kind === "contribution" ? (
                        <p className="rounded-md border border-neutral-200 bg-elevated/60 px-2 py-1 text-[11px] font-medium text-neutral-700 dark:border-neutral-700 dark:bg-elevated dark:text-neutral-300">
                          {hasBeginnerLabel(bounty.labels)
                            ? "Beginner-friendly"
                            : "Open source"}
                        </p>
                      ) : (
                        <p className="font-mono text-base font-semibold tabular-nums tracking-tight text-neutral-950 dark:text-neutral-100">
                          {formatPrize(bounty.amount, bounty.currency)}
                        </p>
                      )}
                      <BookmarkButton
                        bountyId={bounty.id}
                        bookmark={bounty.bookmark}
                        compact
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={bounty.status} kind={bounty.kind} />
                    {bounty.bookmark && (
                      <TrackBadge status={bounty.bookmark.trackStatus} />
                    )}

                    {bounty.stackTags.map((tag) => {
                      const parts = bounty.stackDetails[tag];
                      const label =
                        parts && parts.length > 0
                          ? `${tag} (${parts.join(", ")})`
                          : tag;
                      return (
                        <span
                          key={tag}
                          className="rounded-md border border-neutral-200 bg-elevated/60 px-2 py-0.5 text-[11px] text-neutral-700 dark:border-neutral-700/80 dark:bg-elevated dark:text-neutral-300"
                        >
                          {label}
                        </span>
                      );
                    })}

                    {bounty.complexity ? (
                      <ComplexityBadge complexity={bounty.complexity} />
                    ) : (
                      <span className="rounded-md border border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-400 dark:border-neutral-800 dark:text-neutral-500">
                        Unrated
                      </span>
                    )}
                  </div>

                  {bounty.bookmark?.note && (
                    <p className="mt-3 line-clamp-1 rounded-md border border-dashed border-neutral-300 px-2.5 py-1 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
                      {bounty.bookmark.note}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3 text-xs text-neutral-500 dark:border-neutral-900 dark:text-neutral-400">
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={
                        bounty.isCrowded
                          ? "text-neutral-500 dark:text-neutral-400"
                          : "font-medium text-neutral-950 dark:text-neutral-100"
                      }
                    >
                      {bounty.isCrowded ? "Crowded" : "Low competition"}
                    </span>
                    <span>
                      {bounty.source === "superteam-earn"
                        ? `${bounty.commentCount} comments`
                        : `${bounty.openPrCount} open · ${bounty.closedPrCount} closed PRs`}
                    </span>
                    {bounty.assignees.length > 0 && (
                      <span>{bounty.assignees.length} assigned</span>
                    )}
                  </div>
                  <span>{formatAge(bounty.issueUpdatedAt)}</span>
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
                className="rounded-md border border-neutral-300 bg-card px-4 py-2 text-xs font-medium text-neutral-900 transition hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200"
              >
                Previous
              </button>
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                Page {data.page} of {data.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-neutral-300 bg-card px-4 py-2 text-xs font-medium text-neutral-900 transition hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200"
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
