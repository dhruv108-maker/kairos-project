import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

export type CollectivePerformanceData = {
  collective_kpis: {
    cohort_avg_performance: number;
    avg_skill_score: number;
    avg_profile_score: number;
    avg_internship_score: number;
    avg_experience_score: number;
    total_students_evaluated: number;
  };
  score_distribution_histogram: Array<{ bucket: string; count: number }>;
  collective_weekly_trend: Array<{
    week: string;
    avg_overall: number;
    avg_skill: number;
    avg_profile: number;
    avg_internship: number;
    avg_experience: number;
  }>;
  pillar_scatter_correlation: Array<{
    student_label: string;
    skill_score: number;
    internship_score: number;
    experience_score: number;
    overall_score: number;
  }>;
};

function ChartTooltip({ active, payload, label }: {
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

type Props = {
  data?: CollectivePerformanceData | null;
  title?: string;
  compact?: boolean;
  anonymized?: boolean;
};

export default function CollectivePerformanceSection({
  data,
  title = "Institute-wide student performance",
  compact = false,
  anonymized = false,
}: Props) {
  if (!data) {
    return (
      <section className="liquid-glass-card rounded-2xl p-4 backdrop-blur-[14px] sm:p-5">
        <h2 className="text-base font-semibold text-slate-950">{title}</h2>
        <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white/30 p-6 text-center text-xs text-slate-500">
          Collective performance will appear when the institution has student evidence records.
        </p>
      </section>
    );
  }
  const kpis = data.collective_kpis;
  return (
    <section className="liquid-glass-card min-w-0 rounded-2xl p-4 shadow-[0_12px_36px_rgba(15,23,42,.06)] backdrop-blur-[14px] sm:p-5" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Collective cohort analysis</p>
          <h2 className="mt-1 text-base font-semibold text-slate-950">{title}</h2>
          <p className="mt-1 text-xs text-slate-600">{kpis.total_students_evaluated} students evaluated · {anonymized ? "student names anonymized" : "role-authorized student view"}</p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-right">
          <p className="text-[9px] font-bold uppercase tracking-wider text-blue-800">Cohort average</p>
          <p className="text-2xl font-bold tabular-nums text-blue-950">{kpis.cohort_avg_performance.toFixed(1)}<span className="text-xs">/100</span></p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Skills", kpis.avg_skill_score],
          ["Profile & Academics", kpis.avg_profile_score],
          ["Internship Execution", kpis.avg_internship_score],
          ["Experience & Portfolio", kpis.avg_experience_score],
        ].map(([label, score]) => (
          <div key={String(label)} className="rounded-xl border border-white/55 bg-white/30 p-3">
            <p className="text-[9px] font-bold uppercase leading-4 tracking-wide text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{Number(score).toFixed(1)}</p>
          </div>
        ))}
      </div>
      <div className={"mt-5 grid gap-4 " + (compact ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2")}>
        <div className="min-w-0 rounded-xl border border-white/55 bg-white/20 p-3">
          <h3 className="text-xs font-semibold text-slate-900">Collective cohort performance trend</h3>
          <p className="mt-1 text-[10px] text-slate-500">Weekly averages across all students in the authorized scope.</p>
          <div className="mt-2 h-[260px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.collective_weekly_trend} margin={{ top: 12, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid stroke="rgba(100,116,139,.17)" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 9, fill: "#64748B" }} tickFormatter={value => String(value).slice(5)} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748B" }} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="avg_overall" name="Overall Performance" stroke="#059669" fill="#059669" fillOpacity={0.12} strokeWidth={2.6} connectNulls />
                <Area type="monotone" dataKey="avg_skill" name="Skill Score" stroke="#2563EB" fill="#2563EB" fillOpacity={0.05} connectNulls />
                <Area type="monotone" dataKey="avg_internship" name="Internship Score" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.05} connectNulls />
                <Area type="monotone" dataKey="avg_experience" name="Experience Score" stroke="#D97706" fill="#D97706" fillOpacity={0.05} connectNulls />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        {!compact && (
          <div className="min-w-0 rounded-xl border border-white/55 bg-white/20 p-3">
            <h3 className="text-xs font-semibold text-slate-900">Performance score distribution</h3>
            <p className="mt-1 text-[10px] text-slate-500">Students per tier range in the authorized institution scope.</p>
            <div className="mt-2 h-[260px] min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.score_distribution_histogram} margin={{ top: 10, right: 8, left: -12, bottom: 4 }}>
                  <CartesianGrid stroke="rgba(100,116,139,.17)" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748B" }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Students" fill="#0D9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
      {!compact && (
        <div className="mt-4 min-w-0 rounded-xl border border-white/55 bg-white/20 p-3">
          <h3 className="text-xs font-semibold text-slate-900">Pillar correlation scatter</h3>
          <p className="mt-1 text-[10px] text-slate-500">Skills vs internship execution, sized by overall index. Names follow API role authorization.</p>
          <div className="mt-2 h-[250px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 12, right: 16, left: 0, bottom: 6 }}>
                <CartesianGrid stroke="rgba(100,116,139,.17)" />
                <XAxis type="number" dataKey="skill_score" name="Skill score" domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748B" }} />
                <YAxis type="number" dataKey="internship_score" name="Internship score" domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748B" }} />
                <ZAxis type="number" dataKey="overall_score" range={[55, 250]} name="Overall score" />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0]?.payload as CollectivePerformanceData["pillar_scatter_correlation"][number] | undefined;
                  return point ? <div className="liquid-glass-tooltip rounded-xl p-3 text-xs"><p className="font-semibold">{point.student_label}</p><p>Skills: {point.skill_score.toFixed(1)}</p><p>Internship: {point.internship_score.toFixed(1)}</p><p>Experience: {point.experience_score.toFixed(1)}</p><p>Overall: {point.overall_score.toFixed(1)}</p></div> : null;
                }} />
                <Scatter data={data.pillar_scatter_correlation} fill="#2563EB" fillOpacity={0.75} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}
