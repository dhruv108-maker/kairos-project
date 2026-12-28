import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, BookOpenCheck, BriefcaseBusiness, CalendarClock, CheckCircle2, ClipboardCheck, GraduationCap, Users, AlertCircle, Building2, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/auth/AuthContext";
import { apiRequest, getRoleDashboard } from "@/api/kairos-client";
import AadhaarVerificationBanner from "@/components/user-profile/AadhaarVerificationBanner";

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

const MetricCard = ({ metric, loading, index = 0, dark = false }: { metric: Metric; loading: boolean; index?: number; dark?: boolean }) => {
  const Icon = metric.icon;
  const highlighted = dark && metric.label === "Applications" && String(metric.value) === "1";
  if (dark) return (
    <article
      className="kairos-fade-in-up group rounded-2xl border border-white/10 bg-white/[0.06] p-5 shadow-[0_16px_40px_rgba(0,0,0,0.45)] backdrop-blur-[12px] transition-all duration-300 hover:-translate-y-1 hover:border-white/15 hover:bg-white/[0.09]"
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white/65">{metric.label}</p>
          {loading ? <Skeleton className="mt-3 h-9 w-20 bg-white/10" /> : (
            <p className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${highlighted ? "text-[#34D399]" : "text-white"}`}>{metric.value}</p>
          )}
          <p className="mt-2 text-sm text-white/60">{metric.note}</p>
        </div>
        <span className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-emerald-300">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
    </article>
  );
  return <Card className="rounded-xl border-border/80 shadow-none transition-colors hover:border-primary/30">
    <CardContent className="flex items-start justify-between gap-3 p-5">
      <div className="min-w-0"><p className="text-sm font-medium text-muted-foreground">{metric.label}</p>{loading ? <Skeleton className="mt-3 h-8 w-20" /> : <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{metric.value}</p>}<p className="mt-2 text-xs text-muted-foreground">{metric.note}</p></div>
      <span className="rounded-lg border border-primary/15 bg-primary/5 p-2.5 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span>
    </CardContent>
  </Card>;
};

const SectionHeading = ({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) => <div className="mb-4"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{eyebrow}</p><h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>;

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
      { label: "Applications", value: fmt(data?.internships?.applications), note: "Internship applications recorded", icon: BriefcaseBusiness },
      { label: "Placements", value: fmt(data?.internships?.placements), note: "Recorded internship placements", icon: GraduationCap },
      { label: "Reports", value: fmt(data?.reports?.total), note: "Your report submissions", icon: BookOpenCheck },
      { label: "Needs attention", value: fmt(data?.reports?.pending_review), note: "Reports in active workflow", icon: ClipboardCheck },
    ];
    if (role === "faculty") return [
      { label: "Placements supervised", value: fmt(data?.placements_supervised), note: "Placement records assigned to you", icon: Users },
      { label: "Reports to review", value: fmt(data?.reports_pending_review), note: "Reported by the current dashboard API", icon: ClipboardCheck },
      { label: "Active mentorships", value: fmt(data?.active_mentorships), note: "Active mentorship records", icon: GraduationCap },
      { label: "Assessments pending", value: fmt(data?.pending_assessment_assignments), note: "Assigned assessment work", icon: BookOpenCheck },
    ];
    if (role === "authority" || role === "platform") return [
      { label: "Students", value: fmt(data?.students), note: "Profiles in accessible institution scope", icon: GraduationCap },
      { label: "Faculty", value: fmt(data?.faculty), note: "Faculty profiles in scope", icon: Users },
      { label: "Departments", value: fmt(data?.departments), note: "Academic departments", icon: Building2 },
      { label: "Placements", value: fmt(data?.placements), note: "Recorded internship placements", icon: BriefcaseBusiness },
    ];
    return [];
  }, [data, role]);

  const title = role === "student" ? "Student overview" : role === "faculty" ? "Faculty overview" : role === "authority" || role === "platform" ? "Institution overview" : role === "recruiter" ? "Recruiter overview" : "Overview";
  const intro = role === "student" ? "Your academic and internship responsibilities, in one place." : role === "faculty" ? "Your supervision workload and assigned academic responsibilities." : role === "authority" || role === "platform" ? "A grounded view of the academic operations available to your account." : role === "recruiter" ? "Your employer-side recruitment workspace and upcoming responsibilities." : "Your Kairos workspace and the features available to your account.";

  return <main className="mx-auto w-full max-w-7xl space-y-8 pb-8">
    {role === "student" ? (
      <section aria-labelledby="student-overview-title" className="relative isolate overflow-hidden rounded-[2.5rem] border border-white/10 bg-white/[0.04] p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-[12px] sm:p-8 lg:p-10">
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[2.5rem]" aria-hidden="true">
          <svg className="h-full w-full opacity-[0.15]" viewBox="0 0 180 180" preserveAspectRatio="none">
            <filter id="kairos-noise-grain"><feTurbulence type="fractalNoise" baseFrequency="0.92" numOctaves="3" stitchTiles="stitch" /></filter>
            <rect width="100%" height="100%" filter="url(#kairos-noise-grain)" opacity="0.55" />
          </svg>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute -right-5 top-5 z-0 select-none whitespace-nowrap text-[22vw] font-black leading-none tracking-[-0.09em] text-white opacity-[0.03] blur-[2px]">KAIROS</div>

        <div className="relative z-10">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#34D399]">KAIROS / WORKSPACE</p>
              <h1 id="student-overview-title" className="mt-3 font-sans text-4xl font-semibold leading-[1.05] tracking-[-0.05em] text-white sm:text-5xl">Student overview</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-white/65">{intro}</p>
              <p className="mt-2 text-sm text-white/75">Good to see you, <span className="font-semibold text-white">{firstName}</span>.</p>
            </div>
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-white/75 backdrop-blur-[12px]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#34D399] shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
              Signed in as student
            </div>
          </div>

          <div className="mt-7"><AadhaarVerificationBanner /></div>

          {error && <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm text-white"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-200" /><div><p className="font-medium text-rose-100">Overview data could not be loaded</p><p className="mt-1 text-white/65">{error}</p><Button variant="outline" size="sm" className="mt-3 border-white/15 bg-white/5 text-white hover:bg-white/10" onClick={() => window.location.reload()}>Try again</Button></div></div>}

          <div className="mt-8">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#34D399]">AT A GLANCE</p><h2 className="mt-1 text-lg font-semibold tracking-tight text-white">Your current snapshot</h2></div>
              <p className="hidden text-xs text-white/45 sm:block">Live account overview</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {metrics.map((metric, index) => <MetricCard key={metric.label} metric={metric} loading={isLoading} index={index} dark />)}
            </div>
          </div>
        </div>
      </section>
    ) : (
      <>
        <section className="relative isolate flex flex-col justify-between gap-4 overflow-hidden rounded-[2.5rem] border border-white/10 bg-white/[0.04] p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-[12px] sm:flex-row sm:items-end sm:p-8">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#34D399]">KAIROS / WORKSPACE</p><h1 className="mt-2 text-4xl font-semibold tracking-[-0.05em] text-white sm:text-5xl">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-white/60">{intro}</p><p className="mt-3 text-sm text-white/65">Good to see you, <span className="font-semibold text-white">{firstName}</span>.</p></div>
          <div className="flex items-center gap-2 self-start rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-white/65 backdrop-blur-[12px] sm:self-auto"><span className="h-2 w-2 rounded-full bg-teal-600" /> Signed in as {role === "unknown" ? "member" : role === "authority" ? "higher authority" : role}</div>
        </section>
        {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><div><p className="font-medium text-destructive">Overview data could not be loaded</p><p className="mt-1 text-muted-foreground">{error}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => window.location.reload()}>Try again</Button></div></div>}
        {metrics.length > 0 && <section aria-labelledby="summary-heading"><SectionHeading eyebrow="At a glance" title="Your current snapshot" description="Numbers are loaded from the authenticated Kairos API; unavailable values are not replaced with estimates."/><h2 id="summary-heading" className="sr-only">Your current snapshot</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map((metric) => <MetricCard key={metric.label} metric={metric} loading={isLoading} />)}</div></section>}
      </>
    )}


    {role === "student" && (
      <section aria-labelledby="report-requirements-title" className="grid gap-6 rounded-[2.5rem] border border-white/10 bg-white/[0.04] p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-[12px] sm:p-8 lg:grid-cols-[0.82fr_1.18fr] lg:gap-10">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">MY WORK</p>
          <h2 id="report-requirements-title" className="mt-3 text-3xl font-semibold tracking-[-0.05em] text-white">Report requirements</h2>
          <p className="mt-3 max-w-sm text-sm leading-6 text-white/60">Keep your submissions and due dates in view. Your current report workflow is collected here.</p>
          <div className="mt-7 flex flex-wrap gap-2">
            <Link to="/jobs" className="kairos-shortcut-pill">Jobs Hub <ArrowRight className="size-3.5" /></Link>
            <Link to="/griffin/core" className="kairos-shortcut-pill">Griffin AI <ArrowRight className="size-3.5" /></Link>
            <Link to="/student/profile" className="kairos-shortcut-pill">Student Profile <ArrowRight className="size-3.5" /></Link>
          </div>
        </div>

        <div>
          {requirementsError && <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{requirementsError}</p>}
          <Card className="overflow-hidden rounded-[1.5rem] border border-white/10 bg-white/[0.06] p-0 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-[12px]">
            <CardContent className="p-8">
              {isLoading && requirements.length === 0 ? (
                <div className="space-y-3"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
              ) : requirements.length ? (
                <div className="divide-y divide-white/10">
                  {requirements.map(({ requirement, submission_status }) => (
                    <div key={requirement.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-white">{requirement.title}</p>
                          <Badge variant="outline" className="rounded-full border-white/15 text-white/65">{requirement.is_required ? "Required" : "Optional"}</Badge>
                        </div>
                        {requirement.description && <p className="mt-1 line-clamp-2 text-sm text-white/60">{requirement.description}</p>}
                        <p className="mt-2 text-xs text-white/40">Due {dateLabel(requirement.due_date)}</p>
                      </div>
                      <Badge variant="outline" className="w-fit rounded-full border-emerald-300/20 bg-emerald-300/10 text-[#34D399]">{statusLabel(submission_status)}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
                  <span className="flex size-14 items-center justify-center rounded-full border border-emerald-300/20 bg-emerald-300/10 text-[#34D399]">
                    <CheckCircle2 className="size-7" aria-hidden="true" />
                  </span>
                  <p className="mt-5 text-lg font-semibold tracking-tight text-white">You’re all caught up</p>
                  <p className="mt-2 max-w-sm text-sm leading-6 text-white/60">No report requirements were returned for your account.</p>
                  <Link to="/jobs" className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white transition-all duration-300 hover:scale-[1.03] hover:border-emerald-200 hover:text-emerald-700">
                    Explore Jobs Hub <ArrowRight className="size-4" />
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </section>
    )}

    {(role === "faculty" || role === "authority" || role === "platform") && <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Card className="rounded-xl border-border/80 shadow-none"><CardHeader><div className="flex items-start gap-3"><span className="rounded-lg border border-primary/15 bg-primary/5 p-2 text-primary"><ClipboardCheck className="h-5 w-5"/></span><div><CardTitle className="text-base">{role === "faculty" ? "Review workload" : "Operational priorities"}</CardTitle><CardDescription className="mt-1">{role === "faculty" ? "Use the report and assessment modules to continue work assigned to you." : "Review the institutional workflows available to your permissions."}</CardDescription></div></div></CardHeader><CardContent><p className="text-sm leading-6 text-muted-foreground">{role === "faculty" ? "The current API provides aggregate pending-review counts, but no dedicated faculty review-queue listing was found during this phase audit. A row-level queue should be connected when an authorized endpoint is available." : "Institutional report requirements and recruitment-drive management have backend routes. The current overview endpoint does not yet return a complete deadline and compliance queue."}</p>{role !== "faculty" && <Link to="/pages/tables" className="mt-4 inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium transition hover:bg-muted">Explore available workspace</Link>}</CardContent></Card>
      <Card className="rounded-xl border-border/80 shadow-none"><CardHeader><CardTitle className="text-base">Workspace access</CardTitle><CardDescription>Identity and role from your active session</CardDescription></CardHeader><CardContent className="space-y-3 text-sm"><div><p className="text-muted-foreground">Account</p><p className="mt-1 break-all font-medium">{account?.email}</p></div><div><p className="text-muted-foreground">Assigned roles</p><div className="mt-1 flex flex-wrap gap-1.5">{account?.roles.map((r) => <Badge key={r} variant="secondary">{r.replace(/_/g, " ")}</Badge>)}</div></div></CardContent></Card>
    </section>}

    {role === "recruiter" && <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]"><Card className="rounded-xl border-border/80 shadow-none"><CardHeader><div className="flex items-center gap-3"><span className="rounded-lg border border-primary/15 bg-primary/5 p-2 text-primary"><CalendarClock className="h-5 w-5"/></span><div><CardTitle className="text-base">Interviews and offers</CardTitle><CardDescription className="mt-1">Employer-side recruitment workflows</CardDescription></div></div></CardHeader><CardContent><p className="text-sm leading-6 text-muted-foreground">Kairos supports organization-scoped interview scheduling, interview status updates, offers, and offer withdrawal. A recruiter overview feed cannot be populated safely yet because the authenticated account response does not expose the employer organization context or a consolidated interview/offer listing endpoint.</p><div className="mt-4 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No recruitment records are displayed here until an authorized organization-scoped data source is available.</div></CardContent></Card><Card className="rounded-xl border-border/80 shadow-none"><CardHeader><CardTitle className="text-base">Recruiter workspace</CardTitle><CardDescription>Authenticated account</CardDescription></CardHeader><CardContent className="space-y-3 text-sm"><div><p className="text-muted-foreground">Name</p><p className="mt-1 font-medium">{account?.full_name}</p></div><div><p className="text-muted-foreground">Email</p><p className="mt-1 break-all font-medium">{account?.email}</p></div><div className="flex items-center gap-2 text-muted-foreground"><ShieldCheck className="h-4 w-4"/> Organization-scoped access remains enforced by the API.</div></CardContent></Card></section>}

    {(role === "unknown" || (role === "authority" || role === "platform") && !data && !isLoading && !error) && <Card className="rounded-xl border-border/80 shadow-none"><CardContent className="flex flex-col items-start gap-3 p-6 sm:flex-row"><Building2 className="h-6 w-6 text-primary"/><div><h2 className="font-semibold">Institution context required</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">The current account response does not include a selected institution. Institution metrics are shown only when the API can resolve an authorized institution scope; this page will not guess or combine scopes.</p></div></CardContent></Card>}

    <footer className="flex flex-col gap-2 border-t border-white/10 pt-4 text-xs text-white/45 sm:flex-row sm:items-center sm:justify-between"><span>Kairos · Role-aware workspace</span><span>Only data returned by authorized API endpoints is shown.</span></footer>
  </main>;
};

export default ModernDashboard;
