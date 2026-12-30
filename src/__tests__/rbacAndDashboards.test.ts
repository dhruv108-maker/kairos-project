import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

export const dashboardRbacContracts = {
  studentKpis: ["PROFILE READINESS", "ACTIVE APPLICATIONS", "LOGGED HOURS", "WEEKLY REVIEWS", "GRIFFIN SCORE"],
  facultyKpis: ["ASSIGNED MENTEES", "ACTIVE INTERNSHIPS", "PENDING REVIEWS", "SUBMITTED REPORTS", "COHORT GRIFFIN AVG"],
  adminKpis: ["TOTAL STUDENTS", "ACTIVE INTERNSHIPS", "PENDING MENTORSHIPS", "GRIFFIN EVALUATIONS", "BLIND QA PASS RATE"],
  periods: ["30 days", "6 months", "12 months"],
} as const;

export const dashboardRbacChecks = [
  "five-column-kpi-strip",
  "monotone-dual-area-chart",
  "rounded-clickable-pipeline-bars",
  "persisted-personalization",
  "student-navigation-allowlist",
  "faculty-and-admin-route-guards",
  "student-api-isolation",
  "three-plane-liquid-glass",
] as const;

test("role dashboards retain five role-specific KPI strips", async () => {
  const dashboard = await read("../views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const label of [...dashboardRbacContracts.studentKpis, ...dashboardRbacContracts.facultyKpis, ...dashboardRbacContracts.adminKpis]) {
    assert.ok(dashboard.includes(label), `missing KPI: ${label}`);
  }
  assert.match(dashboard, /grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5/);
  assert.match(dashboard, /kpiVisibility/);
});

test("dashboard retains smooth dual curves, range controls and gradient fills", async () => {
  const dashboard = await read("../views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const period of dashboardRbacContracts.periods) assert.ok(dashboard.includes(`"${period}"`));
  assert.match(dashboard, /<Area type="monotone" dataKey="primary"/);
  assert.match(dashboard, /<Area type="monotone" dataKey="secondary"/);
  assert.match(dashboard, /kairosAmberFill/);
  assert.match(dashboard, /kairosCoralFill/);
  assert.match(dashboard, /<Tooltip content={<GlassTooltip\/>}/);
});

test("pipeline remains interactive with rounded vertical bars", async () => {
  const dashboard = await read("../views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /<BarChart data=/);
  assert.match(dashboard, /setStageFilter/);
  assert.match(dashboard, /radius=\{\[8,8,0,0\]\}/);
});

test("personalization persists and refresh remains available", async () => {
  const dashboard = await read("../views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /Personalize view/);
  assert.match(dashboard, /kairos\.dashboard\.widgets\.v3/);
  assert.match(dashboard, /kairos\.dashboard\.kpis\.v1/);
  assert.match(dashboard, /aria-label="Refresh dashboard"/);
});

test("three-plane liquid glass tokens and reusable primitives are present", async () => {
  const [styles, primitives, dashboard, globals] = await Promise.all([
    read("../styles/liquidGlass.css"),
    read("../components/ui/LiquidGlass.tsx"),
    read("../views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../css/globals.css"),
  ]);
  assert.match(styles, /--kairos-glass-card: rgba\(255,255,255,\.42\)/);
  assert.match(styles, /--kairos-glass-highlight: rgba\(255,255,255,\.68\)/);
  assert.match(styles, /backdrop-filter: blur\(32px\) saturate\(165%\)/);
  assert.match(styles, /corner-shape: squircle/);
  assert.match(primitives, /export function LiquidGlassCard/);
  assert.match(primitives, /export function LiquidGlassHighlight/);
  assert.match(dashboard, /kairos-glass-canvas/);
  assert.match(dashboard, /liquid-glass-recessed/);
  assert.match(globals, /\.\.\/styles\/liquidGlass\.css/);
});

test("student queue and API branch do not expose faculty or audit routes", async () => {
  const dashboard = await read("../views/dashboards/modern/RoleKpiDashboard.tsx");
  const studentQueueStart = dashboard.indexOf("const queue:QueueItem[]=isStudent?");
  const facultyQueueStart = dashboard.indexOf("]:isFaculty?", studentQueueStart);
  const studentApiStart = dashboard.indexOf("if(isStudent){");
  const facultyApiStart = dashboard.indexOf("} else if(isFaculty) {", studentApiStart);
  assert.ok(studentQueueStart >= 0 && facultyQueueStart > studentQueueStart);
  assert.ok(studentApiStart >= 0 && facultyApiStart > studentApiStart);
  assert.doesNotMatch(dashboard.slice(studentQueueStart, facultyQueueStart), /\/faculty\//);
  assert.doesNotMatch(dashboard.slice(studentApiStart, facultyApiStart), /\/faculty\//);
  assert.doesNotMatch(dashboard.slice(studentApiStart, facultyApiStart), /audit-events/);
  assert.match(dashboard, /to:isFaculty\?"\/internships\/feedback":isStudent\?"\/internships\/feedback"/);
});

test("faculty and performance pages keep role-specific dashboard entry points", async () => {
  const [faculty, performance, modern] = await Promise.all([
    read("../views/faculty/FacultyDashboardPage.tsx"),
    read("../views/institution/PerformanceOverviewPage.tsx"),
    read("../views/dashboards/modern/index.tsx"),
  ]);
  assert.match(faculty, /RoleKpiDashboard role="faculty"/);
  assert.match(performance, /RoleKpiDashboard role="admin"/);
  assert.match(modern, /role === "student" \|\| role === "faculty"/);
});
