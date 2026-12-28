import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, BookOpenCheck, BriefcaseBusiness, CheckCircle2, ClipboardCheck, GraduationCap, Users, AlertCircle, Building2, ShieldCheck, FileText, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

const pastelCards = [
  "bg-gradient-to-br from-rose-200/85 via-rose-100/65 to-white/90",
  "bg-gradient-to-br from-teal-200/80 via-cyan-100/60 to-white/90",
  "bg-gradient-to-br from-lime-200/85 via-emerald-100/65 to-white/90",
  "bg-gradient-to-br from-zinc-200/75 via-zinc-100/60 to-white/95",
];

function MetricCard({ metric, index, loading }: { metric: Metric; index: number; loading: boolean }) {
  const Icon = metric.icon;
  return (
    <article className={`kairos-fade-in-up group relative isolate min-h-[190px] overflow-hidden rounded-[1.5rem] border border-white/90 p-6 shadow-[0_16px_36px_-10px_rgba(24,24,27,0.07)] backdrop-blur-[16px] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-12px_rgba(24,24,27,0.12)] ${pastelCards[index % pastelCards.length]}`} style={{ animationDelay: `${index * 90}ms` }}>
      <span aria-hidden="true" className="pointer-events-none absolute right-5 top-3 text-2xl font-bold tracking-tight text-zinc-900/15">{String(index + 1).padStart(2, "0")}</span>
      <div className="relative flex h-full flex-col">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-zinc-900">{metric.label}</p>
          <span className="rounded-xl border border-white/80 bg-white/55 p-2.5 text-emerald-700"><Icon className="size-4" aria-hidden="true" /></span>
        </div>
        {loading ? <Skeleton className="mt-5 h-10 w-20 bg-white/70" /> : <p className="mt-4 text-4xl font-bold tracking-[-0.05em] text-zinc-900 tabular-nums">{metric.value}</p>}
        <p className="mt-auto pt-3 text-xs text-zinc-600">{metric.note}</p>
      </div>
    </article>
  );
}

function PulseChart({ completion }: { completion?: number }) {
  const safe = typeof completion === "number" ? Math.max(0, Math.min(100, completion)) : 0;
  const completionLabel = typeof completion === "number" ? `${safe}%` : "N/A";
  return (
    <div className="relative mt-5 overflow-hidden rounded-2xl border border-white/80 bg-gradient-to-br from-emerald-50/90 via-white/80 to-sky-50/80 p-3">
      <svg viewBox="0 0 560 230" role="img" aria-label={typeof completion === "number" ? `Student profile completion is ${safe} percent` : "Student profile completion data is unavailable"} className="h-auto w-full overflow-visible">
        <defs>
          <linearGradient id="kairos-pulse-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34D399" stopOpacity=".34"/><stop offset="100%" stopColor="#34D399" stopOpacity=".025"/></linearGradient>
          <linearGradient id="kairos-pulse-line" x1="0" y1="0" x2="1" y2="0"><stop stopColor="#10B981"/><stop offset="100%" stopColor="#0D9488"/></linearGradient>
        </defs>
        {[45, 90, 135, 180].map((y) => <line key={y} x1="38" x2="540" y1={y} y2={y} stroke="#A1A1AA" strokeOpacity=".22" strokeDasharray="3 6"/>)}
        <path d="M38 178 C92 166 102 100 158 116 S228 160 275 112 S350 82 385 120 S452 145 540 72 L540 190 L38 190 Z" fill="url(#kairos-pulse-fill)"/>
        <path d="M38 178 C92 166 102 100 158 116 S228 160 275 112 S350 82 385 120 S452 145 540 72" fill="none" stroke="url(#kairos-pulse-line)" strokeWidth="3.5" strokeLinecap="round"/>
        <line x1="385" x2="385" y1="36" y2="190" stroke="#10B981" strokeOpacity=".28" strokeDasharray="4 5"/>
        <circle cx="385" cy="120" r="6" fill="#fff" stroke="#10B981" strokeWidth="3"/>
        <rect x="350" y="22" width="70" height="30" rx="15" fill="#10B981"/>
        <text x="385" y="42" fill="#fff" fontSize="12" fontWeight="700" textAnchor="middle">{completionLabel}</text>
        <text x="38" y="215" fill="#71717A" fontSize="10">Profile</text><text x="540" y="215" fill="#71717A" fontSize="10" textAnchor="end">Readiness</text>
        <text x="8" y="48" fill="#A1A1AA" fontSize="10">100</text><text x="15" y="94" fill="#A1A1AA" fontSize="10">75</text><text x="15" y="139" fill="#A1A1AA" fontSize="10">50</text><text x="15" y="184" fill="#A1A1AA" fontSize="10">0</text>
      </svg>
    </div>
  );
}

