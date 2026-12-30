import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Award,
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  FileText,
  GraduationCap,
  RefreshCw,
  Search,
  Target,
  TrendingUp,
  Users,
  X,
  ChartNoAxesCombined,
  Inbox,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router";
import { apiRequest, getRoleDashboard } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";

type Role = "student" | "faculty";

type Dashboard = {
  portfolio?: { completeness?: { percentage?: number } };
  internships?: { applications?: number; placements?: number };
  active_mentorships?: number;
};

type Application = {
  id: string;
  status?: string;
  application_date?: string | null;
  organization?: string;
  role_title?: string;
};

type Report = {
  id: string;
  title?: string;
  status?: string;
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkLog = {
  id: string;
  status?: string;
  work_date?: string | null;
  created_at?: string | null;
};

type OfficialResult = {
  id: string;
  total_score: string;
  semester_number?: number | null;
  academic_year_id?: string | null;
};

type Placement = {
  id: string;
  student_id: number | string;
  status?: string;
  end_date?: string | null;
};

const APP_ACTIVE = [
  "PLANNED",
  "APPLIED",
  "ENQUIRY",
  "REFERRAL",
  "ASSESSMENT",
  "INTERVIEW",
];

const REPORT_PENDING = [
  "SUBMITTED",
  "UNDER_EVALUATION",
  "REVISION_REQUIRED",
];

const numberLabel = (value: number | null | undefined) =>
  value == null ? "—" : value.toLocaleString();

const percentageLabel = (value: number | null | undefined) =>
  value == null ? "—" : `${Math.round(value)}%`;

const countStatus = (
  rows: Array<{ status?: string }> | null,
  statuses: string[],
) =>
  rows === null
    ? null
    : rows.filter((row) =>
        statuses.includes((row.status || "").toUpperCase()),
      ).length;

async function partial<T>(
  request: Promise<T>,
  key: string,
): Promise<{ value: T | null; failed: string | null }> {
  try {
    return { value: await request, failed: null };
  } catch {
    return { value: null, failed: key };
  }
}

function safeDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getInitials(name?: string) {
  return (
    name
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "ST"
  );
}

function monthSeries(rows: WorkLog[]) {
  const now = new Date();

  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth() - 5 + index,
      1,
    );

    return {
      key: `${date.getFullYear()}-${date.getMonth()}`,
      month: date.toLocaleDateString(undefined, { month: "short" }),
      logs: 0,
    };
  });

  const lookup = new Map(months.map((item) => [item.key, item]));

  rows.forEach((row) => {
    const date = safeDate(row.work_date || row.created_at);
    if (!date) return;

    const point = lookup.get(
      `${date.getFullYear()}-${date.getMonth()}`,
    );

    if (point) point.logs += 1;
  });

  return months.map(({ month, logs }) => ({ month, logs }));
}

const previewApplications = [
  { stage: "Applied", count: 8 },
  { stage: "Assessment", count: 5 },
  { stage: "Interview", count: 3 },
  { stage: "Offer", count: 1 },
];

const previewPerformance = [
  { semester: "Sem 1", score: 72 },
  { semester: "Sem 2", score: 78 },
  { semester: "Sem 3", score: 84 },
  { semester: "Sem 4", score: 89 },
];

const previewActivity = [
  { month: "Jul", logs: 8 },
  { month: "Aug", logs: 13 },
  { month: "Sep", logs: 17 },
  { month: "Oct", logs: 22 },
  { month: "Nov", logs: 28 },
  { month: "Dec", logs: 34 },
];

function PrimaryKpi({
  title,
  value,
  description,
  icon: Icon,
  href,
  accent = "blue",
  children,
}: {
  title: string;
  value: string;
  description: string;
  icon: typeof Activity;
  href: string;
  accent?: "blue" | "green" | "amber" | "violet";
  children?: React.ReactNode;
}) {
  const iconStyles = {
    blue: "bg-blue-50 text-blue-700",
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
  };

  return (
    <Link
      to={href}
      className="group block rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-600">{title}</p>
        <span className={`rounded-lg p-2 ${iconStyles[accent]}`}>
          <Icon size={18} strokeWidth={2} />
        </span>
      </div>

      <p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">
        {value}
      </p>

      {children}

      <p className="mt-2 text-xs leading-5 text-slate-500">
        {description}
      </p>
    </Link>
  );
}

