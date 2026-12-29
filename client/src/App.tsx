import { useQuery } from "@tanstack/react-query";
import { Link, Route, Routes } from "react-router";
import { fetchHealth } from "./lib/api";
import { formatDateTime } from "./lib/format";
import { BountyDetailPage } from "./pages/BountyDetailPage";
import { BountyListPage } from "./pages/BountyListPage";
import { ThemeToggle } from "./components/ThemaToogle";
export function App() {
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => fetchHealth(signal),
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-lg font-bold tracking-tight text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
            >
              Bounty Finder
            </Link>
            <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Advisory only · Read-only
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            {healthQuery.isLoading && "Checking sync status..."}
            {healthQuery.isError && (
              <span className="font-medium text-rose-600 dark:text-rose-400">
                API offline
              </span>
            )}
            {healthQuery.data && (
              <span>
                Last sync:{" "}
                <strong className="font-medium text-slate-700 dark:text-slate-200">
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

      <main className="mx-auto max-w-6xl px-6 py-8">
        <Routes>
          <Route path="/" element={<BountyListPage />} />
          <Route path="/bounties/:id" element={<BountyDetailPage />} />
          <Route
            path="*"
            element={
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-lg font-semibold">Page not found</h1>
                <Link
                  to="/"
                  className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Back to bounties
                </Link>
              </div>
            }
          />
        </Routes>
      </main>
    </div>
  );
}