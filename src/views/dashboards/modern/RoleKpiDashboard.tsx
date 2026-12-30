import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Award, BriefcaseBusiness, CalendarClock,
  CheckCircle2, ClipboardCheck, FileClock, FileText, GraduationCap,
  MessageSquareText, Users, RefreshCw, AlertCircle, Target, Search, WifiOff, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Link } from "react-router";
import { apiRequest, getRoleDashboard } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";

type Role = "student" | "faculty";
type Dashboard = {
  portfolio?: { completeness?: { percentage?: number } };
  internships?: { applications?: number; placements?: number };
  reports?: { total?: number; pending_review?: number; completed_evaluations?: number };
  placements_supervised?: number;
  reports_pending_review?: number;
  active_mentorships?: number;
};
type Application = { id: string; status?: string; application_date?: string | null; organization?: string; role_title?: string };
type Report = { id: string; title?: string; status?: string; updated_at?: string | null; created_at?: string | null };
type WorkLog = { id: string; status?: string; work_date?: string | null; created_at?: string | null };
type OfficialResult = { id: string; total_score: string; semester_number?: number | null; academic_year_id?: string | null; published_at?: string | null };
type Placement = { id: string; student_id: number | string; status?: string; end_date?: string | null };
type StudentMetric = { label: string; value: string; detail: string; href: string; icon: LucideIcon; tone?: "good" | "attention" | "neutral" };
type ChartPoint = { label: string; value: number };

const appStatuses = ["SHARED", "PLANNED", "APPLIED", "ENQUIRY", "REFERRAL", "ASSESSMENT", "INTERVIEW", "OFFER", "REJECTED", "WITHDRAWN"];
const reportStatuses = ["DRAFT", "SUBMITTED", "UNDER_EVALUATION", "REVISION_REQUIRED", "APPROVED", "REJECTED"];

const countStatus = (rows: Array<{ status?: string }> | null, statuses: string[]) =>
  rows === null ? null : rows.filter((row) => statuses.includes((row.status || "").toUpperCase())).length;
const countLabel = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString();
const percentLabel = (value: number | null | undefined) => value == null ? "—" : `${Math.round(value)}%`;
const safeDate = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

async function partial<T>(request: Promise<T>, key: string): Promise<{ value: T | null; failed: string | null }> {
  try { return { value: await request, failed: null }; }
  catch { return { value: null, failed: key }; }
}

function monthSeries(rows: WorkLog[]): ChartPoint[] {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return { key: `${date.getFullYear()}-${date.getMonth()}`, label: date.toLocaleDateString(undefined, { month: "short" }), value: 0 };
  });
  const lookup = new Map(months.map((item) => [item.key, item]));
  rows.forEach((row) => {
    const date = safeDate(row.work_date || row.created_at);
    if (!date) return;
    const point = lookup.get(`${date.getFullYear()}-${date.getMonth()}`);
    if (point) point.value += 1;
  });
  return months.map(({ label, value }) => ({ label, value }));
}

function StatusChart({ title, description, rows, statuses }: {
  title: string; description: string; rows: Array<{ status?: string }> | null; statuses: string[];
}) {
  const data = useMemo(() => statuses.map((status) => ({
    status: status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()),
    count: rows?.filter((row) => (row.status || "").toUpperCase() === status).length ?? 0,
  })).filter((item) => item.count > 0), [rows, statuses]);
  const previewData = [{ status: "Applied", count: 18 }, { status: "Assessment", count: 14 }, { status: "Interview", count: 11 }, { status: "Offer", count: 8 }, { status: "Completed", count: 6 }];
  const chartData = data.length ? data : previewData;
  const preview = rows !== null && data.length === 0;
  const config = { count: { label: "Records", color: "var(--chart-1)" } } satisfies ChartConfig;
  return <Card className="overflow-hidden rounded-2xl border border-white/55 bg-white/48 shadow-[0_5px_20px_rgba(15,23,42,0.045)] backdrop-blur-xl">
    <CardHeader><CardTitle className="text-base">{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
    <CardContent>
      {rows === null ? <p className="flex h-52 items-center justify-center text-sm text-muted-foreground">This data source is unavailable.</p>
        : <><div className="mb-2 flex justify-end">{preview && <Badge variant="secondary" className="rounded-full bg-sky-50 text-sky-700">Illustrative preview</Badge>}</div><ChartContainer config={config} className="h-56 w-full"><BarChart accessibilityLayer data={chartData} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} /><XAxis dataKey="status" tickLine={false} axisLine={false} interval={0} angle={-18} textAnchor="end" height={58} tick={{ fontSize: 10 }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} /><ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="count" fill="var(--color-count)" radius={[5, 5, 0, 0]} />
        </BarChart></ChartContainer>{preview && <p className="mt-2 text-center text-[11px] text-muted-foreground">Example distribution only. Live records will replace this preview automatically.</p>}</>}
    </CardContent>
  </Card>;
}

