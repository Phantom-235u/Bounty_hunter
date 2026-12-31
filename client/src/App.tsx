import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Route, Routes } from "react-router";
import { ThemeToggle } from "./components/ThemeToggle";
import { fetchHealth } from "./lib/api";
import { formatDateTime } from "./lib/format";
import { BountyListPage } from "./pages/BountyListPage";

const BountyDetailPage = lazy(() =>
  import("./pages/BountyDetailPage").then((m) => ({
    default: m.BountyDetailPage,
  }))
);

export function App() {
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => fetchHealth(signal),
  });

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-neutral-900 dark:text-neutral-200">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-header backdrop-blur dark:border-neutral-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-neutral-950 transition hover:opacity-75 dark:text-neutral-100"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-neutral-950 text-[11px] font-bold text-white dark:bg-neutral-200 dark:text-neutral-900">
                BF
              </span>
              Bounty Finder
            </Link>
            <span className="hidden rounded-full border border-neutral-200 px-2.5 py-0.5 text-[11px] font-medium text-neutral-500 sm:inline-flex dark:border-neutral-700 dark:text-neutral-400">
              Read-only
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
            {healthQuery.isLoading && "Checking sync..."}
            {healthQuery.isError && (
              <span className="font-medium text-neutral-900 dark:text-neutral-200">
                API offline
              </span>
            )}
            {healthQuery.data && (
              <span>
                Last sync:{" "}
                <strong className="font-medium text-neutral-900 dark:text-neutral-200">
                  {formatDateTime(healthQuery.data.lastSuccessfulSyncAt)}
                </strong>
                {healthQuery.data.itemsFetched !== null &&
                  ` (${healthQuery.data.itemsFetched} fetched)`}
              </span>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <Routes>
          <Route path="/" element={<BountyListPage />} />
          <Route
            path="/bounties/:id"
            element={
              <Suspense
                fallback={
                  <div className="space-y-4">
                    <div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-48 animate-pulse rounded-lg border border-neutral-200 bg-card p-6 dark:border-neutral-800" />
                  </div>
                }
              >
                <BountyDetailPage />
              </Suspense>
            }
          />
          <Route
            path="*"
            element={
              <div className="rounded-lg border border-neutral-200 bg-card p-10 text-center dark:border-neutral-800">
                <h1 className="text-base font-semibold">Page not found</h1>
                <Link
                  to="/"
                  className="mt-4 inline-block text-sm font-medium text-neutral-950 underline underline-offset-4 hover:opacity-70 dark:text-neutral-100"
                >
                  Back to bounties
                </Link>
              </div>
            }
          />
        </Routes>
      </main>

      <footer className="border-t border-neutral-200 py-6 dark:border-neutral-800/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 text-xs text-neutral-500 dark:text-neutral-500">
          <span>Bounty Finder · Advisory only, never submits or claims</span>
          <span>PolyForm Noncommercial 1.0.0 · Local-first</span>
        </div>
      </footer>
    </div>
  );
}
