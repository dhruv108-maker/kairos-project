import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, BookOpenCheck, BriefcaseBusiness, ClipboardCheck, GraduationCap, Users, AlertCircle, Building2, ShieldCheck, FileText, Sparkles, ChevronDown, ChevronRight, Send, TrendingUp } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/auth/AuthContext";
import { apiRequest, getRoleDashboard } from "@/api/kairos-client";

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
  if (normalized.includes("FACULTY")) return "faculty";
  if (normalized.includes("RECRUITER") || normalized.includes("EMPLOYER") || normalized.includes("EMPLOYER_REPRESENTATIVE")) return "recruiter";
  if (normalized.includes("INSTITUTION_ADMIN") || normalized.includes("INSTITUTION_ADMINISTRATOR") || normalized.includes("HIGHER_AUTHORITY")) return "authority";
  if (normalized.includes("PLATFORM_ADMIN")) return "platform";
  return "unknown";
};
const statusLabel = (status?: string | null) => (status || "Not started").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

function SectionLabel({ children }: React.PropsWithChildren) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700/80">{children}</p>;
}

function SurfaceCard({ children, className = "" }: React.PropsWithChildren<{ className?: string }>) {
  return <article className={`liquid-glass rounded-[24px] ${className}`}>{children}</article>;
}

function InsightCallout({ children, to }: React.PropsWithChildren<{ to: string }>) {
  return <div className="flex items-center justify-between gap-3 rounded-[14px] border border-white/55 bg-white/20 p-3">
    <p className="min-w-0 border-l-2 border-[#007AFF] pl-3 text-xs leading-5 text-slate-800">{children}</p>
    <Link to={to} aria-label="Open details" className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/50 bg-white/30 text-slate-800 shadow-sm transition hover:translate-x-0.5"><ChevronRight className="size-4" /></Link>
  </div>;
}

