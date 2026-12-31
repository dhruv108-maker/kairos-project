import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("all role views expose five KPI cards and the typed KPI contract", async () => {
  const [dashboard, contracts] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../src/__tests__/rbacAndDashboards.test.ts"),
  ]);
  const labels = [
    "OVERALL PERFORMANCE INDEX", "SKILL SCORE (25%)", "PROFILE & ACADEMICS (20%)",
    "INTERNSHIP EXECUTION (35%)", "EXPERIENCE & PORTFOLIO (20%)",
  ];
  for (const label of labels) {
    assert.ok(dashboard.includes(label), `missing dashboard KPI: ${label}`);
  }
  assert.match(dashboard, /type Metric = \{ label: string; value: string; note: string; icon: typeof Activity; href: string \}/);
  assert.match(dashboard, /IndividualPerformanceChart/);
  assert.match(dashboard, /CollectivePerformanceSection/);
  assert.match(dashboard, /analytics\/performance\/me/);
  assert.match(dashboard, /analytics\/performance\/collective/);
  assert.match(dashboard, /Where You Stand vs\. All Students/);
  assert.match(dashboard, /type StudentDS = \{/);
  assert.match(dashboard, /overall_performance_index\?/);
  assert.match(dashboard, /weekly_work_and_quality\?/);
  assert.match(dashboard, /jobRecommendations\[0\]/);
  assert.match(dashboard, /PROFILE & ACADEMICS \(20%\)/);
  assert.match(dashboard, /grid-cols-2 gap-3 xl:grid-cols-5/);
});

test("activity trends use two monotone Recharts curves, gradients and timeframe controls", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const period of ['"30 days"', '"6 months"', '"12 months"']) assert.ok(dashboard.includes(period));
  assert.match(dashboard, /<Area type="monotone" dataKey="primary"/);
  assert.match(dashboard, /<Area type="monotone" dataKey="secondary"/);
  assert.match(dashboard, /#D97706/);
  assert.match(dashboard, /#E11D48/);
  assert.match(dashboard, /kairosAmberFill/);
  assert.match(dashboard, /kairosCoralFill/);
  assert.match(dashboard, /<Tooltip content={<GlassTooltip\/>}/);
});

test("pipeline uses interactive vertical bars with rounded top corners", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /<BarChart data=/);
  assert.match(dashboard, /setStageFilter/);
  assert.match(dashboard, /radius=\{\[8,8,0,0\]\}/);
  assert.match(dashboard, /onClick=\{state=>\{const label=state\?\.activeLabel/);
});

test("Personalize view persists widget and KPI visibility and refresh exposes a busy state", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /Personalize view/);
  assert.match(dashboard, /kairos\.dashboard\.widgets\.v3/);
  assert.match(dashboard, /kairos\.dashboard\.kpis\.v1/);
  assert.match(dashboard, /aria-expanded=\{personalize\}/);
  assert.match(dashboard, /aria-label="Refresh dashboard"/);
  assert.match(dashboard, /refreshing\?"animate-spin"/);
});

