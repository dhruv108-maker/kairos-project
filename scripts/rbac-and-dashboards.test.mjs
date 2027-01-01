import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("role dashboards expose four-pillar scorecard and live trajectory charts", async () => {
  const [dashboard, individual, collective] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../src/views/dashboards/modern/IndividualPerformanceChart.tsx"),
    read("../src/views/dashboards/modern/CollectivePerformanceSection.tsx"),
  ]);
  for (const label of ["SKILL SCORE (25%)","PROFILE & ACADEMICS (20%)","INTERNSHIP EXECUTION (35%)","EXPERIENCE & PORTFOLIO (20%)","Student Performance Breakdown","Report Quality & Weekly Internship Progress","Top 5 Job Recommendations"]) {
    assert.ok(dashboard.includes(label), `missing dashboard section: ${label}`);
  }
  assert.match(dashboard, /type Metric =/);
  assert.match(dashboard, /type ComprehensiveMetrics =/);
  assert.match(dashboard, /IndividualPerformanceChart/);
  assert.match(dashboard, /CollectivePerformanceSection/);
  assert.match(individual, /<ComposedChart data=\{points\}/);
  assert.match(individual, /dataKey="overall_index"/);
  assert.match(individual, /dataKey="cohort_avg_index"/);
  assert.match(collective, /collective_weekly_trend/);
  assert.match(collective, /score_distribution_histogram/);
});
test("individual and collective chart components expose live score series", async () => {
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
});
test("student loader only calls student-scoped resources", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  const loadStart = dashboard.indexOf("const load=");
  const studentStart = dashboard.indexOf("if(isStudent){", loadStart);
  const facultyStart = dashboard.indexOf("} else if(isFaculty) {", studentStart);
  assert.ok(loadStart >= 0 && studentStart > loadStart && facultyStart > studentStart);
  const studentLoader = dashboard.slice(studentStart, facultyStart);
  for (const path of ["/modules/applications/tracker/me","/reports/me","/modules/internships/work-logs/me","/modules/internships/placements/me","/academic-results/me","/internship-feedback/participations","/student/external-applications","/student/comprehensive-dashboard"]) {
    assert.ok(studentLoader.includes(path), `missing student-scoped request: ${path}`);
  }
  assert.doesNotMatch(studentLoader, /\/faculty\//);
  assert.doesNotMatch(studentLoader, /audit-events/);
});
test("student dashboard exposes comprehensive score, report progress and recommendations", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const label of ["Student Performance Breakdown","Report Quality & Weekly Internship Progress","Top 5 Job Recommendations","External Applications & Due Reminders","OVERALL PERFORMANCE"]) {
    assert.ok(dashboard.includes(label), `missing student section: ${label}`);
  }
  assert.match(dashboard, /\/student\/comprehensive-dashboard/);
  assert.match(dashboard, /setJobRecommendations/);
});
test("faculty dashboard exposes assigned cohort insight and mentee supervision", async () => {
  const [dashboard, analytics] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../backend/app/services/ds_insights.py"),
  ]);
  for (const label of ["Mentee risk matrix","Log consistency vs Griffin","Assigned mentees supervision","Assigned mentee cohort performance"]) {
    assert.ok(dashboard.includes(label), `missing faculty section: ${label}`);
  }
  assert.match(dashboard, /\/faculty\/comprehensive-dashboard/);
  assert.ok(analytics.includes("risk_matrix"));
  assert.ok(analytics.includes("mentee_detailed_matrix"));
});
test("student dashboard exposes four weighted performance pillars and their data contract", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  for (const label of ["SKILL SCORE (25%)","PROFILE & ACADEMICS (20%)","INTERNSHIP EXECUTION (35%)","EXPERIENCE & PORTFOLIO (20%)"]) {
    assert.ok(dashboard.includes(label), `missing KPI: ${label}`);
  }
  assert.match(dashboard, /\/student\/comprehensive-dashboard/);
  assert.match(dashboard, /overall_performance_score/);
  assert.match(dashboard, /logged_hours/);
  assert.match(dashboard, /approved_logs/);
});
test("faculty mentee performance opens the selected student dossier", async () => {
  const dashboard = await read("../src/views/dashboards/modern/RoleKpiDashboard.tsx");
  assert.match(dashboard, /collective_mentees_graph/);
  assert.match(dashboard, /setSelectedMenteeId\(row\.student_id\)/);
  assert.match(dashboard, /StudentProfilePopupModal/);
  assert.match(dashboard, /onOpenWorkspace/);
});


test("rubrics are compulsory and available on student, faculty, and mentee dossier dashboards", async () => {
  const [dashboard, card, modal, contracts] = await Promise.all([
    read("../src/views/dashboards/modern/RoleKpiDashboard.tsx"),
    read("../src/components/rubrics/StudentRubricsCard.tsx"),
    read("../src/views/faculty/StudentProfilePopupModal.tsx"),
    read("../src/__tests__/rbacAndDashboards.test.tsx"),
  ]);
  assert.match(dashboard, /\/student\/rubrics\/me/);
  assert.match(dashboard, /\/faculty\/rubrics\/mentees/);
  assert.match(dashboard, /<StudentRubricsCard mode="student"/);
  assert.match(dashboard, /<StudentRubricsCard mode="faculty"/);
  assert.match(card, /My Evaluation Rubrics & Grading Criteria/);
  assert.match(card, /Mentee Rubrics Overview & Criterion Matrix/);
  assert.match(card, /Version comparison/);
  assert.match(card, /pending_evaluation/);
  assert.match(modal, /StudentRubricsCard/);
  assert.match(contracts, /rubrics:/);
});