function SecondaryMetric({
  title,
  value,
  icon: Icon,
  href,
  attention = false,
}: {
  title: string;
  value: string;
  icon: typeof Activity;
  href: string;
  attention?: boolean;
}) {
  return (
    <Link
      to={href}
      className="flex min-w-0 items-center gap-3 rounded-lg px-3 py-3 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      <span
        className={`shrink-0 rounded-lg p-2 ${
          attention
            ? "bg-amber-50 text-amber-700"
            : "bg-slate-100 text-slate-600"
        }`}
      >
        <Icon size={17} />
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-slate-500">
          {title}
        </span>
        <span className="mt-0.5 block text-lg font-semibold text-slate-900 tabular-nums">
          {value}
        </span>
      </span>

      {attention && Number(value) > 0 && (
        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-800">
          Action
        </span>
      )}
    </Link>
  );
}

function Panel({
  title,
  description,
  icon: Icon,
  children,
  action,
}: {
  title: string;
  description: string;
  icon: typeof Activity;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 rounded-lg bg-slate-100 p-2 text-slate-600">
            <Icon size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {title}
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {description}
            </p>
          </div>
        </div>
        {action}
      </div>

      <div className="p-5">{children}</div>
    </section>
  );
}

function PanelEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  preview,
  onPreview,
  icon: Icon = Inbox,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  preview: boolean;
  onPreview: () => void;
  icon?: typeof Activity;
}) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center px-3 py-6 text-center">
      <span className="rounded-xl bg-slate-100 p-3 text-slate-600">
        <Icon size={23} />
      </span>

      <h3 className="mt-4 text-sm font-semibold text-slate-900">
        {title}
      </h3>

      <p className="mt-1 max-w-[260px] text-xs leading-5 text-slate-500">
        {description}
      </p>

      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
      >
        {actionLabel}
      </button>

      <button
        type="button"
        onClick={onPreview}
        className="mt-3 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
      >
        {preview ? "Hide sample preview" : "Preview with sample data"}
      </button>
    </div>
  );
}

