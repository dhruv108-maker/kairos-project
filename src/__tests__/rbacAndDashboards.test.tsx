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
] as const;

test("three-plane liquid glass tokens and reusable dashboard primitives are present", async () => {
  const [styles, primitives, dashboard] = await Promise.all([
    read("../styles/liquidGlass.css"),
    read("../components/ui/LiquidGlass.tsx"),
    read("../views/dashboards/modern/RoleKpiDashboard.tsx"),
  ]);
  assert.match(styles, /--kairos-glass-card: rgba\(255,255,255,\.42\)/);
  assert.match(styles, /backdrop-filter: blur\(32px\) saturate\(165%\)/);
  assert.match(styles, /corner-shape: squircle/);
  assert.match(primitives, /export function LiquidGlassCard/);
  assert.match(primitives, /export function LiquidGlassHighlight/);
  assert.match(dashboard, /kairos-glass-canvas/);
  assert.match(dashboard, /liquid-glass-recessed/);
});

test("student action queue does not link to faculty dashboard", async () => {
  const dashboard = await read("../views/dashboards/modern/RoleKpiDashboard.tsx");
  const studentQueueStart = dashboard.indexOf("const queue:QueueItem[]=isStudent?");
  const facultyQueueStart = dashboard.indexOf("]:isFaculty?", studentQueueStart);
  assert.ok(studentQueueStart >= 0 && facultyQueueStart > studentQueueStart);
  assert.doesNotMatch(dashboard.slice(studentQueueStart, facultyQueueStart), /\/faculty\//);
  assert.match(dashboard, /to:isFaculty\?"\/internships\/feedback":isStudent\?"\/internships\/feedback"/);
});
