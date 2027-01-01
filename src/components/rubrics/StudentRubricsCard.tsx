import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type RubricCriterion = {
  criterion_key: string;
  criterion_name: string;
  weight_pct?: number;
  score?: number;
  max_score?: number;
  normalized_pct?: number | null;
  cohort_avg_pct?: number | null;
  achievement_band?: string;
  evaluator_remark?: string | null;
  source_type?: string;
  status?: string;
};

export type StudentRubricPayload = {
  active_rubric_summary: {
    overall_rubric_score: number | null;
    total_criteria_count: number;
    highest_criterion: string | null;
    lowest_criterion: string | null;
    rubric_version_label: string;
  };
  rubric: { name: string; version_label: string };
  criteria_breakdown: RubricCriterion[];
  evaluation_history: Array<{
    type: string;
    version_label?: string;
    period_label?: string;
    criteria: Array<{criterion_key:string;normalized_pct:number;delta_from_previous_pct?:number|null}>;
  }>;
};

export type FacultyRubricMentee = {
  student_id: number;
  student_name: string;
  student_number: string;
  overall_rubric_score: number | null;
  grade_band: string;
  criteria_scores: RubricCriterion[];
  pending_rubric_reviews_count: number;
};

export type FacultyRubricPayload = {
  rubric: { name: string; version_label: string };
  cohort_criterion_averages: Array<{
    criterion_key: string;
    criterion_name: string;
    average_pct: number | null;
    scored_mentees_count: number;
  }>;
  mentees_rubrics: FacultyRubricMentee[];
};

type Props = {
  mode: "student" | "faculty";
  studentData?: StudentRubricPayload | null;
  facultyData?: FacultyRubricPayload | null;
  loading?: boolean;
  error?: string;
  onGrade?: (studentId: number) => void;
  onStudentSelect?: (studentId: number) => void;
};

function scoreTone(score: number | null | undefined): string {
  if (score == null) return "border-slate-300/50 bg-slate-200/40 text-slate-500";
  if (score >= 80) return "border-emerald-300/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200";
  if (score >= 65) return "border-blue-300/50 bg-blue-500/15 text-blue-700 dark:text-blue-200";
  if (score >= 50) return "border-amber-300/50 bg-amber-500/15 text-amber-700 dark:text-amber-200";
  return "border-rose-300/50 bg-rose-500/15 text-rose-700 dark:text-rose-200";
}

function displayScore(value: number | null | undefined): string {
  return value == null ? "Pending" : value.toFixed(1) + "%";
}