function ActivityChart({ title, description, rows }: { title: string; description: string; rows: WorkLog[] | null }) {
  const liveData = useMemo(() => monthSeries(rows ?? []), [rows]);
  const previewData = [{ label: "Jul", value: 12 }, { label: "Aug", value: 18 }, { label: "Sep", value: 24 }, { label: "Oct", value: 31 }, { label: "Nov", value: 38 }, { label: "Dec", value: 46 }];
  const preview = rows !== null && !liveData.some((point) => point.value > 0);
  const data = preview ? previewData : liveData;
  const config = { value: { label: "Work logs", color: "var(--chart-2)" } } satisfies ChartConfig;
  return <Card className="overflow-hidden rounded-2xl border border-white/55 bg-white/48 shadow-[0_5px_20px_rgba(15,23,42,0.045)] backdrop-blur-xl">
    <CardHeader><CardTitle className="text-base">{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
    <CardContent>
      {rows === null ? <p className="flex h-52 items-center justify-center text-sm text-muted-foreground">This data source is unavailable.</p>
        : <><div className="mb-2 flex justify-end">{preview && <Badge variant="secondary" className="rounded-full bg-sky-50 text-sky-700">Illustrative preview</Badge>}</div><ChartContainer config={config} className="h-56 w-full"><AreaChart accessibilityLayer data={data} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
          <defs><linearGradient id="kairosWorklogFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.32}/><stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.03}/></linearGradient></defs>
          <CartesianGrid vertical={false}/><XAxis dataKey="label" tickLine={false} axisLine={false}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30}/>
          <ChartTooltip content={<ChartTooltipContent/>}/><Area dataKey="value" type="monotone" stroke="var(--color-value)" fill="url(#kairosWorklogFill)" strokeWidth={2.5}/>
        </AreaChart></ChartContainer>{preview && <p className="mt-2 text-center text-[11px] text-muted-foreground">Example activity curve only. No work logs have been recorded yet.</p>}</>}
    </CardContent>
  </Card>;
}

function PerformanceChart({ results }: { results: OfficialResult[] | null }) {
  const data = useMemo(() => (results ?? []).slice().reverse().map((item) => ({
    semester: `Sem ${item.semester_number ?? "—"}`,
    score: Number(item.total_score),
    year: item.academic_year_id || "Academic year not recorded",
  })).filter((item) => Number.isFinite(item.score)), [results]);
  const previewData = [{ semester: "Sem 1", score: 72, year: "Example" }, { semester: "Sem 2", score: 78, year: "Example" }, { semester: "Sem 3", score: 84, year: "Example" }, { semester: "Sem 4", score: 89, year: "Example" }];
  const preview = results !== null && data.length === 0;
  const chartData = data.length ? data : previewData;
  const config = { score: { label: "Published score", color: "var(--chart-1)" } } satisfies ChartConfig;
  return <Card className="overflow-hidden rounded-2xl border border-white/55 bg-white/48 shadow-[0_5px_20px_rgba(15,23,42,0.045)] backdrop-blur-xl">
    <CardHeader><CardTitle className="text-base">Published internship performance</CardTitle><CardDescription>Institution-published results only. These scores are not GPA or CGPA.</CardDescription></CardHeader>
    <CardContent>
      {results === null ? <p className="flex h-52 items-center justify-center text-sm text-muted-foreground">Published results could not be loaded.</p>
        : <><div className="mb-2 flex justify-end">{preview && <Badge variant="secondary" className="rounded-full bg-sky-50 text-sky-700">Illustrative preview</Badge>}</div><ChartContainer config={config} className="h-56 w-full"><AreaChart accessibilityLayer data={chartData} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
          <defs><linearGradient id="kairosOfficialScoreFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-score)" stopOpacity={0.3}/><stop offset="95%" stopColor="var(--color-score)" stopOpacity={0.03}/></linearGradient></defs>
          <CartesianGrid vertical={false}/><XAxis dataKey="semester" tickLine={false} axisLine={false}/><YAxis domain={[0, 100]} tickLine={false} axisLine={false}/>
          <ChartTooltip content={<ChartTooltipContent formatter={(value, _name, item) => <span>{value} / 100 · {item.payload.year}</span>}/>}/>
          <Area dataKey="score" type="monotone" stroke="var(--color-score)" fill="url(#kairosOfficialScoreFill)" strokeWidth={2.5} connectNulls={false}/>
        </AreaChart></ChartContainer>{preview && <p className="mt-2 text-center text-[11px] text-muted-foreground">Example score progression only. Official results will appear here when published.</p>}</>}
    </CardContent>
  </Card>;
}

function SquircleCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`kairos-squircle ${className}`}>{children}</div>;
}

function KpiCard({ metric, loading }: { metric: StudentMetric; loading: boolean }) {
  const Icon = metric.icon;
  const tone = metric.tone === "attention" ? "bg-amber-100 text-amber-800" : metric.tone === "good" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800";
  return <Link to={metric.href} className="group block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700">
    <SquircleCard className="flex h-full min-h-[190px] flex-col border border-white/65 bg-white/75 p-5 shadow-[0_12px_32px_rgba(15,23,42,0.10)] ring-1 ring-inset ring-white/85 backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:bg-white/90">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] ${tone}`}><Icon className="h-[18px] w-[18px]"/></span><p className="truncate text-sm font-semibold text-slate-800">{metric.label}</p></div>
        <span className="shrink-0 rounded-[10px] bg-slate-900/[0.05] px-2 py-1 text-[10px] font-semibold text-slate-600">{metric.tone === "good" ? "On track" : metric.tone === "attention" ? "Action" : "Overview"}</span>
      </div>
      <div className="mt-5"><p className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">{loading ? <Skeleton className="h-9 w-20 rounded-[10px]"/> : metric.value}</p><p className="mt-1 text-xs leading-5 text-slate-600">{metric.detail}</p></div>
      <div className="mt-auto border-t border-slate-900/10 pt-4">
        {metric.label.toLowerCase().includes("profile") ? <><div className="mb-2 flex justify-between text-[10px] font-semibold text-slate-600"><span>Profile strength</span><span>{metric.value}</span></div><div className="grid grid-cols-10 gap-1">{Array.from({length:10}).map((_,n)=><span key={n} className={`h-1.5 rounded-full ${Number.parseInt(metric.value,10) >= (n+1)*10 ? "bg-sky-600" : "bg-slate-300/80"}`}/>)}</div></> : metric.label.toLowerCase().includes("active applications") ? <div className="flex gap-1.5">{["Applied","Assessment","Interview","Offer"].map((stage,n)=><span key={stage} className={`h-1.5 flex-1 rounded-full ${n < 2 ? "bg-sky-600" : "bg-slate-300/80"}`}/>)}</div> : <p className="text-[11px] font-medium text-slate-600">{metric.detail}</p>}
      </div>
    </SquircleCard>
  </Link>;
}


export default function RoleKpiDashboard({ role }: { role: Role }) {
  const { account } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [applications, setApplications] = useState<Application[] | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [workLogs, setWorkLogs] = useState<WorkLog[] | null>(null);
  const [results, setResults] = useState<OfficialResult[] | null>(null);
  const [placements, setPlacements] = useState<Placement[] | null>(null);
  const [failures, setFailures] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!account) return;
    setRefreshing(true);
    const failed: string[] = [];
    const dashboardRequest = partial(getRoleDashboard(account) as Promise<Dashboard>, "Dashboard summary");
    if (role === "student") {
      const [summary, appData, reportData, logData, resultData] = await Promise.all([
        dashboardRequest,
        partial(apiRequest<{ items: Application[] }>("/modules/applications/tracker/me"), "Application tracker"),
        partial(apiRequest<{ items: Report[] }>("/reports/me"), "Report submissions"),
        partial(apiRequest<{ items: WorkLog[] }>("/modules/internships/work-logs/me"), "Internship work logs"),
        partial(apiRequest<{ items: OfficialResult[] }>("/academic-results/me"), "Published results"),
      ]);
      if (summary.value) setDashboard(summary.value);
      setApplications(appData.value?.items ?? (appData.failed ? null : []));
      setReports(reportData.value?.items ?? (reportData.failed ? null : []));
      setWorkLogs(logData.value?.items ?? (logData.failed ? null : []));
      setResults(resultData.value?.items ?? (resultData.failed ? null : []));
      [summary, appData, reportData, logData, resultData].forEach((item) => { if (item.failed) failed.push(item.failed); });
    } else {
      const [summary, placementData, reportData, logData] = await Promise.all([
        dashboardRequest,
        partial(apiRequest<{ items: Placement[] }>("/faculty/me/placements"), "Supervised placements"),
        partial(apiRequest<{ items: Report[] }>("/reports/faculty/me"), "Faculty report queue"),
        partial(apiRequest<{ items: WorkLog[] }>("/modules/internships/work-logs/supervised"), "Supervised work logs"),
      ]);
      if (summary.value) setDashboard(summary.value);
      setPlacements(placementData.value?.items ?? (placementData.failed ? null : []));
      setReports(reportData.value?.items ?? (reportData.failed ? null : []));
      setWorkLogs(logData.value?.items ?? (logData.failed ? null : []));
      [summary, placementData, reportData, logData].forEach((item) => { if (item.failed) failed.push(item.failed); });
    }
    setFailures(failed);
    setLoading(false);
    setRefreshing(false);
  }, [account, role]);

  useEffect(() => { void load(); }, [load]);

  const metrics = useMemo<StudentMetric[]>(() => {
    if (role === "student") {
      const activeApps = countStatus(applications, ["PLANNED", "APPLIED", "ENQUIRY", "REFERRAL", "ASSESSMENT", "INTERVIEW"]);
      const interviews = countStatus(applications, ["INTERVIEW"]);
      const offers = countStatus(applications, ["OFFER"]);
      const pending = countStatus(reports, ["SUBMITTED", "UNDER_EVALUATION", "REVISION_REQUIRED"]);
      const workSubmitted = countStatus(workLogs, ["SUBMITTED", "INDUSTRY_REVIEWED", "REVIEWED"]);
      const latestScore = results?.length ? Number(results[0].total_score) : null;
      const profileCompletion = dashboard?.portfolio?.completeness?.percentage;
      return [
        { label: "Profile completeness", value: percentLabel(profileCompletion), detail: "Verified profile fields completed", href: "/student/profile", icon: GraduationCap, tone: profileCompletion == null ? "neutral" : profileCompletion >= 80 ? "good" : "attention" },
        { label: "Applications tracked", value: countLabel(applications?.length ?? (applications === null ? null : 0)), detail: "Portal and manually tracked applications", href: "/student/applications", icon: BriefcaseBusiness },
        { label: "Active applications", value: countLabel(activeApps), detail: "Planned, applied, assessment or interview stage", href: "/student/applications", icon: Activity },
        { label: "Interviews", value: countLabel(interviews), detail: "Applications currently at interview stage", href: "/student/applications", icon: CalendarClock },
        { label: "Offers received", value: countLabel(offers), detail: "Offers recorded in your application tracker", href: "/student/applications", icon: Award, tone: "good" },
        { label: "Confirmed placements", value: countLabel(dashboard?.internships?.placements), detail: "Institution-confirmed internship placements", href: "/internships/during", icon: CheckCircle2, tone: "good" },
        { label: "Reports submitted", value: countLabel(reports?.length ?? (reports === null ? null : 0)), detail: "Report submissions across your placements", href: "/internships/during", icon: FileText },
        { label: "Reports needing action", value: countLabel(pending), detail: "Awaiting review or returned for revision", href: "/internships/during", icon: ClipboardCheck, tone: pending ? "attention" : "good" },
        { label: "Work logs submitted", value: countLabel(workSubmitted), detail: "Submitted internship progress logs", href: "/internships/during", icon: FileClock },
        { label: "Latest published score", value: latestScore === null || !Number.isFinite(latestScore) ? "—" : `${latestScore.toFixed(1)} / 100`, detail: "Most recent institution-published internship result", href: "/student/performance", icon: Target, tone: "neutral" },
      ];
    }

    const activePlacements = placements?.filter((item) => ["ACTIVE", "ONGOING"].includes((item.status || "").toUpperCase())).length;
    const completedPlacements = placements?.filter((item) => (item.status || "").toUpperCase() === "COMPLETED").length;
    const endingSoon = placements?.filter((item) => {
      const end = safeDate(item.end_date);
      if (!end || !["ACTIVE", "ONGOING"].includes((item.status || "").toUpperCase())) return false;
      const days = (end.getTime() - Date.now()) / 86400000;
      return days >= 0 && days <= 14;
    }).length;
    const awaitingReports = countStatus(reports, ["SUBMITTED", "UNDER_EVALUATION"]);
    const approvedReports = countStatus(reports, ["APPROVED"]);
    const revisions = countStatus(reports, ["REVISION_REQUIRED"]);
    const pendingLogs = countStatus(workLogs, ["SUBMITTED", "INDUSTRY_REVIEWED"]);
    const uniqueStudents = placements === null ? null : new Set(placements.map((item) => String(item.student_id))).size;
    return [
      { label: "Students supervised", value: countLabel(uniqueStudents), detail: "Unique students across your assigned placements", href: "/faculty/progress", icon: Users },
      { label: "Active placements", value: countLabel(activePlacements), detail: "Ongoing internship supervision records", href: "/faculty/progress", icon: BriefcaseBusiness, tone: "neutral" },
      { label: "Completed placements", value: countLabel(completedPlacements), detail: "Placements marked completed", href: "/faculty/progress", icon: CheckCircle2 },
      { label: "Ending within 14 days", value: countLabel(endingSoon), detail: "Active placements approaching their end date", href: "/faculty/progress", icon: CalendarClock, tone: endingSoon ? "attention" : "good" },
      { label: "Reports received", value: countLabel(reports?.length ?? (reports === null ? null : 0)), detail: "Submissions from supervised placements", href: "/faculty/progress", icon: FileText },
      { label: "Reports awaiting review", value: countLabel(awaitingReports), detail: "Submitted or currently under evaluation", href: "/faculty/progress", icon: ClipboardCheck, tone: awaitingReports ? "attention" : "good" },
      { label: "Reports approved", value: countLabel(approvedReports), detail: "Reports with approved review status", href: "/faculty/progress", icon: CheckCircle2, tone: "good" },
      { label: "Revisions requested", value: countLabel(revisions), detail: "Reports returned for student updates", href: "/faculty/progress", icon: MessageSquareText, tone: revisions ? "attention" : "neutral" },
      { label: "Work logs awaiting review", value: countLabel(pendingLogs), detail: "Submitted logs awaiting mentor acknowledgement", href: "/internships/during", icon: FileClock, tone: pendingLogs ? "attention" : "good" },
      { label: "Active mentorships", value: countLabel(dashboard?.active_mentorships), detail: "Currently active faculty-student mentorship links", href: "/faculty/progress", icon: GraduationCap },
    ];
  }, [role, dashboard, applications, reports, workLogs, results, placements]);

  const placementStatuses = ["ACTIVE", "ONGOING", "COMPLETED", "TERMINATED"];
  const reportStatusSet = reportStatuses;

  const primaryLabels = role === "student" ? ["Profile completeness","Active applications","Interviews","Confirmed placements"] : ["Students supervised","Active placements","Completed placements","Ending within 14 days"];
  const secondaryLabels = role === "student" ? ["Offers received","Reports needing action","Work logs submitted","Latest published score"] : ["Reports awaiting review","Reports approved","Revisions requested","Active mentorships"];
  const primary = primaryLabels.map((label) => metrics.find((m) => m.label.toLowerCase() === label.toLowerCase())).filter(Boolean) as StudentMetric[];
  const secondary = secondaryLabels.map((label) => metrics.find((m) => m.label.toLowerCase() === label.toLowerCase())).filter(Boolean) as StudentMetric[];
  const [samplePipeline,setSamplePipeline] = useState(false);
  const [samplePerformance,setSamplePerformance] = useState(false);
  const [sampleActivity,setSampleActivity] = useState(false);
  const samplePipelineData = [{status:"Applied",count:18},{status:"Assessment",count:12},{status:"Interview",count:8},{status:"Offer",count:4}];
  const samplePerformanceData = [{semester:"Sem 1",score:68},{semester:"Sem 2",score:74},{semester:"Sem 3",score:81},{semester:"Sem 4",score:87}];
  const sampleActivityData = [{label:"Jul",value:8},{label:"Aug",value:14},{label:"Sep",value:18},{label:"Oct",value:23},{label:"Nov",value:29},{label:"Dec",value:34}];
  const pipelineData = appStatuses.map((status) => ({status:status.replace(/_/g," "),count:applications?.filter((row)=>(row.status||"").toUpperCase()===status).length??0})).filter((row)=>row.count>0);
  const livePerformance = (results??[]).map((row)=>({semester:`Sem ${row.semester_number??"—"}`,score:Number(row.total_score)})).filter((row)=>Number.isFinite(row.score));
  const liveActivity = monthSeries(workLogs??[]);
  return <>
    <style>{`.kairos-squircle{border-radius:28px}@supports(corner-shape:squircle){.kairos-squircle{corner-shape:squircle;border-radius:28px}}.kairos-squircle-inner{border-radius:14px}@supports(corner-shape:squircle){.kairos-squircle-inner{corner-shape:squircle;border-radius:14px}}.kairos-pill{border-radius:10px}@supports(corner-shape:squircle){.kairos-pill{corner-shape:squircle;border-radius:10px}}`}</style>
    <main className="relative isolate min-h-screen overflow-hidden bg-transparent px-3 py-5 pb-10 text-slate-950 sm:px-6 sm:py-7">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-slate-900/40 backdrop-blur-2xl"/>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_12%_8%,rgba(148,163,184,0.24),transparent_42%),radial-gradient(ellipse_at_88%_78%,rgba(15,23,42,0.24),transparent_48%)]"/>
      <div className="relative z-10 mx-auto max-w-[1600px] space-y-6">
        <header className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div><nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-white/90"><Link to="/">Workspace</Link><span>/</span><span>Overview</span></nav><h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">{role==="student"?"Performance overview":"Faculty overview"}</h1><p className="mt-2 text-sm text-white/90">{role==="student"?"Your academic readiness, applications and internship progress.":"Your student supervision, report reviews and internship progress."}</p></div>
          <div className="flex shrink-0 items-center gap-3"><div className="hidden h-10 items-center gap-2 rounded-[14px] border border-white/65 bg-white/80 px-3 shadow-sm backdrop-blur-xl sm:flex"><Search size={15}/><input aria-label="Search workspace" placeholder="Search workspace" className="w-36 bg-transparent text-xs text-slate-900 outline-none"/></div><Button variant="outline" className="h-10 shrink-0 rounded-[14px] border-white/65 bg-white/80 px-3 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-xl hover:bg-white" onClick={()=>void load()} disabled={refreshing}><RefreshCw className={`mr-2 h-4 w-4 ${refreshing?"animate-spin":""}`}/>Refresh KPIs</Button><div title={account?.full_name||"Account"} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/70 bg-slate-900 text-xs font-bold text-white">{(account?.full_name||"ST").split(/\s+/).slice(0,2).map((p)=>p[0]).join("").toUpperCase()}</div></div>
        </header>
        {failures.length>0&&<div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-amber-200 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-950"><span className="flex items-center gap-2"><AlertCircle size={15}/>Some dashboard sources are unavailable: {failures.join(", ")}</span><div className="flex gap-3"><button type="button" onClick={()=>void load()} className="font-bold hover:underline">Retry connection</button><button type="button" aria-label="Dismiss" onClick={()=>setFailures([])}><X size={14}/></button></div></div>}
        <section><div className="mb-3"><h2 className="text-sm font-bold text-white">Performance indicators</h2><p className="mt-1 text-xs text-white/85">Four primary measures at a glance.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{primary.map((metric)=><KpiCard key={metric.label} metric={metric} loading={loading}/>)}</div></section>
        <section><SquircleCard className="overflow-hidden border border-white/65 bg-white/75 shadow-[0_12px_32px_rgba(15,23,42,0.10)] ring-1 ring-inset ring-white/85 backdrop-blur-xl"><div className="border-b border-slate-900/10 px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-700">Activity & academic summary</div><div className="grid grid-cols-2 divide-x divide-y divide-slate-900/10 sm:grid-cols-4 sm:divide-y-0">{secondary.map((metric)=><Link key={metric.label} to={metric.href} className="flex min-w-0 items-center gap-3 px-4 py-3 hover:bg-white/50"><span className="rounded-[14px] bg-slate-900/[0.06] p-2 text-slate-700"><metric.icon size={17}/></span><span className="min-w-0"><span className="block truncate text-[10px] font-semibold uppercase text-slate-600">{metric.label}</span><span className="text-lg font-bold text-slate-900">{metric.value}</span></span>{metric.tone==="attention"&&<Badge className="kairos-pill bg-amber-100 text-amber-900">Action</Badge>}</Link>)}</div></SquircleCard></section>
        <section><div className="mb-3"><h2 className="text-sm font-bold text-white">Performance analytics</h2><p className="mt-1 text-xs text-white/85">Live records with optional illustrative previews.</p></div><div className="grid gap-4 xl:grid-cols-3">
          <SquircleCard className="overflow-hidden border border-white/65 bg-white/75 p-4 shadow-[0_12px_32px_rgba(15,23,42,0.10)] ring-1 ring-inset ring-white/85 backdrop-blur-xl"><div className="mb-3 flex justify-between"><div><h3 className="text-sm font-bold text-slate-900">Application pipeline</h3><p className="text-[11px] text-slate-600">Opportunities by stage</p></div><Badge className="kairos-pill bg-amber-100 text-amber-900">{applications===null?"Offline":"Live"}</Badge></div><ChartContainer config={{count:{label:"Applications",color:"var(--chart-1)"}}} className="h-52 w-full"><BarChart data={samplePipeline?samplePipelineData:pipelineData.length?pipelineData:[]}><CartesianGrid vertical={false}/><XAxis dataKey="status" tickLine={false} axisLine={false}/><YAxis allowDecimals={false}/><Bar dataKey="count" fill="var(--color-count)" radius={[5,5,0,0]}/></BarChart></ChartContainer><div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" className="kairos-pill" onClick={()=>void load()}>Retry</Button><Button size="sm" className="kairos-pill" onClick={()=>setSamplePipeline(v=>!v)}>{samplePipeline?"Live data":"Sample Data"}</Button></div></SquircleCard>
          <SquircleCard className="overflow-hidden border border-white/65 bg-white/75 p-4 shadow-[0_12px_32px_rgba(15,23,42,0.10)] ring-1 ring-inset ring-white/85 backdrop-blur-xl"><div className="mb-3 flex justify-between"><div><h3 className="text-sm font-bold text-slate-900">Published internship performance</h3><p className="text-[11px] text-slate-600">Official results, not GPA/CGPA</p></div><Badge className="kairos-pill bg-amber-100 text-amber-900">{results===null?"Offline":"Live"}</Badge></div><ChartContainer config={{score:{label:"Score",color:"var(--chart-2)"}}} className="h-52 w-full"><AreaChart data={samplePerformance?samplePerformanceData:livePerformance}><CartesianGrid vertical={false}/><XAxis dataKey="semester"/><YAxis domain={[0,100]}/><Area dataKey="score" stroke="var(--color-score)" fill="var(--color-score)" fillOpacity={0.14}/></AreaChart></ChartContainer><div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" className="kairos-pill" onClick={()=>void load()}>Retry</Button><Button size="sm" className="kairos-pill" onClick={()=>setSamplePerformance(v=>!v)}>{samplePerformance?"Live data":"Sample Data"}</Button></div></SquircleCard>
          <SquircleCard className="overflow-hidden border border-white/65 bg-white/75 p-4 shadow-[0_12px_32px_rgba(15,23,42,0.10)] ring-1 ring-inset ring-white/85 backdrop-blur-xl"><div className="mb-3 flex justify-between"><div><h3 className="text-sm font-bold text-slate-900">Internship activity</h3><p className="text-[11px] text-slate-600">Work logs across six months</p></div><Badge className="kairos-pill bg-amber-100 text-amber-900">{workLogs===null?"Offline":"Live"}</Badge></div><ChartContainer config={{value:{label:"Work logs",color:"var(--chart-3)"}}} className="h-52 w-full"><AreaChart data={sampleActivity?sampleActivityData:liveActivity}><CartesianGrid vertical={false}/><XAxis dataKey="label"/><YAxis allowDecimals={false}/><Area dataKey="value" stroke="var(--color-value)" fill="var(--color-value)" fillOpacity={0.14}/></AreaChart></ChartContainer><div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" className="kairos-pill" onClick={()=>void load()}>Retry</Button><Button size="sm" className="kairos-pill" onClick={()=>setSampleActivity(v=>!v)}>{sampleActivity?"Live data":"Sample Data"}</Button></div></SquircleCard>
        </div></section>
        <footer className="border-t border-white/35 pt-4 text-[11px] text-white/90">Dashboard metrics use saved Kairos records. Sample chart values are illustrative and never included in KPI calculations.</footer>
      </div>
    </main>
  </>;

}
