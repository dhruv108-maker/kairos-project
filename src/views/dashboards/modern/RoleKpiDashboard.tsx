import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Award, BriefcaseBusiness, CalendarClock,
  CheckCircle2, ClipboardCheck, FileClock, FileText, GraduationCap,
  MessageSquareText, Users, RefreshCw, AlertCircle, Target,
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
  return <Card className="overflow-hidden rounded-[26px] border border-white/55 bg-white/38 shadow-[0_12px_38px_rgba(31,41,55,0.055)] backdrop-blur-2xl backdrop-saturate-150">
    <CardHeader><CardTitle className="text-base">{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
    <CardContent>
      {rows === null ? <p className="flex h-52 items-center justify-center text-sm text-muted-foreground">This data source is unavailable.</p>
        : <><div className="mb-2 flex justify-end">{preview && <Badge variant="secondary" className="rounded-full bg-sky-50 text-sky-700">Illustrative preview</Badge>}</div><ChartContainer config={config} className="h-[250px] w-full"><BarChart accessibilityLayer data={chartData} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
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
  return <Card className="overflow-hidden rounded-[26px] border border-white/55 bg-white/38 shadow-[0_12px_38px_rgba(31,41,55,0.055)] backdrop-blur-2xl backdrop-saturate-150">
    <CardHeader><CardTitle className="text-base">{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
    <CardContent>
      {rows === null ? <p className="flex h-52 items-center justify-center text-sm text-muted-foreground">This data source is unavailable.</p>
        : <><div className="mb-2 flex justify-end">{preview && <Badge variant="secondary" className="rounded-full bg-sky-50 text-sky-700">Illustrative preview</Badge>}</div><ChartContainer config={config} className="h-[250px] w-full"><AreaChart accessibilityLayer data={data} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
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
  return <Card className="overflow-hidden rounded-[26px] border border-white/55 bg-white/38 shadow-[0_12px_38px_rgba(31,41,55,0.055)] backdrop-blur-2xl backdrop-saturate-150">
    <CardHeader><CardTitle className="text-base">Published internship performance</CardTitle><CardDescription>Institution-published results only. These scores are not GPA or CGPA.</CardDescription></CardHeader>
    <CardContent>
      {results === null ? <p className="flex h-52 items-center justify-center text-sm text-muted-foreground">Published results could not be loaded.</p>
        : <><div className="mb-2 flex justify-end">{preview && <Badge variant="secondary" className="rounded-full bg-sky-50 text-sky-700">Illustrative preview</Badge>}</div><ChartContainer config={config} className="h-[250px] w-full"><AreaChart accessibilityLayer data={chartData} margin={{ left: 0, right: 10, top: 8, bottom: 0 }}>
          <defs><linearGradient id="kairosOfficialScoreFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-score)" stopOpacity={0.3}/><stop offset="95%" stopColor="var(--color-score)" stopOpacity={0.03}/></linearGradient></defs>
          <CartesianGrid vertical={false}/><XAxis dataKey="semester" tickLine={false} axisLine={false}/><YAxis domain={[0, 100]} tickLine={false} axisLine={false}/>
          <ChartTooltip content={<ChartTooltipContent formatter={(value, _name, item) => <span>{value} / 100 · {item.payload.year}</span>}/>}/>
          <Area dataKey="score" type="monotone" stroke="var(--color-score)" fill="url(#kairosOfficialScoreFill)" strokeWidth={2.5} connectNulls={false}/>
        </AreaChart></ChartContainer>{preview && <p className="mt-2 text-center text-[11px] text-muted-foreground">Example score progression only. Official results will appear here when published.</p>}</>}
    </CardContent>
  </Card>;
}

function KpiCard({ metric, loading }: { metric: StudentMetric; loading: boolean }) {
  const Icon = metric.icon;
  const tone = metric.tone === "attention" ? "text-amber-700 bg-amber-500/10" : metric.tone === "good" ? "text-emerald-700 bg-emerald-500/10" : "text-primary bg-primary/10";
  return <Card className="group rounded-[24px] border border-white/60 bg-white/42 shadow-[0_10px_30px_rgba(31,41,55,0.045)] backdrop-blur-2xl backdrop-saturate-150 transition-all duration-300 hover:-translate-y-1 hover:border-white/90 hover:bg-white/58 hover:shadow-[0_18px_42px_rgba(31,41,55,0.10)]">
    <CardContent className="flex min-h-[166px] flex-col justify-between gap-4 p-5 sm:p-5">
      <div className="flex items-start justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><span className={`rounded-2xl border border-white/60 p-2.5 shadow-sm backdrop-blur-xl ${tone}`}><Icon className="h-[17px] w-[17px]"/></span><p className="text-sm font-medium leading-5">{metric.label}</p></div><Activity className="h-4 w-4 shrink-0 text-muted-foreground/70"/></div>
      <div><p className="text-[2rem] font-semibold tracking-[-0.045em] text-slate-950 tabular-nums">{loading ? <Skeleton className="h-8 w-20"/> : metric.value}</p><p className="mt-1 min-h-8 text-xs leading-4 text-muted-foreground">{metric.detail}</p></div>
      <Link to={metric.href} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 transition-colors hover:text-sky-700">View details <span aria-hidden="true">↗</span></Link>
    </CardContent>
  </Card>;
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

  return <main className="relative isolate mx-auto w-full max-w-[1600px] space-y-6 overflow-hidden rounded-[32px] bg-transparent px-3 py-5 pb-10 text-slate-950 sm:px-6 sm:py-7">
    <header className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-[28px] border border-white/55 bg-white/30 px-6 py-6 shadow-[0_12px_38px_rgba(31,41,55,0.045)] backdrop-blur-2xl backdrop-saturate-150 sm:flex-row sm:items-end">
      <div><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700">KAIROS · {role} workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-[-0.045em] text-slate-950 sm:text-[2.65rem]">Good to see you, {account?.full_name?.trim().split(/\s+/)[0] || "there"}</h1><p className="mt-1 text-lg font-medium tracking-tight text-slate-800">{role === "student" ? "Student performance overview" : "Faculty performance overview"}</p><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{role === "student" ? "Your academic readiness, applications, placements and internship progress at a glance." : "Your student supervision, report review and internship mentoring at a glance."}</p></div>
      <Button variant="outline" className="rounded-full border-white/65 bg-white/45 px-5 text-slate-800 shadow-sm backdrop-blur-xl hover:bg-white/75" onClick={() => void load()} disabled={refreshing}><RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`}/>Refresh KPIs</Button>
    </header>

    {failures.length > 0 && <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"/><div><p className="font-medium">Some dashboard sources are unavailable</p><p className="mt-1 text-muted-foreground">Unavailable: {failures.join(", ")}. Affected KPIs show a dash rather than a misleading zero.</p></div></div>}

    <section aria-label="Ten key performance indicators" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {metrics.map((metric) => <KpiCard key={metric.label} metric={metric} loading={loading}/>)}
    </section>

    {role === "student" ? <section className="grid gap-4 xl:grid-cols-3">
      <StatusChart title="Application pipeline" description="Your tracked opportunities grouped by current stage." rows={applications} statuses={appStatuses}/>
      <PerformanceChart results={results}/>
      <ActivityChart title="Internship activity" description="Work logs created in each of the last six calendar months." rows={workLogs}/>
    </section> : <section className="grid gap-4 xl:grid-cols-3">
      <StatusChart title="Supervised placement mix" description="Assigned placements by lifecycle status." rows={placements} statuses={placementStatuses}/>
      <StatusChart title="Report review pipeline" description="Supervised report submissions by current review status." rows={reports} statuses={reportStatusSet}/>
      <ActivityChart title="Student progress activity" description="Supervised work logs recorded in each of the last six calendar months." rows={workLogs}/>
    </section>}

    <Card className="rounded-3xl border-white/70 bg-white/75 shadow-[0_10px_35px_rgba(15,23,42,0.055)] backdrop-blur-xl"><CardHeader><CardTitle className="text-base">How to read these indicators</CardTitle><CardDescription>KPIs use saved Kairos workflow records. Preview chart shapes are illustrative and never used in KPI calculations.</CardDescription></CardHeader>
      <CardContent className="grid gap-3 text-sm text-muted-foreground md:grid-cols-2">
        <p><strong className="text-foreground">No data vs zero:</strong> a dash means the relevant API source could not be read or no official result exists; zero means the source loaded and no matching records were found.</p>
        <p><strong className="text-foreground">Performance:</strong> published internship scores are shown separately from academic GPA. Draft or unpublished assessment results are excluded.</p>
        <p><strong className="text-foreground">Student privacy:</strong> faculty indicators are computed only from placements and reports returned by the authenticated faculty-scoped APIs.</p>
        <p><strong className="text-foreground">Trend charts:</strong> activity charts are built from dated work-log records. No historical trend is invented when there are no records.</p>
      </CardContent>
    </Card>
  </main>;
}
