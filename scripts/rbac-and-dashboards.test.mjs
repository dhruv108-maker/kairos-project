const assert = await import("node:assert/strict").then(module => module.default);
const { readFile } = await import("node:fs/promises");
const { default: test } = await import("node:test");

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("dashboard exposes five role-specific KPI strips", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  const student = ["PROFILE READINESS", "ACTIVE APPLICATIONS", "LOGGED HOURS", "WEEKLY REVIEWS", "GRIFFIN SCORE"];
  const faculty = ["ASSIGNED MENTEES", "ACTIVE INTERNSHIPS", "PENDING REVIEWS", "SUBMITTED REPORTS", "COHORT GRIFFIN AVG"];
  const admin = ["TOTAL STUDENTS", "ACTIVE INTERNSHIPS", "PENDING MENTORSHIPS", "GRIFFIN EVALUATIONS", "BLIND QA PASS RATE"];
  for (const label of [...student, ...faculty, ...admin]) assert.ok(dashboard.includes(label), `missing KPI: ${label}`);
  assert.match(dashboard, /grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5/);
  assert.match(dashboard, /visibleKpis/);
});

test("dashboard contains timeframe controls and smooth dual-curve Recharts chart", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const option of ['"30 days"', '"6 months"', '"12 months"']) assert.ok(dashboard.includes(option));
  assert.match(dashboard, /<AreaChart/);
  assert.match(dashboard, /<Area type="monotone" dataKey="primary"/);
  assert.match(dashboard, /<Area type="monotone" dataKey="secondary"/);
  assert.match(dashboard, /const AMBER = "#D97706"/);
  assert.match(dashboard, /const CORAL = "#E11D48"/);
  assert.match(dashboard, /<Tooltip content={<GlassTooltip\/>}/);
});

test("pipeline chart has interactive stage filtering and the requested rounded bar geometry", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /<BarChart data=/);
  assert.match(dashboard, /onClick=\{state=>\{const label=state\?\.activeLabel/);
  assert.match(dashboard, /radius=\{\[8,8,0,0\]\}/);
  assert.match(dashboard, /setStageFilter/);
});

test("Personalize view controls persist widget and KPI visibility", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /Personalize view/);
  assert.match(dashboard, /localStorage\.setItem\("kairos\.dashboard\.widgets\.v3"/);
  assert.match(dashboard, /localStorage\.setItem\("kairos\.dashboard\.kpis\.v1"/);
  assert.match(dashboard, /aria-expanded=\{personalize\}/);
  assert.match(dashboard, /Refresh dashboard/);
});

test("student sidebar whitelist contains no faculty, Blind QA, or audit destinations", async () => {
  const sidebar = await read("../src/components/Sidebar.tsx");
  const section = sidebar.slice(sidebar.indexOf('{ heading: "STUDENT"'), sidebar.indexOf('{ heading: "FACULTY"'));
  assert.match(section, /Internship Hub/);
  assert.match(section, /My Participation & Logs/);
  assert.match(section, /Reports & Griffin/);
  assert.match(section, /Profile & Resume/);
  assert.doesNotMatch(section, /Faculty|Blind QA|Audit Trail|Admin Console|Opportunity Publishing/);
  assert.match(sidebar, /allowedRoles:faculty/);
  assert.match(sidebar, /allowedRoles:admins/);
});

test("faculty, institution admin and student routes are protected before page components mount", async () => {
  const [router, guard, facultyApi] = await Promise.all([
    read("../src/routes/Router.tsx"),
    read("../src/components/auth/RoleGuard.tsx"),
    read("../src/../backend/app/api/faculty_dashboard.py").catch(() => ""),
  ]);
  assert.match(router, /path: '\/faculty\/dashboard'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/faculty\/progress'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/faculty\/blind-assessments'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/institution\/dashboard'.*RoleGuardBoundary/);
  assert.match(router, /path: '\/student\/profile'.*RoleGuardBoundary/);
  assert.match(guard, /Navigate to="\/" replace/);
  assert.match(facultyApi, /roles\.intersection\(\{"FACULTY", "FACULTY_MENTOR"\}\)/);
});

test("admin performance overview is a dedicated route and shares the new dashboard", async () => {
  const [admin, router] = await Promise.all([
    read("../src/views/institution/PerformanceOverviewPage.tsx"),
    read("../src/routes/Router.tsx"),
  ]);
  assert.match(admin, /RoleKpiDashboard role="admin"/);
  assert.match(router, /PerformanceOverviewPage/);
  assert.match(router, /path: '\/institution\/operations'/);
});

test("student dashboard data branch contains no faculty or audit API requests", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  const start = dashboard.indexOf("if(isStudent){");
  const end = dashboard.indexOf("} else if(isFaculty) {", start);
  assert.ok(start >= 0 && end > start);
  const studentBranch = dashboard.slice(start, end);
  assert.doesNotMatch(studentBranch, /\/faculty\//);
  assert.doesNotMatch(studentBranch, /audit-events/);
});