export default function RoleKpiDashboard({
  role = "student",
}: {
  role?: Role;
}) {
  const { account } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);

  const [applications, setApplications] = useState<Application[] | null>(
    null,
  );
  const [reports, setReports] = useState<Report[] | null>(null);
  const [workLogs, setWorkLogs] = useState<WorkLog[] | null>(null);
  const [results, setResults] = useState<OfficialResult[] | null>(null);
  const [placements, setPlacements] = useState<Placement[] | null>(null);

  const [failures, setFailures] = useState<string[]>([]);
  const [statusDismissed, setStatusDismissed] = useState(false);

  const [previewApplications, setPreviewApplications] = useState(false);
  const [previewPerformance, setPreviewPerformance] = useState(false);
  const [previewActivity, setPreviewActivity] = useState(false);

  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!account) return;

    setRefreshing(true);
    const failed: string[] = [];

    const summaryRequest = partial(
      getRoleDashboard(account) as Promise<Dashboard>,
      "Dashboard summary",
    );

    if (role === "student") {
      const [summary, appData, reportData, logData, resultData] =
        await Promise.all([
          summaryRequest,
          partial(
            apiRequest<{ items: Application[] }>(
              "/modules/applications/tracker/me",
            ),
            "Application tracker",
          ),
          partial(
            apiRequest<{ items: Report[] }>("/reports/me"),
            "Report submissions",
          ),
          partial(
            apiRequest<{ items: WorkLog[] }>(
              "/modules/internships/work-logs/me",
            ),
            "Internship work logs",
          ),
          partial(
            apiRequest<{ items: OfficialResult[] }>(
              "/academic-results/me",
            ),
            "Published results",
          ),
        ]);

      if (summary.value) setDashboard(summary.value);

      setApplications(
        appData.value?.items ?? (appData.failed ? null : []),
      );
      setReports(
        reportData.value?.items ?? (reportData.failed ? null : []),
      );
      setWorkLogs(
        logData.value?.items ?? (logData.failed ? null : []),
      );
      setResults(
        resultData.value?.items ?? (resultData.failed ? null : []),
      );

      [summary, appData, reportData, logData, resultData].forEach(
        (item) => {
          if (item.failed) failed.push(item.failed);
        },
      );
    } else {
      const [summary, placementData, reportData, logData] =
        await Promise.all([
          summaryRequest,
          partial(
            apiRequest<{ items: Placement[] }>("/faculty/me/placements"),
            "Supervised placements",
          ),
          partial(
            apiRequest<{ items: Report[] }>(
              "/reports/faculty/me",
            ),
            "Faculty report queue",
          ),
          partial(
            apiRequest<{ items: WorkLog[] }>(
              "/modules/internships/work-logs/supervised",
            ),
            "Supervised work logs",
          ),
        ]);

      if (summary.value) setDashboard(summary.value);

      setPlacements(
        placementData.value?.items ??
          (placementData.failed ? null : []),
      );
      setReports(
        reportData.value?.items ?? (reportData.failed ? null : []),
      );
      setWorkLogs(
        logData.value?.items ?? (logData.failed ? null : []),
      );

      [summary, placementData, reportData, logData].forEach(
        (item) => {
          if (item.failed) failed.push(item.failed);
        },
      );
    }

    setFailures(failed);
    setStatusDismissed(false);
    setLoading(false);
    setRefreshing(false);
  }, [account, role]);

  useEffect(() => {
    void load();
  }, [load]);

  const profileCompletion =
    dashboard?.portfolio?.completeness?.percentage;

  const activeApplications = countStatus(applications, APP_ACTIVE);
  const interviews = countStatus(applications, ["INTERVIEW"]);
  const offers = countStatus(applications, ["OFFER"]);

  const reportsPending = countStatus(reports, REPORT_PENDING);

  const submittedLogs = countStatus(workLogs, [
    "SUBMITTED",
    "INDUSTRY_REVIEWED",
    "REVIEWED",
  ]);

  const latestScore = useMemo(() => {
    if (!results?.length) return null;
    const score = Number(results[0].total_score);
    return Number.isFinite(score) ? score : null;
  }, [results]);

  const activePlacements = placements?.filter((item) =>
    ["ACTIVE", "ONGOING"].includes(
      (item.status || "").toUpperCase(),
    ),
  ).length;

  const completedPlacements = placements?.filter(
    (item) => (item.status || "").toUpperCase() === "COMPLETED",
  ).length;

  const uniqueStudents =
    placements === null
      ? null
      : new Set(placements.map((item) => String(item.student_id))).size;

  const activityData = useMemo(
    () => monthSeries(workLogs ?? []),
    [workLogs],
  );

  const applicationData = useMemo(() => {
    const statuses = [
      "APPLIED",
      "ASSESSMENT",
      "INTERVIEW",
      "OFFER",
      "REJECTED",
    ];

    return statuses
      .map((status) => ({
        stage:
          status.charAt(0) + status.slice(1).toLowerCase(),
        count:
          applications?.filter(
            (item) => (item.status || "").toUpperCase() === status,
          ).length ?? 0,
      }))
      .filter((item) => item.count > 0);
  }, [applications]);

  const performanceData = useMemo(
    () =>
      (results ?? [])
        .slice()
        .reverse()
        .map((item) => ({
          semester: `Sem ${item.semester_number ?? "—"}`,
          score: Number(item.total_score),
        }))
        .filter((item) => Number.isFinite(item.score)),
    [results],
  );

  const primaryMetrics =
    role === "student"
      ? [
          {
            title: "Profile completeness",
            value: percentageLabel(profileCompletion),
            description: "Verified profile information completed",
            icon: GraduationCap,
            href: "/student/profile",
            accent: "blue" as const,
          },
          {
            title: "Active applications",
            value: numberLabel(activeApplications),
            description: "Applications moving through your pipeline",
            icon: BriefcaseBusiness,
            href: "/student/applications",
            accent: "violet" as const,
          },
          {
            title: "Interviews",
            value: numberLabel(interviews),
            description: "Applications currently at interview stage",
            icon: CalendarClock,
            href: "/student/applications",
            accent: "amber" as const,
          },
          {
            title: "Confirmed placements",
            value: numberLabel(dashboard?.internships?.placements),
            description: "Institution-confirmed internship placements",
            icon: CheckCircle2,
            href: "/internships/during",
            accent: "green" as const,
          },
        ]
      : [
          {
            title: "Students supervised",
            value: numberLabel(uniqueStudents),
            description: "Students across assigned placements",
            icon: Users,
            href: "/faculty/progress",
            accent: "blue" as const,
          },
          {
            title: "Active placements",
            value: numberLabel(activePlacements),
            description: "Ongoing internship supervision records",
            icon: BriefcaseBusiness,
            href: "/faculty/progress",
            accent: "violet" as const,
          },
          {
            title: "Completed placements",
            value: numberLabel(completedPlacements),
            description: "Placements marked completed",
            icon: CheckCircle2,
            href: "/faculty/progress",
            accent: "green" as const,
          },
          {
            title: "Reports awaiting review",
            value: numberLabel(
              countStatus(reports, ["SUBMITTED", "UNDER_EVALUATION"]),
            ),
            description: "Reports awaiting faculty evaluation",
            icon: ClipboardCheck,
            href: "/faculty/progress",
            accent: "amber" as const,
          },
        ];

  const searchableItems = [
    { label: "Profile", href: "/student/profile" },
    { label: "Applications", href: "/student/applications" },
    { label: "Internships", href: "/internships/during" },
    { label: "Performance", href: "/student/performance" },
    { label: "Faculty progress", href: "/faculty/progress" },
  ];

  const searchResults = search.trim()
    ? searchableItems.filter((item) =>
        item.label.toLowerCase().includes(search.toLowerCase()),
      )
    : [];

  const unavailable = failures.length > 0;

  return (
    <main className="min-h-screen bg-transparent px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px] space-y-7">

        {/* HEADER */}

        <header className="space-y-5">
          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div className="min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-2 text-xs font-medium text-slate-500"
              >
                <Link to="/" className="hover:text-slate-900">
                  Workspace
                </Link>
                <span aria-hidden="true">/</span>
                <span className="text-slate-700">Overview</span>
              </nav>

              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                Performance overview
              </h1>

              <p className="mt-1 text-sm text-slate-500">
                {role === "student"
                  ? "Your academic readiness, applications and internship progress."
                  : "Your student supervision, report reviews and internship progress."}
              </p>
            </div>

            {/* Non-wrapping action bar */}

            <div className="flex shrink-0 items-center gap-3">
              <div className="relative hidden sm:block">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search workspace"
                  aria-label="Search workspace"
                  className="h-10 w-52 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                {searchResults.length > 0 && (
                  <div className="absolute right-0 top-12 z-20 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                    {searchResults.map((item) => (
                      <Link
                        key={item.href}
                        to={item.href}
                        onClick={() => setSearch("")}
                        className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Notifications"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Bell size={17} />
              </button>

              <div
                title={account?.full_name || "Account"}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white"
              >
                {getInitials(account?.full_name)}
              </div>
            </div>
          </div>

          {/* Compact connection state */}

          {unavailable && !statusDismissed && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2 text-xs text-amber-900">
                <AlertCircle size={16} className="shrink-0" />
                <span>
                  Some dashboard services are unavailable.
                  <span className="ml-1 text-amber-700">
                    {failures.join(", ")}
                  </span>
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <RefreshCw
                    size={13}
                    className={refreshing ? "animate-spin" : ""}
                  />
                  Retry connection
                </button>

                <button
                  type="button"
                  aria-label="Dismiss connection status"
                  onClick={() => setStatusDismissed(true)}
                  className="rounded-md p-1 text-amber-800 hover:bg-amber-100"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}
        </header>

        {/* PRIMARY KPIS */}

        <section aria-labelledby="primary-kpis">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2
                id="primary-kpis"
                className="text-sm font-semibold text-slate-900"
              >
                Primary performance
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                The indicators that matter most right now.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void load()}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={refreshing ? "animate-spin" : ""}
              />
              Refresh
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {primaryMetrics.map((metric) => (
              <PrimaryKpi
                key={metric.title}
                title={metric.title}
                value={loading ? "—" : metric.value}
                description={metric.description}
                icon={metric.icon}
                href={metric.href}
                accent={metric.accent}
              >
                {metric.title === "Profile completeness" &&
                  profileCompletion != null && (
                    <div className="mt-4">
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, profileCompletion),
                            )}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                        {Math.round(profileCompletion)}% completed
                      </p>
                    </div>
                  )}
              </PrimaryKpi>
            ))}
          </div>
        </section>

        {/* SECONDARY METRICS */}

        <section
          aria-labelledby="secondary-metrics"
          className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm"
        >
          <div className="mb-1 px-3 pt-1">
            <h2
              id="secondary-metrics"
              className="text-sm font-semibold text-slate-900"
            >
              Activity & academic summary
            </h2>
          </div>

          <div className="grid divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
            <SecondaryMetric
              title="Offers received"
              value={numberLabel(offers)}
              icon={Award}
              href="/student/applications"
            />

            <SecondaryMetric
              title="Reports needing action"
              value={numberLabel(reportsPending)}
              icon={ClipboardCheck}
              href="/internships/during"
              attention={!!reportsPending && reportsPending > 0}
            />

            <SecondaryMetric
              title="Work logs submitted"
              value={numberLabel(submittedLogs)}
              icon={FileClock}
              href="/internships/during"
            />

            <SecondaryMetric
              title="Latest published score"
              value={
                latestScore == null
                  ? "—"
                  : `${latestScore.toFixed(1)} / 100`
              }
              icon={Target}
              href="/student/performance"
            />
          </div>
        </section>

        {/* ANALYTICS */}

        <section aria-labelledby="analytics">
          <div className="mb-3">
            <h2
              id="analytics"
              className="text-sm font-semibold text-slate-900"
            >
              Performance analytics
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Explore application movement, published results and internship
              activity.
            </p>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">

            {/* APPLICATION PIPELINE */}

            <Panel
              title="Application pipeline"
              description="Your tracked opportunities by current stage."
              icon={BriefcaseBusiness}
            >
              {applications === null ? (
                <PanelEmptyState
                  title="Application data unavailable"
                  description="We couldn't retrieve your application records. Retry the connection or open your tracker."
                  actionLabel="Retry"
                  onAction={() => void load()}
                  preview={previewApplications}
                  onPreview={() =>
                    setPreviewApplications((value) => !value)
                  }
                />
              ) : applicationData.length === 0 && !previewApplications ? (
                <PanelEmptyState
                  title="Your pipeline starts here"
                  description="Add an application to start tracking opportunities and progress."
                  actionLabel="Add your first application"
                  onAction={() =>
                    (window.location.href = "/student/applications")
                  }
                  preview={previewApplications}
                  onPreview={() =>
                    setPreviewApplications((value) => !value)
                  }
                  icon={BriefcaseBusiness}
                />
              ) : (
                <>
                  {previewApplications && (
                    <p className="mb-3 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                      Sample data preview
                    </p>
                  )}

                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart
                      data={
                        previewApplications
                          ? previewApplications
                          : applicationData
                      }
                      margin={{ top: 8, right: 8, left: -22, bottom: 0 }}
                    >
                      <CartesianGrid
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="stage"
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Bar
                        dataKey="count"
                        fill="#2563EB"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={38}
                      />
                    </BarChart>
                  </ResponsiveContainer>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewApplications((value) => !value)
                      }
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      {previewApplications
                        ? "Show live data"
                        : "Preview sample data"}
                    </button>
                  </div>
                </>
              )}
            </Panel>

            {/* PUBLISHED PERFORMANCE */}

            <Panel
              title="Published internship performance"
              description="Official institution-published results, not GPA or CGPA."
              icon={TrendingUp}
            >
              {results === null ? (
                <PanelEmptyState
                  title="Results couldn't be loaded"
                  description="Published performance data is temporarily unavailable."
                  actionLabel="Retry"
                  onAction={() => void load()}
                  preview={previewPerformance}
                  onPreview={() =>
                    setPreviewPerformance((value) => !value)
                  }
                  icon={ChartNoAxesCombined}
                />
              ) : performanceData.length === 0 &&
                !previewPerformance ? (
                <PanelEmptyState
                  title="No published results yet"
                  description="Official internship scores will appear here once your institution publishes them."
                  actionLabel="View performance"
                  onAction={() =>
                    (window.location.href = "/student/performance")
                  }
                  preview={previewPerformance}
                  onPreview={() =>
                    setPreviewPerformance((value) => !value)
                  }
                  icon={Award}
                />
              ) : (
                <>
                  {previewPerformance && (
                    <p className="mb-3 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                      Sample data preview
                    </p>
                  )}

                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart
                      data={
                        previewPerformance
                          ? previewPerformance
                          : performanceData
                      }
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="performanceFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#2563EB"
                            stopOpacity={0.2}
                          />
                          <stop
                            offset="95%"
                            stopColor="#2563EB"
                            stopOpacity={0.01}
                          />
                        </linearGradient>
                      </defs>

                      <CartesianGrid
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="semester"
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Area
                        dataKey="score"
                        type="monotone"
                        stroke="#2563EB"
                        strokeWidth={2.5}
                        fill="url(#performanceFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPerformance((value) => !value)
                      }
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      {previewPerformance
                        ? "Show live data"
                        : "Preview sample data"}
                    </button>
                  </div>
                </>
              )}
            </Panel>

            {/* INTERNSHIP ACTIVITY */}

            <Panel
              title="Internship activity"
              description="Work logs recorded across the last six calendar months."
              icon={Activity}
            >
              {workLogs === null ? (
                <PanelEmptyState
                  title="Activity data unavailable"
                  description="We couldn't retrieve your internship work logs."
                  actionLabel="Retry"
                  onAction={() => void load()}
                  preview={previewActivity}
                  onPreview={() =>
                    setPreviewActivity((value) => !value)
                  }
                  icon={FileClock}
                />
              ) : !activityData.some((item) => item.logs > 0) &&
                !previewActivity ? (
                <PanelEmptyState
                  title="No activity recorded yet"
                  description="Submit an internship work log to start building your progress history."
                  actionLabel="Open internship workspace"
                  onAction={() =>
                    (window.location.href = "/internships/during")
                  }
                  preview={previewActivity}
                  onPreview={() =>
                    setPreviewActivity((value) => !value)
                  }
                  icon={Activity}
                />
              ) : (
                <>
                  {previewActivity && (
                    <p className="mb-3 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                      Sample data preview
                    </p>
                  )}

                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart
                      data={
                        previewActivity
                          ? previewActivity
                          : activityData
                      }
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="activityFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#059669"
                            stopOpacity={0.2}
                          />
                          <stop
                            offset="95%"
                            stopColor="#059669"
                            stopOpacity={0.01}
                          />
                        </linearGradient>
                      </defs>

                      <CartesianGrid
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 10, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip />
                      <Area
                        dataKey="logs"
                        type="monotone"
                        stroke="#059669"
                        strokeWidth={2.5}
                        fill="url(#activityFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewActivity((value) => !value)
                      }
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      {previewActivity
                        ? "Show live data"
                        : "Preview sample data"}
                    </button>
                  </div>
                </>
              )}
            </Panel>
          </div>
        </section>

        {/* FOOTNOTE */}

        <footer className="border-t border-slate-200 pt-4">
          <p className="text-xs leading-5 text-slate-500">
            Dashboard figures are calculated from saved Kairos records.
            Published internship results are separate from academic GPA.
            Sample chart previews are illustrative and are never included
            in your actual KPI calculations.
          </p>
        </footer>
      </div>
    </main>
  );
}