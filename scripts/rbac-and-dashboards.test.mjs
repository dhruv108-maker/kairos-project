import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("role dashboards expose the current four-pillar scorecard and live trajectory charts", async () => {
  const [dashboard, individual, collective] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../src/views/dashboards/modern/IndividualPerformanceChart.tsx"),
    read("../src/views/dashboards/modern/CollectivePerformanceSection.tsx"),
  ]);
  for (const label of [
    "SKILL SCORE (25%)",
    "PROFILE & ACADEMICS (20%)",
    "INTERNSHIP EXECUTION (35%)",
    "EXPERIENCE & PORTFOLIO (20%)",
    "Student Performance Breakdown",
    "Report Quality & Weekly Internship Progress",
    "Top 5 Job Recommendations",
  ]) assert.ok(dashboard.includes(label), `missing dashboard section: ${label}`);
  assert.match(dashboard, /type Metric =/);
  assert.match(dashboard, /type ComprehensiveMetrics =/);
  assert.match(dashboard, /IndividualPerformanceChart/);
  assert.match(dashboard, /CollectivePerformanceSection/);
  assert.match(individual, /<ComposedChart data=\{points\}/);
  assert.match(individual, /dataKey="overall_index"/);
  assert.match(individual, /dataKey="cohort_avg_index"/);
  assert.match(collective, /<AreaChart data=\{data\.collective_weekly_trend\}/);
  assert.match(collective, /<BarChart data=\{data\.score_distribution_histogram\}/);
});test("performance chart components expose live student and cohort series", async () => {
  const [individual, collective] = await Promise.all([
    read("../src/views/dashboards/modern/IndividualPerformanceChart.tsx"),
    read("../src/views/dashboards/modern/CollectivePerformanceSection.tsx"),
  ]);
  assert.match(individual, /dataKey="overall_index"/);
  assert.match(individual, /dataKey="cohort_avg_index"/);
  assert.match(individual, /<ComposedChart data=\{points\}/);
  assert.match(collective, /collective_weekly_trend/);
  assert.match(collective, /score_distribution_histogram/);
  assert.match(collective, /pillar_scatter_correlation/);
});test("pipeline uses interactive vertical bars with rounded top corners", async () => {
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

test("student loader only calls student-scoped resources", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  const loadStart = dashboard.indexOf("const load=");
  const studentStart = dashboard.indexOf("if(isStudent){", loadStart);
  const facultyStart = dashboard.indexOf("} else if(isFaculty) {", studentStart);
  assert.ok(loadStart >= 0 && studentStart > loadStart && facultyStart > studentStart);
  const studentLoader = dashboard.slice(studentStart, facultyStart);
  for (const path of [
    "/modules/applications/tracker/me",
    "/reports/me",
    "/modules/internships/work-logs/me",
    "/modules/internships/placements/me",
    "/academic-results/me",
    "/internship-feedback/participations",
    "/student/external-applications",
    "/student/comprehensive-dashboard",
  ]) assert.ok(studentLoader.includes(path), `missing student-scoped request: ${path}`);
  assert.doesNotMatch(studentLoader, /\/faculty\//);
  assert.doesNotMatch(studentLoader, /audit-events/);
});test("student, faculty and admin entry points use the shared dashboard with distinct roles", async () => {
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


test("student dashboard displays comprehensive pillars, report progress and ranked jobs", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  const analytics = await read("../backend/app/services/performance_model.py");
  for (const label of [
    "Student Performance Breakdown",
    "Report Quality & Weekly Internship Progress",
    "Top 5 Job Recommendations",
    "External Applications & Due Reminders",
    "OVERALL PERFORMANCE",
    "Report Quality & Weekly Internship Progress",
  ]) assert.ok(dashboard.includes(label), `missing live student section: ${label}`);
  assert.match(dashboard, /\/student\/comprehensive-dashboard/);
  assert.match(dashboard, /setJobRecommendations/);
  assert.match(dashboard, /jobRecommendations\.slice\(0,5\)/);
  assert.match(analytics, /weekly_performance_timeline/);
});

test("faculty dashboard exposes assigned cohort risk, performance and mentee supervision", async () => {
  const [dashboard, analytics, facultyApi] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../backend/app/services/ds_insights.py"),
    read("../backend/app/api/faculty_dashboard.py"),
  ]);
  for (const label of [
    "Mentee risk matrix",
    "Log consistency vs Griffin",
    "Assigned mentees supervision",
    "Assigned mentee cohort performance",
  ]) assert.ok(dashboard.includes(label), `missing faculty supervision section: ${label}`);
  assert.match(dashboard, /\/faculty\/comprehensive-dashboard/);
  assert.ok(analytics.includes("risk_matrix"));
  assert.ok(analytics.includes("mentee_detailed_matrix"));
  assert.ok(facultyApi.includes("hours_logged"));
});


test("student dashboard exposes four weighted pillar KPIs and a comprehensive score contract", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const label of [
    "SKILL SCORE (25%)",
    "PROFILE & ACADEMICS (20%)",
    "INTERNSHIP EXECUTION (35%)",
    "EXPERIENCE & PORTFOLIO (20%)",
  ]) assert.ok(dashboard.includes(label), `missing weighted pillar: ${label}`);
  assert.match(dashboard, /\/student\/comprehensive-dashboard/);
  assert.match(dashboard, /overall_performance_score/);
  assert.match(dashboard, /logged_hours/);
  assert.match(dashboard, /approved_logs/);
  assert.match(dashboard, /IndividualPerformanceChart/);
  assert.match(dashboard, /CollectivePerformanceSection/);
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

test("faculty mentee performance chart opens the selected student dossier", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /collective_mentees_graph/);
  assert.match(dashboard, /onClick=\{event=>\{/);
  assert.match(dashboard, /setSelectedMenteeId\(row\.student_id\)/);
  assert.match(dashboard, /StudentProfilePopupModal/);
  assert.match(dashboard, /onOpenWorkspace/);
});
