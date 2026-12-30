import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  analyzeBounty,
  type Analysis,
  type BountyDetail,
  type Complexity,
} from "../lib/api";
import { formatDateTime } from "../lib/format";

const COMPLEXITY_STYLES: Record<Complexity, string> = {
  Easy: "border-neutral-300 bg-neutral-100 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100",
  Medium:
    "border-neutral-200 bg-transparent text-neutral-700 dark:border-neutral-700 dark:text-neutral-300",
  Hard: "border-dashed border-neutral-400 bg-transparent text-neutral-600 dark:border-neutral-600 dark:text-neutral-400",
};

export function ComplexityBadge({ complexity }: { complexity: Complexity }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${COMPLEXITY_STYLES[complexity]}`}
    >
      {complexity}
    </span>
  );
}

export function AnalysisCard({
  bountyId,
  analysis,
}: {
  bountyId: string;
  analysis: Analysis | null;
}) {
  const queryClient = useQueryClient();

  const analyzeMutation = useMutation({
    mutationFn: () => analyzeBounty(bountyId),
    onSuccess: (data) => {
      queryClient.setQueryData<BountyDetail | undefined>(
        ["bounty", bountyId],
        (prev) =>
          prev
            ? {
                ...prev,
                complexity: data.analysis.complexity,
                analysis: data.analysis,
              }
            : prev
      );
      queryClient.invalidateQueries({ queryKey: ["bounties"] });
    },
  });

  const shown = analyzeMutation.data?.analysis ?? analysis;

  return (
    <section className="rounded-lg border border-neutral-200 bg-card p-6 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-neutral-950 dark:text-neutral-100">
            Complexity &amp; Solution Tips
          </h2>
          {shown ? (
            <>
              <ComplexityBadge complexity={shown.complexity} />
              <span className="rounded-full border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                AI estimate
              </span>
            </>
          ) : (
            <span className="rounded-full border border-neutral-200 px-2.5 py-0.5 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              Not rated yet
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={analyzeMutation.isPending}
          onClick={() => analyzeMutation.mutate()}
          className="rounded-md bg-neutral-950 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-neutral-200 dark:text-neutral-900 dark:hover:bg-neutral-300"
        >
          {analyzeMutation.isPending
            ? "Analyzing..."
            : shown
              ? "Re-check with AI"
              : "Analyze with AI"}
        </button>
      </div>

      {analyzeMutation.isError && (
        <div className="mt-4 rounded-md border border-neutral-900 bg-neutral-100 px-3 py-2 text-xs text-neutral-900 dark:border-neutral-500 dark:bg-neutral-900 dark:text-neutral-100">
          {analyzeMutation.error.message}
        </div>
      )}

      {!shown && !analyzeMutation.isPending && (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">
          Click <strong className="text-neutral-900 dark:text-neutral-200">Analyze with AI</strong>{" "}
          to generate a complexity estimate, files to check, approaches, and
          risks. Results are cached in Postgres and only regenerated if the
          issue changes.
        </p>
      )}

      {shown && (
        <div className="mt-5 space-y-5 text-sm text-neutral-700 dark:text-neutral-300">
          <div className="rounded-md border border-neutral-200 bg-elevated/60 p-3.5 dark:border-neutral-800 dark:bg-elevated">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Why {shown.complexity} · Confidence: {shown.confidence}
            </p>
            <p className="mt-1.5 leading-relaxed text-neutral-800 dark:text-neutral-200">
              {shown.reason}
            </p>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Summary
            </h3>
            <p className="mt-1.5 leading-relaxed">{shown.summary}</p>
          </div>

          {shown.skillsNeeded.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Skills Needed
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {shown.skillsNeeded.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full border border-neutral-200 bg-elevated/60 px-2.5 py-0.5 text-xs text-neutral-800 dark:border-neutral-700 dark:bg-elevated dark:text-neutral-200"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {shown.filesToCheck.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Files to Check
              </h3>
              <ul className="mt-2 space-y-1 font-mono text-xs text-neutral-800 dark:text-neutral-200">
                {shown.filesToCheck.map((file) => (
                  <li
                    key={file}
                    className="rounded-md border border-neutral-200 bg-elevated/60 px-2.5 py-1.5 dark:border-neutral-700 dark:bg-elevated"
                  >
                    {file}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {shown.approaches.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Approaches
              </h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
                {shown.approaches.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {shown.risks.length > 0 && (
            <div className="rounded-md border border-dashed border-neutral-300 p-3.5 dark:border-neutral-700">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
                Risks &amp; Unknowns
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-neutral-700 dark:text-neutral-300">
                {shown.risks.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="border-t border-neutral-200 pt-3 text-xs text-neutral-400 dark:border-neutral-800 dark:text-neutral-500">
            Model: {shown.model} · Generated {formatDateTime(shown.createdAt)}
            {analyzeMutation.data?.cached ? " · Served from cache" : ""}
          </p>
        </div>
      )}
    </section>
  );
}
