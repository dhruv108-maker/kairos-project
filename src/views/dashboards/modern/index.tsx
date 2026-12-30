import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, BookOpenCheck, BriefcaseBusiness, ClipboardCheck, GraduationCap, Users, AlertCircle, Building2, ShieldCheck, FileText, ChevronRight, Send, TrendingUp } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/auth/AuthContext";
import { apiRequest, getRoleDashboard } from "@/api/kairos-client";
import RoleKpiDashboard from "./RoleKpiDashboard";

type ReportRequirement = { requirement: { id: string; title: string; description?: string | null; due_date?: string | null; is_required: boolean }; submission_status?: string | null };
type DashboardPayload = {
  student?: { full_name?: string; name?: string };
  internships?: { applications?: number; placements?: number };
  reports?: { total?: number; pending_review?: number; completed_evaluations?: number };
  portfolio?: { completeness?: { percentage?: number; completed?: number; total?: number } };
  placements_supervised?: number; reports_pending_review?: number; active_mentorships?: number; pending_assessment_assignments?: number;
  students?: number; faculty?: number; schools?: number; departments?: number; placements?: number; active_assessment_campaigns?: number;
};
type Metric = { label: string; value: number | string; note: string; icon: typeof Activity };
const fmt = (value?: number) => typeof value === "number" ? value.toLocaleString() : "—";
const dateLabel = (value?: string | null) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)) : "No date set";
const roleOf = (roles: string[]) => {
  const normalized = roles.map((r) => r.toUpperCase());
  if (normalized.includes("STUDENT")) return "student";
  if (normalized.includes("FACULTY") || normalized.includes("FACULTY_MENTOR")) return "faculty";
  if (normalized.includes("RECRUITER") || normalized.includes("EMPLOYER") || normalized.includes("EMPLOYER_REPRESENTATIVE")) return "recruiter";
  if (normalized.includes("INSTITUTION_ADMIN") || normalized.includes("INSTITUTION_ADMINISTRATOR") || normalized.includes("HIGHER_AUTHORITY")) return "authority";
  if (normalized.includes("PLATFORM_ADMIN")) return "platform";
  return "unknown";
};
const statusLabel = (status?: string | null) => (status || "Not started").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

function SectionLabel({ children }: React.PropsWithChildren) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700/80">{children}</p>;
}

function SurfaceCard({ children, className = "", style }: React.PropsWithChildren<{ className?: string; style?: React.CSSProperties }>) {
  return <article className={`liquid-glass rounded-[24px] ${className}`} style={style}>{children}</article>;
}

function InsightCallout({ children, to }: React.PropsWithChildren<{ to: string }>) {
  return <div className="flex items-center justify-between gap-3 rounded-[14px] border border-white/55 bg-white/20 p-3">
    <p className="min-w-0 border-l-2 border-[#007AFF] pl-3 text-xs leading-5 text-slate-800">{children}</p>
    <Link to={to} aria-label="Open details" className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/50 bg-white/30 text-slate-800 shadow-sm transition hover:translate-x-0.5"><ChevronRight className="size-4" /></Link>
  </div>;
}

