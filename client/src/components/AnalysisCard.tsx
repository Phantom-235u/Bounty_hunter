import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
    analyzeBounty,
    type Analysis,
    type BountyDetail,
    type Complexity,
} from "../lib/api";
import { formatDateTime } from "../lib/format";

const COMPLEXITY_STYLES: Record<Complexity, string> = {
    Easy: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    Medium:
        "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
    Hard: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
};

export function ComplexityBadge({ complexity }: { complexity: Complexity }) {
    return (
        <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${COMPLEXITY_STYLES[complexity]}`}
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
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Complexity &amp; Solution Tips
                    </h2>
                    {shown ? (
                        <>
                            <ComplexityBadge complexity={shown.complexity} />
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                                AI estimate
                            </span>
                        </>
                    ) : (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                            Not rated yet
                        </span>
                    )}
                </div>

                <button
                    type="button"
                    disabled={analyzeMutation.isPending}
                    onClick={() => analyzeMutation.mutate()}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {analyzeMutation.isPending
                        ? "Analyzing..."
                        : shown
                            ? "Re-check with AI"
                            : "Analyze with AI"}
                </button>
            </div>

            {analyzeMutation.isError && (
                <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                    {analyzeMutation.error.message}
                </div>
            )}

            {!shown && !analyzeMutation.isPending && (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    Click <strong>Analyze with AI</strong> to generate a complexity estimate,
                    files to check, approaches, and risks. Results are cached in Postgres
                    and only regenerated if the issue changes.
                </p>
            )}

            {shown && (
                <div className="mt-4 space-y-4 text-sm text-slate-700 dark:text-slate-300">
                    <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Why {shown.complexity} (Confidence: {shown.confidence})
                        </p>
                        <p className="mt-1">{shown.reason}</p>
                    </div>

                    <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Summary
                        </h3>
                        <p className="mt-1">{shown.summary}</p>
                    </div>

                    {shown.skillsNeeded.length > 0 && (
                        <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Skills Needed
                            </h3>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {shown.skillsNeeded.map((skill) => (
                                    <span
                                        key={skill}
                                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        {skill}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    {shown.filesToCheck.length > 0 && (
                        <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Files to Check
                            </h3>
                            <ul className="mt-1 space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300">
                                {shown.filesToCheck.map((file) => (
                                    <li key={file} className="rounded bg-slate-50 px-2 py-1 dark:bg-slate-800">
                                        {file}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {shown.approaches.length > 0 && (
                        <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Approaches
                            </h3>
                            <ul className="mt-1 list-disc space-y-1 pl-5">
                                {shown.approaches.map((item, idx) => (
                                    <li key={idx}>{item}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {shown.risks.length > 0 && (
                        <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                                Risks &amp; Unknowns
                            </h3>
                            <ul className="mt-1 list-disc space-y-1 pl-5 text-amber-900 dark:text-amber-200">
                                {shown.risks.map((item, idx) => (
                                    <li key={idx}>{item}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <p className="border-t border-slate-100 pt-2 text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
                        Model: {shown.model} · Generated {formatDateTime(shown.createdAt)}
                        {analyzeMutation.data?.cached ? " · Served from cache" : ""}
                    </p>
                </div>
            )}
        </section>
    );
}