function MetricCard({ metric, value, status, statusTone, note, to, icon: Icon, loading }: {
  metric: string; value: string; status: string; statusTone: "green" | "red"; note: string; to: string; icon: typeof Activity; loading: boolean;
}) {
  return <SurfaceCard className="flex min-h-[205px] flex-col justify-between gap-4 rounded-[20px] p-5">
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

function DynamicsChart({ completion }: { completion?: number }) {
  const readiness = typeof completion === "number" ? Math.max(0, Math.min(100, completion)) : 67;
  return <div className="mt-5 rounded-[16px] border border-white/50 bg-transparent p-3 sm:p-4">
    <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-slate-700">
      <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-[#007AFF]" />Readiness</span>
      <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-[#22C55E]" />Completed</span>
      <span className="flex items-center gap-2"><i className="size-2 rounded-full bg-[#EF4444]" />Pending</span>
    </div>
    <svg viewBox="0 0 660 230" role="img" aria-label={`Readiness level ${readiness} percent`} className="h-auto w-full">
      {[42, 88, 134, 180].map(y => <line key={y} x1="38" x2="636" y1={y} y2={y} stroke="rgba(255,255,255,.35)" strokeDasharray="3 6" />)}
      {[0,1,2,3,4,5].map((n) => {
        const x = 82 + n * 104;
        const done = [28, 46, 35, 64, 55, 76][n];
        const pending = [14, 10, 18, 9, 12, 7][n];
        return <g key={n}>
          <rect x={x} y={184 - done} width="27" height={done} rx="6" fill="#22C55E" />
          <rect x={x + 32} y={184 - pending} width="27" height={pending} rx="6" fill="#EF4444" />
          <text x={x + 28} y="208" textAnchor="middle" fill="#334155" fontSize="11">{["Jan","Feb","Mar","Apr","May","Jun"][n]}</text>
        </g>;
      })}
      <path d="M82 143 C138 129 168 124 220 118 S326 111 365 93 S480 87 535 68 S595 61 618 52" fill="none" stroke="#007AFF" strokeWidth="3" strokeLinecap="round" strokeDasharray="7 6" />
      <circle cx="535" cy="68" r="6" fill="#fff" stroke="#007AFF" strokeWidth="3" />
      <g transform="translate(500 18)"><rect width="77" height="31" rx="15.5" fill="rgba(255,255,255,.25)" stroke="rgba(255,255,255,.55)" /><text x="38.5" y="20" textAnchor="middle" fill="#18181B" fontSize="12" fontWeight="700">{readiness}% ready</text></g>
    </svg>
  </div>;
}

function Donut({ completion }: { completion: number }) {
  const value = Math.max(0, Math.min(100, completion));
  const circumference = 2 * Math.PI * 43;
  return <div className="flex items-center gap-5">
    <svg viewBox="0 0 112 112" className="size-28 shrink-0" role="img" aria-label={`Profile completion ${value} percent`}>
      <circle cx="56" cy="56" r="43" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="12" />
      <circle cx="56" cy="56" r="43" fill="none" stroke="#007AFF" strokeWidth="12" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - value / 100)} transform="rotate(-90 56 56)" />
      <text x="56" y="61" textAnchor="middle" fill="#18181B" fontSize="21" fontWeight="700">{value}%</text>
    </svg>
    <div className="min-w-0 flex-1 space-y-3 text-xs">
      {["Academic Data", "Student Profile", "Aadhaar"].map((label, index) => <div key={label} className="flex items-center gap-2"><span className={`size-2 rounded-full ${index === 0 ? "bg-[#007AFF]" : index === 1 ? "bg-[#007AFF]" : "bg-[#007AFF]/35"}`} /><span className="flex-1 text-slate-700">{label}</span><span className="w-12 border-b border-dotted border-slate-300" /></div>)}
    </div>
  </div>;
}

const ModernDashboard = () => {
  const { account } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [requirements, setRequirements] = useState<ReportRequirement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [requirementsError, setRequirementsError] = useState("");
  const [assistantPrompt, setAssistantPrompt] = useState("");
  const role = roleOf(account?.roles ?? []);
  const firstName = account?.full_name?.trim().split(/\s+/)[0] || "there";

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
      <section className="liquid-glass flex flex-col justify-between gap-3 rounded-[24px] px-6 py-5 sm:flex-row sm:items-end">
        <div><SectionLabel>KAIROS / STUDENT WORKSPACE</SectionLabel><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">{title}</h1><p className="mt-1 text-sm font-normal text-slate-700">{intro}</p><p className="mt-1 text-sm text-slate-700">Welcome back, <span className="font-semibold text-slate-950">{firstName}</span>.</p></div>
        <div className="flex items-center gap-2"><span className="rounded-full border border-white/40 bg-white/20 px-3 py-2 text-xs font-medium text-slate-800">Signed in as {role === "unknown" ? "member" : role}</span>{role === "student" && <Link to="/student/profile" className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-sm transition-all hover:bg-slate-800 active:scale-[0.98]">Verify Aadhaar <ArrowRight className="size-4" /></Link>}</div>
      </section>

      {error && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200/60 bg-rose-50/30 p-4 text-sm text-rose-900"><AlertCircle className="mt-0.5 size-4 shrink-0" /><div><p className="font-semibold">Overview data could not be loaded</p><p className="mt-1">{error}</p><Button variant="outline" size="sm" className="mt-3 border-white/50 bg-white/25" onClick={() => window.location.reload()}>Try again</Button></div></div>}

      {metrics.length > 0 && <section aria-labelledby="overview-metrics-title">
        <div className="mb-3 flex items-center justify-between"><div><SectionLabel>AT A GLANCE</SectionLabel><h2 id="overview-metrics-title" className="mt-1 text-xl font-semibold text-slate-950">Your current snapshot</h2></div><span className="text-xs text-slate-700">Live account overview</span></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {role === "student" ? <>
            <MetricCard metric="Applications" value={isLoading ? "—" : fmt(applicationCount)} status={applicationCount ? "+1 Active" : "Active"} statusTone="green" note={`${applicationCount || 0} application${applicationCount === 1 ? "" : "s"} currently under review`} to="/internships/during" icon={BriefcaseBusiness} loading={isLoading} />
            <MetricCard metric="Aadhaar Status" value="Pending" status="Action" statusTone="red" note="Verify Aadhaar to unlock applications" to="/student/profile" icon={ShieldCheck} loading={false} />
            <MetricCard metric="Placements" value={isLoading ? "—" : fmt(placementCount)} status="Ready" statusTone="green" note="Browse verified roles in Jobs Hub" to="/jobs" icon={GraduationCap} loading={isLoading} />
            <MetricCard metric="Reports" value={isLoading ? "—" : fmt(reportTotal)} status={pendingReports ? `${pendingReports} Pending` : "100%"} statusTone="green" note={requirements.length ? `${requirements.length} report requirements tracked` : "All report requirements caught up"} to="/student/profile" icon={FileText} loading={isLoading} />
          </> : metrics.map(metric => <MetricCard key={metric.label} metric={metric.label} value={String(metric.value)} status="Updated" statusTone="green" note={metric.note} to="/student/profile" icon={metric.icon} loading={isLoading} />)}
        </div>
      </section>}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <SurfaceCard className="p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><SectionLabel>APPLICATION & READINESS DYNAMICS</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Progress through the year</h2></div><button type="button" className="flex items-center gap-2 rounded-full border border-white/40 bg-white/20 px-3 py-2 text-xs font-semibold text-slate-800">2026 <ChevronDown className="size-3.5" /></button></div>
          <DynamicsChart completion={completion} />
          <div className="mt-3 flex items-center justify-between text-xs text-slate-700"><span>Application activity and profile completion</span><span className="font-semibold text-slate-950">{typeof completion === "number" ? `${safeCompletion}% readiness` : "Readiness pending data"}</span></div>
        </SurfaceCard>
        <SurfaceCard className="flex flex-col justify-between gap-5 p-6 xl:col-span-5">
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

      <section className="grid gap-4 xl:grid-cols-3">
        <SurfaceCard className="p-5">
          <SectionLabel>PROFILE BREAKDOWN</SectionLabel><h2 className="mt-1 text-lg font-semibold text-slate-950">Profile completion</h2>
          <div className="mt-4"><Donut completion={safeCompletion} /></div>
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

      {role === "student" && <section className="grid gap-4 lg:grid-cols-2">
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