test("student sidebar whitelist excludes faculty, blind QA and audit destinations", async () => {
  const [sidebar, alternate] = await Promise.all([
    read("../src/components/Sidebar.tsx"),
    read("../src/layouts/full/vertical/sidebar/sidebaritems.ts"),
  ]);
  const studentSection = sidebar.slice(sidebar.indexOf('{ heading: "STUDENT"'), sidebar.indexOf('{ heading: "FACULTY"'));
  assert.match(studentSection, /Internship Hub/);
  assert.match(studentSection, /My Participation & Logs/);
  assert.match(studentSection, /Reports & Griffin/);
  assert.match(studentSection, /Profile & Resume/);
  assert.doesNotMatch(studentSection, /Faculty|Blind QA|Audit Trail|Admin Console|Opportunity Publishing/);
  assert.match(sidebar, /allowedRoles:faculty/);
  assert.match(sidebar, /allowedRoles:admins/);
  assert.match(alternate, /name: "Weekly Feedback".*roles: \[\.\.\.facultyRoles/);
  assert.match(alternate, /name: "Reports & Griffin".*roles: studentRoles/);
});

test("faculty, admin, blind QA and audit route families are guarded before page modules mount", async () => {
  const [router, guard, facultyApi, auditApi] = await Promise.all([
    read("../src/routes/Router.tsx"),
    read("../src/components/auth/RoleGuard.tsx"),
    read("../backend/app/api/faculty_dashboard.py"),
    read("../backend/app/modules/audit/router.py"),
  ]);
  assert.match(router, /path: '\/faculty\/dashboard'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/faculty\/\*'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/admin\/\*'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/blind-qa\/\*'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/audit\/\*'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/institution\/dashboard'.*RoleGuardBoundary/);
  assert.match(guard, /Navigate to="\/dashboard" replace/);
  assert.match(facultyApi, /roles\.intersection\(\{"FACULTY", "FACULTY_MENTOR"\}\)/);
  assert.match(auditApi, /require_tenant_permission\(db, account, institution_id, "INSTITUTE_ADMIN"\)/);
});

test("student dashboard data and action queue never call faculty or audit services", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  const apiStart = dashboard.indexOf("if(isStudent){");
  const apiEnd = dashboard.indexOf("} else if(isFaculty) {", apiStart);
  const queueStart = dashboard.indexOf("const queue:QueueItem[]=isStudent?");
  const queueEnd = dashboard.indexOf("]:isFaculty?", queueStart);
  assert.ok(apiStart >= 0 && apiEnd > apiStart);
  assert.ok(queueStart >= 0 && queueEnd > queueStart);
  assert.doesNotMatch(dashboard.slice(apiStart, apiEnd), /\/faculty\//);
  assert.doesNotMatch(dashboard.slice(apiStart, apiEnd), /audit-events/);
  assert.doesNotMatch(dashboard.slice(queueStart, queueEnd), /\/faculty\//);
  assert.match(dashboard, /to:"\/student\/external-applications"/);
});

test("student, faculty and admin entry points use the shared dashboard with distinct roles", async () => {
  const [faculty, admin, modern, router] = await Promise.all([
    read("../src/views/faculty/FacultyDashboardPage.tsx"),
    read("../src/views/institution/PerformanceOverviewPage.tsx"),
    read("../src/views/dashboards/modern/index.tsx"),
    read("../src/routes/Router.tsx"),
  ]);
  assert.match(faculty, /RoleKpiDashboard role="faculty"/);
  assert.match(admin, /RoleKpiDashboard role="admin"/);
  assert.match(modern, /role === "student" \|\| role === "faculty"/);
  assert.match(router, /PerformanceOverviewPage/);
  assert.match(router, /path: '\/institution\/operations'/);
});

test("faculty API dashboard uses the authenticated faculty-only gate", async () => {
  const api = await read("../backend/app/api/faculty_dashboard.py");
  assert.match(api, /async def require_faculty_supervision_role/);
  assert.match(api, /roles\.intersection\(\{"FACULTY", "FACULTY_MENTOR"\}\)/);
  assert.match(api, /@router\.get\("\/dashboard"\)/);
  assert.match(api, /await require_faculty_supervision_role\(db, account\)/);
});

test("student external applications are student-only and mentor view is read-only", async () => {
  const [page, router, sidebar, facultyPage, studentApi, facultyApi] = await Promise.all([
    read("../src/views/student/ExternalApplicationsPage.tsx"),
    read("../src/routes/Router.tsx"),
    read("../src/components/Sidebar.tsx"),
    read("../src/views/faculty/FacultyMenteeWorkspacePage.tsx"),
    read("../backend/app/api/student_external_applications.py"),
    read("../backend/app/api/faculty_dashboard.py"),
  ]);
  assert.match(router, /path: '\/student\/external-applications'.*allowed=\{\["STUDENT"\]\}/);
  assert.match(sidebar, /External Applications",to:"\/student\/external-applications".*allowedRoles:student/);
  assert.match(page, /endpoint="\/student\/external-applications"/);
  assert.match(page, /endpoint\+"\/reminders\/upcoming"/);
  assert.match(page, /snooze_days:days/);
  assert.match(page, /is_completed:!item\.is_completed/);
  assert.match(facultyPage, /Read-Only Mentor View/);
  assert.match(facultyPage, /\/faculty\/mentees\/\$\{studentId\}\/external-applications/);
  assert.match(studentApi, /School\.institution_id == institution_id/);
  assert.match(facultyApi, /Not assigned to this student/);
  assert.match(facultyApi, /FacultyStudentMentorship\.is_active\.is_\(True\)/);
  assert.match(facultyApi, /return \{"student_id": student_id, "items": items, "read_only": True\}/);
});


test("student detailed dashboard exposes weekly quality, growth and evidence-aware pillars", async () => {
  const [dashboard, analytics] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../backend/app/services/ds_insights.py"),
  ]);
  for (const label of [
    "Weekly hours & log sign-off quality",
    "View weekly log breakdown",
    "Report quality & academic growth",
    "Five-pillar quality scorecard",
    "Overall performance",
    "Top job match",
  ]) assert.ok(dashboard.includes(label), `missing student detail: ${label}`);
  assert.ok(analytics.includes("weekly_work_and_quality"));
  assert.ok(analytics.includes("hours_worked"));
  assert.ok(analytics.includes("Missing sources are excluded"));
});

test("faculty detailed dashboard exposes cohort health, weekly progress and mentee drill-down", async () => {
  const [dashboard, analytics, facultyApi] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../backend/app/services/ds_insights.py"),
    read("../backend/app/api/faculty_dashboard.py"),
  ]);
  for (const label of [
    "Detailed faculty cohort performance",
    "Weekly cohort progress",
    "Mentee performance & quality matrix",
    "Inspect profile",
  ]) assert.ok(dashboard.includes(label), `missing faculty detail: ${label}`);
  assert.ok(analytics.includes("mentee_detailed_matrix"));
  assert.ok(analytics.includes("weekly_cohort_progress"));
  assert.ok(facultyApi.includes("hours_logged"));
  assert.ok(facultyApi.includes("latest_griffin_score"));
});