const ModernDashboard = () => {
  const { account } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [requirements, setRequirements] = useState<ReportRequirement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [requirementsError, setRequirementsError] = useState("");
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
  const title = role === "student" ? "Student overview" : role === "faculty" ? "Faculty overview" : role === "authority" || role === "platform" ? "Institution overview" : role === "recruiter" ? "Recruiter overview" : "Overview";
  const intro = role === "student" ? "Your academic and internship responsibilities, in one place." : role === "faculty" ? "Your supervision workload and assigned academic responsibilities." : role === "authority" || role === "platform" ? "A grounded view of the academic operations available to your account." : role === "recruiter" ? "Your employer-side recruitment workspace and upcoming responsibilities." : "Your Kairos workspace and the features available to your account.";

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 pb-8 text-zinc-900">
      <section className="kairos-glass relative isolate overflow-hidden rounded-[2rem] p-6 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-5 -top-12 select-none text-[19vw] font-black leading-none tracking-[-.09em] text-zinc-900/[.025]">KAIROS</div>
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">KAIROS / WORKSPACE</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.05em] text-zinc-900 sm:text-4xl">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-zinc-500">{intro}</p>
            <p className="mt-2 text-sm text-zinc-600">Good to see you, <span className="font-semibold text-zinc-900">{firstName}</span>.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-white/65 px-4 py-2 text-xs font-medium text-zinc-600 shadow-sm backdrop-blur-xl">
              <span className="size-2 animate-pulse rounded-full bg-[#34D399] shadow-[0_0_10px_rgba(52,211,153,.7)]"/>
              Signed in as {role === "unknown" ? "member" : role}
            </span>
            {role === "student" && <Link to="/student/profile" className="group inline-flex items-center gap-3 rounded-full bg-zinc-900 py-1.5 pl-5 pr-1.5 text-sm font-medium text-white shadow-lg transition-all duration-300 hover:scale-105">
              Verify Aadhaar <span className="flex size-9 items-center justify-center rounded-full bg-white text-zinc-900"><ArrowRight className="size-4"/></span>
            </Link>}
          </div>
        </div>
        {error && <div role="alert" className="relative mt-5 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 size-4 shrink-0"/><div><p className="font-semibold">Overview data could not be loaded</p><p className="mt-1">{error}</p><Button variant="outline" size="sm" className="mt-3 border-rose-200 bg-white" onClick={() => window.location.reload()}>Try again</Button></div></div>}
      </section>

      {metrics.length > 0 && <section aria-labelledby="overview-metrics-title">
        <div className="mb-4 flex items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">AT A GLANCE</p><h2 id="overview-metrics-title" className="mt-1 text-xl font-semibold tracking-[-0.04em] text-zinc-900">Your current snapshot</h2></div><p className="hidden text-xs text-zinc-400 sm:block">Live account overview</p></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.slice(0, 4).map((metric, index) => <MetricCard key={metric.label} metric={metric} index={index} loading={isLoading}/>)}</div>
      </section>}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <article className="kairos-glass rounded-[2rem] p-6">
          <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">MY WORK</p><h2 className="mt-1 text-xl font-semibold tracking-[-0.04em] text-zinc-900">Activity & quick links</h2></div><span className="rounded-xl border border-white/90 bg-white/70 p-2 text-emerald-700"><Activity className="size-5"/></span></div>
          <div className="mt-5 space-y-3">
            {role === "student" && <Link to="/student/profile" className="group flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/60 bg-white/85 p-3.5 transition-transform hover:scale-[1.01]"><span className="flex min-w-0 items-center gap-3"><span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><FileText className="size-4"/></span><span className="min-w-0"><span className="block text-sm font-semibold text-zinc-800">Report requirements</span><span className="block text-xs text-zinc-600">Review your submissions and due dates</span></span></span><Badge className="shrink-0 border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50">{requirements.length ? `${requirements.length} items` : "All caught up"}</Badge></Link>}
            {role === "student" && <Link to="/student/profile" className="group flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/60 bg-white/85 p-3.5 transition-transform hover:scale-[1.01]"><span className="flex min-w-0 items-center gap-3"><span className="rounded-xl bg-rose-50 p-2 text-rose-600"><ShieldCheck className="size-4"/></span><span><span className="block text-sm font-semibold text-zinc-900">Aadhaar Verification</span><span className="block text-xs text-zinc-600">Identity verification and status</span></span></span><Badge className="shrink-0 border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-50">Review status</Badge></Link>}
            <Link to="/jobs" className="group flex items-center justify-between rounded-2xl border border-zinc-200/60 bg-white/85 p-3.5 transition-transform hover:scale-[1.01]"><span className="flex items-center gap-3"><span className="rounded-xl bg-sky-50 p-2 text-sky-700"><BriefcaseBusiness className="size-4"/></span><span><span className="block text-sm font-semibold text-zinc-900">Jobs Hub</span><span className="block text-xs text-zinc-600">Browse open internship roles</span></span></span><ArrowRight className="size-4 text-zinc-400 transition group-hover:translate-x-1"/></Link>
            <Link to="/griffin/core" className="group flex items-center justify-between rounded-2xl border border-zinc-200/60 bg-white/85 p-3.5 transition-transform hover:scale-[1.01]"><span className="flex items-center gap-3"><span className="rounded-xl bg-violet-50 p-2 text-violet-700"><Sparkles className="size-4"/></span><span><span className="block text-sm font-semibold text-zinc-900">Griffin AI</span><span className="block text-xs text-zinc-600">Ask your academic assistant</span></span></span><ArrowRight className="size-4 text-zinc-400 transition group-hover:translate-x-1"/></Link>
            {requirementsError && <p role="alert" className="text-xs text-rose-600">{requirementsError}</p>}
            {requirements.length > 0 && <div className="mt-2 border-t border-zinc-200/60 pt-3">{requirements.slice(0, 3).map(({ requirement, submission_status }) => <div key={requirement.id} className="flex items-center justify-between gap-3 py-2 text-xs"><span className="truncate font-medium text-zinc-700">{requirement.title}<span className="ml-2 font-normal text-zinc-400">Due {dateLabel(requirement.due_date)}</span></span><span className="shrink-0 text-zinc-500">{statusLabel(submission_status)}</span></div>)}</div>}
          </div>
        </article>

        <article className="kairos-glass rounded-[2rem] p-6">
          <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">READINESS</p><h2 className="mt-1 text-xl font-semibold tracking-[-0.04em] text-zinc-900">Application & readiness pulse</h2><p className="mt-1 text-sm text-zinc-500">Student profile completion</p></div><span className="rounded-xl border border-white/90 bg-white/70 p-2 text-emerald-700"><Activity className="size-5"/></span></div>
          <PulseChart completion={completion}/>
          <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/90 bg-white/65 px-4 py-3"><span className="text-xs text-zinc-500">Profile completeness</span><span className="font-semibold tabular-nums text-emerald-700">{typeof completion === "number" ? `${completion}%` : "Not available"}</span></div>
          <Link to="/student/profile" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 hover:text-emerald-600">Review student profile <ArrowRight className="size-4"/></Link>
        </article>
      </section>

      {(role === "faculty" || role === "authority" || role === "platform") && <section className="kairos-glass rounded-[2rem] p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><ClipboardCheck className="size-5"/></span><div><h2 className="font-semibold text-zinc-900">{role === "faculty" ? "Review workload" : "Operational priorities"}</h2><p className="text-sm text-zinc-500">Use the available role-scoped workspace modules to continue your work.</p></div></div></section>}
      {role === "recruiter" && <section className="kairos-glass rounded-[2rem] p-6"><h2 className="font-semibold text-zinc-900">Recruiter workspace</h2><p className="mt-2 text-sm text-zinc-500">Organization-scoped recruitment data remains protected by the Kairos API.</p></section>}
      {(role === "unknown" || ((role === "authority" || role === "platform") && !data && !isLoading && !error)) && <section className="kairos-glass rounded-[2rem] p-6"><div className="flex gap-3"><Building2 className="size-6 text-emerald-700"/><div><h2 className="font-semibold text-zinc-900">Institution context required</h2><p className="mt-1 text-sm text-zinc-500">The current account response does not include a selected institution. Metrics are shown only when the API resolves an authorized institution scope.</p></div></div></section>}
      <footer className="flex flex-col gap-2 border-t border-zinc-200/70 pt-4 text-xs text-zinc-400 sm:flex-row sm:items-center sm:justify-between"><span>Kairos · Role-aware workspace</span><span>Only data returned by authorized API endpoints is shown.</span></footer>
    </main>
  );
};

export default ModernDashboard;