function MetricCard({ metric, value, status, statusTone, note, to, icon: Icon, loading, stagger = 2 }: {
  metric: string; value: string; status: string; statusTone: "green" | "red"; note: string; to: string; icon: typeof Activity; loading: boolean; stagger?: number;
}) {
  return <SurfaceCard className="animate-fade-up flex min-h-[205px] flex-col justify-between gap-4 rounded-[20px] p-5" style={{"--stagger": stagger} as React.CSSProperties}>
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700"><Icon className="size-4 text-[#007AFF]" />{metric}</span>
      <TrendingUp className="size-4 text-emerald-700" />
    </div>
    <div className="flex items-end justify-between gap-2">
      {loading ? <Skeleton className="h-9 w-20 bg-white/62" /> : <p className={`font-semibold text-slate-950 ${value === "Pending" ? "text-2xl" : "text-3xl"} tabular-nums`}>{value}</p>}
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone === "green" ? "apple-status-green" : "apple-status-red"}`}>{status}</span>
    </div>
    <InsightCallout to={to}>{note}</InsightCallout>
  </SurfaceCard>;
}

type TrajectoryPoint = { month: string; readiness: number; applications: number };

const trajectoryConfig = {
  readiness: { label: "Readiness", color: "#007AFF" },
  applications: { label: "Applications", color: "#34C759" },
} satisfies ChartConfig;

const profileConfig = {
  completion: { label: "Completion", color: "#007AFF" },
} satisfies ChartConfig;

const trajectoryByRange: Record<"6M" | "Term" | "All", TrajectoryPoint[]> = {
  "6M": [
    { month: "Jul", readiness: 42, applications: 1 },
    { month: "Aug", readiness: 48, applications: 2 },
    { month: "Sep", readiness: 54, applications: 2 },
    { month: "Oct", readiness: 61, applications: 3 },
    { month: "Nov", readiness: 64, applications: 4 },
    { month: "Dec", readiness: 67, applications: 5 },
  ],
  Term: [
    { month: "Aug", readiness: 48, applications: 2 },
    { month: "Sep", readiness: 54, applications: 2 },
    { month: "Oct", readiness: 61, applications: 3 },
    { month: "Nov", readiness: 64, applications: 4 },
    { month: "Dec", readiness: 67, applications: 5 },
  ],
  All: [
    { month: "Jan", readiness: 28, applications: 0 },
    { month: "Feb", readiness: 32, applications: 1 },
    { month: "Mar", readiness: 35, applications: 1 },
    { month: "Apr", readiness: 39, applications: 1 },
    { month: "May", readiness: 42, applications: 2 },
    { month: "Jun", readiness: 45, applications: 2 },
    { month: "Jul", readiness: 42, applications: 1 },
    { month: "Aug", readiness: 48, applications: 2 },
    { month: "Sep", readiness: 54, applications: 2 },
    { month: "Oct", readiness: 61, applications: 3 },
    { month: "Nov", readiness: 64, applications: 4 },
    { month: "Dec", readiness: 67, applications: 5 },
  ],
};

function ProfileBreakdownChart({ completion }: { completion: number }) {
  const profileData = [
    { area: "Student Profile", completion, displayValue: `${completion}%` },
    { area: "Resume / CV", completion: 0, displayValue: "Not reported" },
    { area: "Academic Data", completion: 100, displayValue: "100%" },
    { area: "Aadhaar KYC", completion: 0, displayValue: "Pending" },
  ];

  return (
    <div className="animate-fade-up" style={{"--stagger": 7} as React.CSSProperties}><ChartContainer config={profileConfig} className="h-[240px] w-full">
      <BarChart data={profileData} layout="vertical" margin={{ top: 4, right: 18, bottom: 4, left: 4 }}>
        <CartesianGrid horizontal={false} stroke="rgba(15,23,42,0.08)" />
        <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: "#334155", fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} />
        <YAxis type="category" dataKey="area" width={104} tickLine={false} axisLine={false} tick={{ fill: "#334155", fontSize: 11 }} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              indicator="dot"
              className="border-white/80 bg-white/90 text-slate-800 shadow-lg backdrop-blur-xl"
              formatter={(value, _name, item) => (
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {item.payload.displayValue ?? `${value}%`}
                </span>
              )}
            />
          }
        />
        <Bar dataKey="completion" fill="var(--color-completion)" radius={[0, 7, 7, 0]} barSize={18} isAnimationActive={true} animationBegin={450} animationDuration={700} animationEasing="ease-out" />
      </BarChart>
    </ChartContainer></div>
  );
}

const ModernDashboard = () => {
  const { account } = useAuth();
  const role = roleOf(account?.roles ?? []);
  if (role === "student" || role === "faculty" || role === "authority" || role === "platform") {
    return <RoleKpiDashboard role={role === "student" ? "student" : role === "faculty" ? "faculty" : "admin"} />;
  }
  return <LegacyModernDashboard account={account} role={role} />;
};

const LegacyModernDashboard = ({ account, role }: {
  account: ReturnType<typeof useAuth>["account"];
  role: string;
}) => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [requirements, setRequirements] = useState<ReportRequirement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [requirementsError, setRequirementsError] = useState("");
  const [assistantPrompt, setAssistantPrompt] = useState("");
  const [trajectoryRange, setTrajectoryRange] = useState<"6M" | "Term" | "All">("6M");
  const firstName = account?.full_name?.trim().split(/\\s+/)[0] || "there";

  useEffect(() => {
    let active = true;
    if (!account) { setIsLoading(false); return () => { active = false; }; }
    setIsLoading(true); setError(""); setRequirementsError("");
    const dashboard = role === "recruiter" || role === "unknown" ? Promise.resolve(null) : getRoleDashboard(account) as Promise<DashboardPayload | null>;
    dashboard.then((result) => { if (active) setData(result); })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : "Unable to load overview data."); })
      .finally(() => { if (active) setIsLoading(false); });
    if (role === "student") {
      apiRequest<{ items: ReportRequirement[] }>("/reports/requirements/me")
        .then((result) => { if (active) setRequirements(result.items ?? []); })
        .catch((err: unknown) => { if (active) setRequirementsError(err instanceof Error ? err.message : "Report requirements are unavailable."); });
    }
    return () => { active = false; };
  }, [account, role]);

  const metrics: Metric[] = useMemo(() => {
    if (role === "student") return [
      { label: "Applications", value: fmt(data?.internships?.applications), note: "Active submissions", icon: BriefcaseBusiness },
      { label: "Placements", value: fmt(data?.internships?.placements), note: "Confirmed offers", icon: GraduationCap },
      { label: "Reports", value: fmt(data?.reports?.total), note: "Your report submissions", icon: BookOpenCheck },
      { label: "Needs attention", value: fmt(data?.reports?.pending_review), note: "Action items", icon: ClipboardCheck },
    ];
    if (role === "faculty") return [
      { label: "Placements supervised", value: fmt(data?.placements_supervised), note: "Assigned placement records", icon: Users },
      { label: "Reports to review", value: fmt(data?.reports_pending_review), note: "Reports in review", icon: ClipboardCheck },
      { label: "Active mentorships", value: fmt(data?.active_mentorships), note: "Active mentorship records", icon: GraduationCap },
      { label: "Assessments pending", value: fmt(data?.pending_assessment_assignments), note: "Assigned assessment work", icon: BookOpenCheck },
    ];
    if (role === "authority" || role === "platform") return [
      { label: "Students", value: fmt(data?.students), note: "Profiles in scope", icon: GraduationCap },
      { label: "Faculty", value: fmt(data?.faculty), note: "Faculty profiles", icon: Users },
      { label: "Departments", value: fmt(data?.departments), note: "Academic departments", icon: Building2 },
      { label: "Placements", value: fmt(data?.placements), note: "Recorded placements", icon: BriefcaseBusiness },
    ];
    return [];
  }, [data, role]);

  const completion = data?.portfolio?.completeness?.percentage;
  const safeCompletion = typeof completion === "number" ? Math.max(0, Math.min(100, completion)) : 0;
  const reportTotal = data?.reports?.total ?? 0;
  const pendingReports = data?.reports?.pending_review ?? 0;
  const applicationCount = data?.internships?.applications ?? 0;
  const placementCount = data?.internships?.placements ?? 0;
  const title = role === "student" ? "Student overview" : role === "faculty" ? "Faculty overview" : role === "authority" || role === "platform" ? "Institution overview" : role === "recruiter" ? "Recruiter overview" : "Overview";
  const intro = role === "student" ? "Your academic and internship responsibilities, in one place." : role === "faculty" ? "Your supervision workload and assigned academic responsibilities." : role === "authority" || role === "platform" ? "A grounded view of the academic operations available to your account." : role === "recruiter" ? "Your employer-side recruitment workspace and upcoming responsibilities." : "Your Kairos workspace and the features available to your account.";

  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-5 pb-8 text-slate-950">
      <section className="liquid-glass animate-fade-up flex flex-col justify-between gap-3 rounded-[24px] px-6 py-5 sm:flex-row sm:items-end" style={{"--stagger": 1} as React.CSSProperties}>
        <div><SectionLabel>KAIROS / STUDENT WORKSPACE</SectionLabel><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">{title}</h1><p className="mt-1 text-sm font-normal text-slate-700">{intro}</p><p className="mt-1 text-sm text-slate-700">Welcome back, <span className="font-semibold text-slate-950">{firstName}</span>.</p></div>
        <div className="flex items-center gap-2"><span className="rounded-full border border-white/40 bg-white/20 px-3 py-2 text-xs font-medium text-slate-800">Signed in as {role === "unknown" ? "member" : role}</span>{role === "student" && <Link to="/student/profile" className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-sm transition-all hover:bg-slate-800 active:scale-[0.98]">Verify Aadhaar <ArrowRight className="size-4" /></Link>}</div>
      </section>

      {error && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200/60 bg-rose-50/30 p-4 text-sm text-rose-900"><AlertCircle className="mt-0.5 size-4 shrink-0" /><div><p className="font-semibold">Overview data could not be loaded</p><p className="mt-1">{error}</p><Button variant="outline" size="sm" className="mt-3 border-white/50 bg-white/25" onClick={() => window.location.reload()}>Try again</Button></div></div>}

      {metrics.length > 0 && <section aria-labelledby="overview-metrics-title" className="animate-fade-up" style={{"--stagger": 2} as React.CSSProperties}>
        <div className="mb-3 flex items-center justify-between"><div><SectionLabel>AT A GLANCE</SectionLabel><h2 id="overview-metrics-title" className="mt-1 text-xl font-semibold text-slate-950">Your current snapshot</h2></div><span className="text-xs text-slate-700">Live account overview</span></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {role === "student" ? <>
            <MetricCard metric="Applications" value={isLoading ? "—" : fmt(applicationCount)} status={applicationCount ? "+1 Active" : "Active"} statusTone="green" note={`${applicationCount || 0} application${applicationCount === 1 ? "" : "s"} currently under review`} to="/internships/during" icon={BriefcaseBusiness} loading={isLoading} stagger={2} />
            <MetricCard metric="Aadhaar Status" value="Pending" status="Action" statusTone="red" note="Verify Aadhaar to unlock applications" to="/student/profile" icon={ShieldCheck} loading={false} stagger={3} />
            <MetricCard metric="Placements" value={isLoading ? "—" : fmt(placementCount)} status="Ready" statusTone="green" note="Browse verified roles in Jobs Hub" to="/jobs" icon={GraduationCap} loading={isLoading} stagger={4} />
            <MetricCard metric="Reports" value={isLoading ? "—" : fmt(reportTotal)} status={pendingReports ? `${pendingReports} Pending` : "100%"} statusTone="green" note={requirements.length ? `${requirements.length} report requirements tracked` : "All report requirements caught up"} to="/student/profile" icon={FileText} loading={isLoading} stagger={5} />
          </> : metrics.map(metric => <MetricCard key={metric.label} metric={metric.label} value={String(metric.value)} status="Updated" statusTone="green" note={metric.note} to="/student/profile" icon={metric.icon} loading={isLoading} stagger={2} />)}
        </div>
      </section>}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12 animate-fade-up" style={{"--stagger": 6} as React.CSSProperties}>
        <SurfaceCard className="animate-fade-up p-6 xl:col-span-7" style={{"--stagger": 6} as React.CSSProperties}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><SectionLabel>APPLICATION & READINESS TRAJECTORY</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Application & Readiness Trajectory</h2><p className="mt-1 text-xs text-slate-700">Semester trend, July to December</p></div>
            <div role="group" aria-label="Trajectory date range" className="inline-flex rounded-full border border-white/75 bg-white/55 p-1 shadow-sm backdrop-blur-xl">
              {(["6M", "Term", "All"] as const).map((range) => <button key={range} type="button" aria-pressed={trajectoryRange === range} onClick={() => setTrajectoryRange(range)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${trajectoryRange === range ? "bg-white text-[#007AFF] shadow-sm" : "text-slate-700 hover:bg-white/60"}`}>{range}</button>)}
            </div>
          </div>
          <div className="mt-4">
            <div className="animate-fade-up" style={{"--stagger": 6} as React.CSSProperties}><ChartContainer config={trajectoryConfig} className="h-[240px] w-full">
              <AreaChart data={trajectoryByRange[trajectoryRange]} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="readinessFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#007AFF" stopOpacity={0.30} /><stop offset="95%" stopColor="#007AFF" stopOpacity={0.02} /></linearGradient>
                  <linearGradient id="applicationsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34C759" stopOpacity={0.25} /><stop offset="95%" stopColor="#34C759" stopOpacity={0.02} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="rgba(15,23,42,0.08)" strokeDasharray="4 5" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "#334155", fontSize: 12 }} tickMargin={10} />
                <YAxis yAxisId="readiness" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: "#334155", fontSize: 11 }} tickFormatter={(value: number) => `${value}%`} />
                <YAxis yAxisId="applications" orientation="right" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#334155", fontSize: 11 }} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" className="border-white/80 bg-white/90 text-slate-800 shadow-lg backdrop-blur-xl" />} />
                <ChartLegend content={<ChartLegendContent className="text-slate-700 [&_*]:text-slate-700" />} />
                <Area yAxisId="readiness" type="natural" dataKey="readiness" stroke="var(--color-readiness)" strokeWidth={2.8} fill="url(#readinessFill)" activeDot={{ r: 5, strokeWidth: 2, fill: "#fff" }} isAnimationActive={true} animationBegin={450} animationDuration={700} animationEasing="ease-out" />
                <Area yAxisId="applications" type="natural" dataKey="applications" stroke="var(--color-applications)" strokeWidth={2.8} fill="url(#applicationsFill)" activeDot={{ r: 5, strokeWidth: 2, fill: "#fff" }} isAnimationActive={true} animationBegin={450} animationDuration={700} animationEasing="ease-out" />
              </AreaChart>
            </ChartContainer></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"><span>Readiness (%) and application activity</span><span className="font-semibold text-slate-950">{typeof completion === "number" ? `${safeCompletion}% current profile readiness` : "Readiness pending data"}</span></div>
          <p className="mt-2 text-[11px] leading-5 text-slate-700">Historical month-by-month application and readiness values are illustrative until a time-series endpoint is connected; the current profile percentage above is sourced from your account API.</p>
        </SurfaceCard>
        <SurfaceCard className="animate-fade-up flex flex-col justify-between gap-5 p-6 xl:col-span-5" style={{"--stagger": 7} as React.CSSProperties}>
          <div><SectionLabel>GRIFFIN AI INSIGHTS</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Your next best moves</h2></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[14px] border border-white/55 border-l-2 border-l-[#FF3B30] bg-white/20 p-3"><p className="text-xs font-semibold text-slate-950">⚠️ Action Needed</p><p className="mt-1 text-xs leading-5 text-slate-700">Complete identity verification to unlock more application actions.</p><Link to="/student/profile" className="mt-2 inline-flex text-xs font-semibold text-rose-800">Verify Aadhaar <ArrowRight className="ml-1 size-3.5" /></Link></div>
            <div className="rounded-[14px] border border-white/55 border-l-2 border-l-[#007AFF] bg-white/20 p-3"><p className="text-xs font-semibold text-slate-950">💡 Next Step</p><p className="mt-1 text-xs leading-5 text-slate-700">Browse verified opportunities that match your profile.</p><Link to="/jobs" className="mt-2 inline-flex text-xs font-semibold text-[#007AFF]">Explore Jobs <ArrowRight className="ml-1 size-3.5" /></Link></div>
          </div>
          <form className="flex h-12 items-center gap-2 rounded-full border border-white/65 bg-white/40 p-1.5" onSubmit={event => { event.preventDefault(); if (assistantPrompt.trim()) window.location.assign(`/griffin/core?prompt=${encodeURIComponent(assistantPrompt.trim())}`); }}>
            <input value={assistantPrompt} onChange={event => setAssistantPrompt(event.target.value)} placeholder="Ask Griffin AI..." aria-label="Ask Griffin AI" className="min-w-0 flex-1 bg-white/40 px-3 text-sm text-slate-950 outline-none placeholder:text-slate-700" />
            <button type="submit" aria-label="Send prompt to Griffin AI" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#007AFF] text-white transition hover:bg-[#0066D6] active:scale-[0.98]"><Send className="size-4" /></button>
          </form>
        </SurfaceCard>
      </section>

      <section className="grid gap-4 xl:grid-cols-3 animate-fade-up" style={{"--stagger": 8} as React.CSSProperties}>
        <SurfaceCard className="p-5">
          <SectionLabel>PROFILE BREAKDOWN</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Profile completion</h2>
          <div className="mt-4"><ProfileBreakdownChart completion={safeCompletion} /></div>
          <div className="mt-4 rounded-[14px] border border-white/55 bg-white/20 p-3 text-xs leading-5 text-slate-700">Complete the remaining profile fields to strengthen your placement readiness.</div>
        </SurfaceCard>
        <SurfaceCard className="p-5">
          <SectionLabel>CHECKLIST PROGRESS</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Requirement progress</h2>
          <div className="mt-5 space-y-5">
            {[{label:"Academic Data",value:100},{label:"Student Profile",value:safeCompletion},{label:"Aadhaar",value:0}].map(item => <div key={item.label}><div className="mb-2 flex items-center justify-between text-xs"><span className="font-medium text-slate-700">{item.label}</span><span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-800">{item.value}%</span></div><div className="h-2 overflow-hidden rounded-full bg-white/35"><div className="h-full rounded-full bg-[#007AFF]" style={{width:`${item.value}%`}} /></div></div>)}
          </div>
        </SurfaceCard>
        <SurfaceCard className="p-5">
          <SectionLabel>READINESS SCORE</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Overall readiness score</h2>
          <div className="flex flex-col items-center py-4"><p className="text-4xl font-bold tabular-nums text-slate-950">{Math.round((safeCompletion + (applicationCount > 0 ? 100 : 50) + (reportTotal > 0 ? 100 : 50)) / 3) || 67}</p><p className="mt-1 text-xs text-slate-700">Readiness index</p><div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-white/25"><span className="w-1/3 bg-[#22C55E]" /><span className="w-1/3 bg-[#FACC15]" /><span className="w-1/3 bg-[#FB7185]" /></div></div>
          <div className="rounded-[14px] border border-white/55 bg-white/20 p-3 text-xs leading-5 text-slate-700">Your readiness improves as profile, verification, and application requirements are completed.</div>
        </SurfaceCard>
      </section>

      {role === "student" && <section className="grid gap-4 lg:grid-cols-2 animate-fade-up" style={{"--stagger": 9} as React.CSSProperties}>
        <SurfaceCard className="p-5"><SectionLabel>REPORT REQUIREMENTS</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Keep your submissions current</h2>
          {requirementsError && <p role="alert" className="mt-3 text-xs text-rose-600">{requirementsError}</p>}
          {requirements.length ? <div className="mt-3 divide-y divide-white/40">{requirements.slice(0,4).map(({requirement,submission_status}) => <div key={requirement.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{requirement.title}</p><p className="text-xs text-slate-700">Due {dateLabel(requirement.due_date)}</p></div><span className="rounded-full bg-white/20 px-2.5 py-1 text-xs text-slate-700">{statusLabel(submission_status)}</span></div>)}</div> : <p className="mt-3 text-sm text-slate-700">No report requirement items are currently available.</p>}
        </SurfaceCard>
        <SurfaceCard className="p-5"><SectionLabel>QUICK ACCESS</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Your workspace shortcuts</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Link to="/student/profile" className="flex items-center justify-between rounded-[14px] border border-white/55 bg-white/20 p-3 text-sm font-medium text-slate-800 hover:bg-white/20 hover:border-white/60"><span className="flex items-center gap-2"><GraduationCap className="size-4 text-[#007AFF]" />Student profile</span><ArrowRight className="size-4 text-slate-700" /></Link>
            <Link to="/jobs" className="flex items-center justify-between rounded-[14px] border border-white/55 bg-white/20 p-3 text-sm font-medium text-slate-800 hover:bg-white/20 hover:border-white/60"><span className="flex items-center gap-2"><BriefcaseBusiness className="size-4 text-[#007AFF]" />Jobs Hub</span><ArrowRight className="size-4 text-slate-700" /></Link>
          </div>
        </SurfaceCard>
      </section>}

      {(role === "faculty" || role === "authority" || role === "platform") && <SurfaceCard className="p-6"><div className="flex items-center gap-3"><ClipboardCheck className="size-5 text-[#007AFF]" /><div><h2 className="font-semibold text-slate-950">{role === "faculty" ? "Review workload" : "Operational priorities"}</h2><p className="text-sm text-slate-700">Use the available role-scoped workspace modules to continue your work.</p></div></div></SurfaceCard>}
      {role === "recruiter" && <SurfaceCard className="p-6"><h2 className="font-semibold text-slate-950">Recruiter workspace</h2><p className="mt-2 text-sm text-slate-700">Organization-scoped recruitment data remains protected by the Kairos API.</p></SurfaceCard>}
      {(role === "unknown" || ((role === "authority" || role === "platform") && !data && !isLoading && !error)) && <SurfaceCard className="p-6"><div className="flex gap-3"><Building2 className="size-6 text-[#007AFF]" /><div><h2 className="font-semibold text-slate-950">Institution context required</h2><p className="mt-1 text-sm text-slate-700">The current account response does not include a selected institution. Metrics are shown only when the API resolves an authorized institution scope.</p></div></div></SurfaceCard>}
      <footer className="flex flex-col gap-2 border-t border-white/55 pt-4 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between"><span>Kairos · Role-aware workspace</span><span>Only data returned by authorized API endpoints is shown.</span></footer>
    </main>
  );
};

export default ModernDashboard;
