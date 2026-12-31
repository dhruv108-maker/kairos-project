import { useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type PerformancePillars = {
  skill_score: number;
  profile_score: number;
  internship_score: number;
  experience_score: number;
};

export type IndividualPerformanceData = {
  student_id: number;
  student_name: string;
  overall_performance_score: number;
  tier: string;
  pillars: PerformancePillars;
  cohort_avg_pillars: PerformancePillars;
  percentile_rank: number;
  weekly_performance_timeline: Array<{
    week: string;
    overall_index: number;
    skill_idx: number;
    internship_idx: number;
    experience_idx: number;
    cohort_avg_index: number;
  }>;
  weakest_pillar: string;
  actionable_boost_tip: string;
  metrics: {
    verified_skill_count: number;
    applied_skill_count: number;
    declared_skill_count: number;
    profile_completeness_pct: number;
    cgpa: number | null;
    logged_hours: number;
    target_hours: number;
    griffin_quality_score: number;
    verified_portfolio_items: number;
    verified_naac_records: number;
    progressed_applications: number;
    top_job_match_average: number;
  };
  data_coverage: Record<string, unknown>;
};

const PILLARS = [
  { key: "skill_score", label: "Skills", weight: "25%", color: "#2563EB" },
  { key: "profile_score", label: "Profile & Academics", weight: "20%", color: "#0D9488" },
  { key: "internship_score", label: "Internship Execution", weight: "35%", color: "#7C3AED" },
  { key: "experience_score", label: "Experience & Portfolio", weight: "20%", color: "#D97706" },
] as const;

type Props = {
  data?: IndividualPerformanceData | null;
  title?: string;
  compact?: boolean;
};

function GlassTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="liquid-glass-tooltip rounded-xl px-3 py-2 text-xs">
      <p className="mb-1 font-semibold text-slate-700">{label}</p>
      {payload.map((item, index) => (
        <p key={item.name ?? index} className="tabular-nums text-slate-800">
          <span className="mr-2 inline-block size-2 rounded-full" style={{ background: item.color ?? "#64748B" }} />
          {item.name}: <strong>{item.value?.toFixed(1) ?? "—"}</strong>
        </p>
      ))}
    </div>
  );
}