export default function StudentRubricsCard({mode, studentData, facultyData, loading = false, error = "", onGrade, onStudentSelect}: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [version, setVersion] = useState<"latest" | "history">("latest");
  const chartData = useMemo(
    () => mode === "student"
      ? (studentData?.criteria_breakdown ?? []).map(item => ({
          name: item.criterion_name,
          score: item.normalized_pct ?? 0,
          cohort: item.cohort_avg_pct ?? 0,
          pending: item.normalized_pct == null,
        }))
      : (facultyData?.cohort_criterion_averages ?? []).map(item => ({
          name: item.criterion_name,
          score: item.average_pct ?? 0,
          pending: item.average_pct == null,
        })),
    [mode, studentData, facultyData],
  );

  const shell = "relative overflow-hidden rounded-3xl border border-white/45 bg-white/[0.72] p-4 text-slate-900 shadow-[0_16px_45px_rgba(15,23,42,.10)] backdrop-blur-[14px] dark:border-white/15 dark:bg-slate-950/65 dark:text-white sm:p-5";
  const heading = mode === "student" ? "My Evaluation Rubrics & Grading Criteria" : "Mentee Rubrics Overview & Criterion Matrix";

  return (
    <section aria-label={heading} className={shell}>
      <div className="pointer-events-none absolute inset-[5px] rounded-[21px] border border-white/45 dark:border-white/10"/>
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-300">Evaluation standards · weighted rubric</p>
            <h2 className="mt-1 text-base font-semibold">{heading}</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {mode === "student"
                ? studentData?.rubric?.name ?? "Institute-approved standards and pending criteria"
                : facultyData?.rubric?.name ?? "Assigned mentee cohort criteria"}
            </p>
          </div>
          {mode === "student" && (
            <div className="rounded-2xl border border-indigo-300/40 bg-indigo-500/10 px-4 py-2 text-right">
              <p className="text-[9px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-200">Overall rubric score</p>
              <p className="text-2xl font-bold tabular-nums">{studentData?.active_rubric_summary.overall_rubric_score == null ? "Pending" : studentData.active_rubric_summary.overall_rubric_score.toFixed(1) + " / 100"}</p>
              <p className="text-[10px] text-slate-600 dark:text-slate-300">{studentData?.active_rubric_summary.rubric_version_label ?? "Standard rubric"}</p>
            </div>
          )}
          {mode === "faculty" && (
            <span className="rounded-full border border-blue-300/50 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-200">
              {facultyData?.mentees_rubrics.length ?? 0} active mentees
            </span>
          )}
        </div>

        {error && <p role="alert" className="mt-3 rounded-xl border border-rose-300/50 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">{error}</p>}
        {loading && <p className="mt-4 text-xs text-slate-500 dark:text-slate-300">Loading rubric results…</p>}

        <div className="mt-4 h-56 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{top:4,right:18,left:12,bottom:4}}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" opacity={0.12}/>
              <XAxis type="number" domain={[0,100]} tick={{fontSize:10}} unit="%"/>
              <YAxis type="category" dataKey="name" width={145} tick={{fontSize:10}}/>
              <Tooltip formatter={(value) => [Number(value).toFixed(1) + "%", mode === "student" ? "Score" : "Cohort average"]}/>
              <Bar dataKey="score" name={mode === "student" ? "Your score" : "Cohort average"} fill="#4f46e5" radius={[0,7,7,0]} maxBarSize={22}/>
              {mode === "student" && <Bar dataKey="cohort" name="Cohort average" fill="#94a3b8" radius={[0,7,7,0]} maxBarSize={22}/>}
            </BarChart>
          </ResponsiveContainer>
        </div>

        {mode === "student" && (
          <>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 rounded-xl bg-slate-200/55 p-1 dark:bg-white/10">
                <button type="button" onClick={() => setVersion("latest")} aria-pressed={version === "latest"} className={"rounded-lg px-3 py-1.5 text-[11px] font-semibold " + (version === "latest" ? "bg-white shadow-sm dark:bg-slate-800" : "text-slate-500")}>Latest scores</button>
                <button type="button" onClick={() => setVersion("history")} aria-pressed={version === "history"} className={"rounded-lg px-3 py-1.5 text-[11px] font-semibold " + (version === "history" ? "bg-white shadow-sm dark:bg-slate-800" : "text-slate-500")}>Version comparison</button>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-300">{studentData?.active_rubric_summary.total_criteria_count ?? 5} criteria · scored and pending</p>
            </div>
            {version === "history" && <div className="mt-3 space-y-2">
              {(studentData?.evaluation_history ?? []).map((item, index) => (
                <article key={item.type + "-" + index} className="rounded-xl border border-white/40 bg-white/35 p-3 text-xs dark:bg-white/5">
                  <p className="font-semibold">{item.version_label ?? item.period_label ?? "Faculty assessment"}</p>
                  <div className="mt-2 grid gap-1 sm:grid-cols-2">
                    {item.criteria.map(criterion => <p key={criterion.criterion_key} className="flex justify-between gap-2"><span>{criterion.criterion_key.replace(/_/g," ")}</span><span className="font-semibold tabular-nums">{criterion.normalized_pct.toFixed(1)}% {criterion.delta_from_previous_pct == null ? "" : "(" + (criterion.delta_from_previous_pct > 0 ? "+" : "") + criterion.delta_from_previous_pct.toFixed(1) + ")"}</span></p>)}
                  </div>
                </article>
              ))}
              {!(studentData?.evaluation_history.length) && <p className="rounded-xl bg-white/30 p-3 text-xs text-slate-500 dark:bg-white/5">No evaluated report versions yet.</p>}
            </div>}
            {version === "latest" && <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead><tr className="border-b border-slate-300/50 text-[10px] uppercase tracking-wide text-slate-500 dark:border-white/15 dark:text-slate-300"><th className="py-2 pr-3">Criterion</th><th className="px-2 py-2">Weight</th><th className="px-2 py-2">Your score</th><th className="px-2 py-2">Cohort avg</th><th className="px-2 py-2">Band</th><th className="py-2">Feedback & improve</th></tr></thead>
                <tbody>
                  {(studentData?.criteria_breakdown ?? []).map(item => (
                    <tr key={item.criterion_key} className="border-b border-slate-200/60 align-top dark:border-white/10">
                      <td className="py-3 pr-3 font-semibold">{item.criterion_name}</td>
                      <td className="px-2 py-3 tabular-nums">{(item.weight_pct ?? 0).toFixed(1)}%</td>
                      <td className="px-2 py-3"><span className={"rounded-full border px-2 py-1 font-semibold tabular-nums " + scoreTone(item.normalized_pct)}>{item.score == null || item.status === "pending_evaluation" ? "Pending" : item.score.toFixed(1) + " / " + item.max_score}</span></td>
                      <td className="px-2 py-3 tabular-nums">{displayScore(item.cohort_avg_pct)}</td>
                      <td className="px-2 py-3"><span className={"rounded-full border px-2 py-1 text-[10px] font-semibold " + scoreTone(item.normalized_pct)}>{item.achievement_band ?? "Pending"}</span></td>
                      <td className="py-3"><button type="button" onClick={() => setExpanded(current => current === item.criterion_key ? null : item.criterion_key)} className="text-left font-medium text-indigo-700 underline-offset-2 hover:underline dark:text-indigo-200">{expanded === item.criterion_key ? "Hide detail" : "View feedback"}</button>{expanded === item.criterion_key && <p className="mt-2 max-w-sm whitespace-normal text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{item.evaluator_remark || "No evaluator feedback has been recorded yet. Use the criterion description as the standard for your next submission."}</p>}</td>
                    </tr>
                  ))}
                  {!studentData?.criteria_breakdown.length && <tr><td colSpan={6} className="py-4 text-center text-slate-500">Institute rubric criteria are loading.</td></tr>}
                </tbody>
              </table>
            </div>}
          </>
        )}

        {mode === "faculty" && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead><tr className="border-b border-slate-300/50 text-[10px] uppercase tracking-wide text-slate-500 dark:border-white/15 dark:text-slate-300"><th className="py-2 pr-3">Assigned mentee</th><th className="px-2 py-2">Overall</th>{(facultyData?.cohort_criterion_averages ?? []).map(item => <th key={item.criterion_key} className="px-2 py-2"><span className="block">{item.criterion_name}</span><span className="mt-1 block text-[9px] normal-case tracking-normal">Avg {displayScore(item.average_pct)}</span></th>)}<th className="px-2 py-2">Pending</th><th className="py-2">Action</th></tr></thead>
              <tbody>
                {(facultyData?.mentees_rubrics ?? []).map(mentee => (
                  <tr key={mentee.student_id} className="border-b border-slate-200/60 dark:border-white/10">
                    <td className="py-3 pr-3"><button type="button" onClick={() => onStudentSelect?.(mentee.student_id)} className="text-left font-semibold hover:underline">{mentee.student_name}<span className="block text-[10px] font-normal text-slate-500">{mentee.student_number}</span></button></td>
                    <td className="px-2 py-3"><span className={"rounded-full border px-2 py-1 font-semibold tabular-nums " + scoreTone(mentee.overall_rubric_score)}>{displayScore(mentee.overall_rubric_score)}</span></td>
                    {mentee.criteria_scores.map(item => <td key={item.criterion_key} className="px-2 py-3"><span className={"rounded-full border px-2 py-1 font-semibold tabular-nums " + scoreTone(item.normalized_pct)}>{displayScore(item.normalized_pct)}</span></td>)}
                    <td className="px-2 py-3 tabular-nums">{mentee.pending_rubric_reviews_count}</td>
                    <td className="py-3"><button type="button" onClick={() => onGrade?.(mentee.student_id)} className="whitespace-nowrap font-semibold text-indigo-700 hover:underline dark:text-indigo-200">Grade / Update Rubric ↗</button></td>
                  </tr>
                ))}
                {!facultyData?.mentees_rubrics.length && <tr><td colSpan={6} className="py-4 text-center text-slate-500">No active assigned mentees have rubric data.</td></tr>}
              </tbody>
            </table>
            <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-300">Cohort averages are calculated only from the active assigned mentees shown above. Unscored criteria remain pending.</p>
          </div>
        )}
      </div>
    </section>
  );
}