test("student dashboard exposes the five weighted performance KPIs and evidence captions", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const label of [
    "OVERALL PERFORMANCE INDEX",
    "SKILL SCORE (25%)",
    "PROFILE & ACADEMICS (20%)",
    "INTERNSHIP EXECUTION (35%)",
    "EXPERIENCE & PORTFOLIO (20%)",
  ]) {
    assert.ok(dashboard.includes(label), `missing student performance KPI: ${label}`);
  }
  assert.ok(dashboard.includes("/analytics/performance/me"));
  assert.ok(dashboard.includes("/analytics/performance/collective"));
  assert.match(dashboard, /top_job_match_average/);
  assert.match(dashboard, /approved_logs/);
  assert.match(dashboard, /IndividualPerformanceChart/);
  assert.match(dashboard, /CollectivePerformanceSection/);
  assert.match(dashboard, /Where You Stand vs\\. All Students/);
  assert.doesNotMatch(dashboard, /illustrative 40-hour weekly reference|40h reference/);
});

test("individual and collective performance charts expose cohort trajectory and distribution views", async () => {
  const [individual, collective] = await Promise.all([
    read("../src/views/dashboards/modern/IndividualPerformanceChart.tsx"),
    read("../src/views/dashboards/modern/CollectivePerformanceSection.tsx"),
  ]);
  assert.match(individual, /<ComposedChart data=\{points\}/);
  assert.match(individual, /dataKey="overall_index"/);
  assert.match(individual, /dataKey="cohort_avg_index"/);
  assert.match(individual, /Four-pillar benchmark comparison/);
  assert.match(individual, /Fastest way to raise your score/);
  assert.match(collective, /<AreaChart data=\{data\.collective_weekly_trend\}/);
  assert.match(collective, /<BarChart data=\{data\.score_distribution_histogram\}/);
  assert.match(collective, /<Scatter data=\{data\.pillar_scatter_correlation\}/);
});

test("faculty comparison chart opens the selected mentee dossier and matrix offers review action", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.ok(dashboard.includes("Student performance comparison"));
  assert.ok(dashboard.includes('dataKey="hours_pct"'));
  assert.ok(dashboard.includes('dataKey="latest_griffin_score"'));
  assert.ok(dashboard.includes("facultyComparisonRows[index]"));
  assert.ok(dashboard.includes("setSelectedMenteeId(selected.student_id)"));
  assert.ok(dashboard.includes("Write review"));
  assert.ok(dashboard.includes("Pending faculty reviews"));
});