export default function IndividualPerformanceChart({
  data,
  title = "Individual performance trajectory",
  compact = false,
}: Props) {
  const [visible, setVisible] = useState({
    skill: true,
    internship: true,
    experience: true,
  });
  const points = useMemo(() => data?.weekly_performance_timeline ?? [], [data]);
  const rows = [
    ["Skills", data?.pillars.skill_score ?? 0, data?.cohort_avg_pillars.skill_score ?? 0],
    ["Profile & Academics", data?.pillars.profile_score ?? 0, data?.cohort_avg_pillars.profile_score ?? 0],
    ["Internship Execution", data?.pillars.internship_score ?? 0, data?.cohort_avg_pillars.internship_score ?? 0],
    ["Experience & Portfolio", data?.pillars.experience_score ?? 0, data?.cohort_avg_pillars.experience_score ?? 0],
  ] as const;

  return (
    <section className="liquid-glass-card min-w-0 rounded-2xl p-4 shadow-[0_12px_36px_rgba(15,23,42,.06)] backdrop-blur-[14px] sm:p-5" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Four-pillar performance model</p>
          <h2 className="mt-1 text-base font-semibold text-slate-950">{title}</h2>
          <p className="mt-1 text-xs text-slate-600">Personal trajectory compared with the collective institute benchmark.</p>
        </div>
        {data && (
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-right">
            <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-800">Performance Index</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-950">{data.overall_performance_score.toFixed(1)}<span className="text-xs font-semibold">/100</span></p>
            <p className="text-[10px] font-semibold text-emerald-800">{data.tier} · {data.percentile_rank.toFixed(0)}th percentile</p>
          </div>
        )}
      </div>
      {!data ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white/30 p-6 text-center text-xs text-slate-500">
          Performance data will appear as verified student records become available.
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" aria-pressed={visible.skill} onClick={() => setVisible(current => ({ ...current, skill: !current.skill }))} className={"rounded-full border px-3 py-1.5 text-[10px] font-semibold " + (visible.skill ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 bg-white/30 text-slate-500")}>Skills</button>
            <button type="button" aria-pressed={visible.internship} onClick={() => setVisible(current => ({ ...current, internship: !current.internship }))} className={"rounded-full border px-3 py-1.5 text-[10px] font-semibold " + (visible.internship ? "border-violet-200 bg-violet-50 text-violet-800" : "border-slate-200 bg-white/30 text-slate-500")}>Internship</button>
            <button type="button" aria-pressed={visible.experience} onClick={() => setVisible(current => ({ ...current, experience: !current.experience }))} className={"rounded-full border px-3 py-1.5 text-[10px] font-semibold " + (visible.experience ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-white/30 text-slate-500")}>Experience</button>
          </div>
          <div className={"mt-3 min-w-0 " + (compact ? "h-[220px]" : "h-[290px]")}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={points} margin={{ top: 12, right: 14, left: -12, bottom: 4 }}>
                <CartesianGrid stroke="rgba(100,116,139,.17)" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 9, fill: "#64748B" }} tickFormatter={value => String(value).slice(5)} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748B" }} />
                <Tooltip content={<GlassTooltip />} />
                <ReferenceLine y={data.overall_performance_score} stroke="#059669" strokeDasharray="3 5" />
                <Line type="monotone" dataKey="overall_index" name="Overall index" stroke="#059669" strokeWidth={3} dot={false} connectNulls />
                <Line type="monotone" dataKey="cohort_avg_index" name="Institute average" stroke="#64748B" strokeWidth={2} strokeDasharray="6 5" dot={false} connectNulls />
                {visible.skill && <Line type="monotone" dataKey="skill_idx" name="Skills" stroke="#2563EB" strokeWidth={1.8} dot={false} connectNulls />}
                {visible.internship && <Line type="monotone" dataKey="internship_idx" name="Internship" stroke="#7C3AED" strokeWidth={1.8} dot={false} connectNulls />}
                {visible.experience && <Line type="monotone" dataKey="experience_idx" name="Experience" stroke="#D97706" strokeWidth={1.8} dot={false} connectNulls />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-white/55 bg-white/25 p-3 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">Four-pillar benchmark comparison</h3>
                <span className="text-[10px] tabular-nums text-slate-500">Student score vs institution average</span>
              </div>
              {rows.map(([label, score, average]) => (
                <div key={label}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-medium text-slate-700">{label}</span>
                    <span className="tabular-nums text-slate-600">{score.toFixed(1)} / {average.toFixed(1)}</span>
                  </div>
                  <div className="relative h-2 overflow-visible rounded-full bg-slate-200/80">
                    <div className="h-full rounded-full bg-slate-800/80" style={{ width: score + "%" }} />
                    <span className="absolute -top-1 h-4 border-l-2 border-dashed border-amber-600" style={{ left: average + "%" }} />
                  </div>
                </div>
              ))}
            </div>
            {!compact && (
              <div className="rounded-xl border border-amber-200/70 bg-amber-50/65 p-3 sm:col-span-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-900">Fastest way to raise your score</p>
                <p className="mt-1 text-sm font-semibold text-amber-950">{data.weakest_pillar}</p>
                <p className="mt-1 text-xs leading-5 text-amber-900">{data.actionable_boost_tip}</p>
              </div>
            )}
          </div>
          <p className="mt-3 text-[10px] leading-4 text-slate-500">Score quality depends on the verified evidence available. Missing evidence is shown separately and should not be interpreted as confirmed poor performance.</p>
        </>
      )}
    </section>
  );
}
