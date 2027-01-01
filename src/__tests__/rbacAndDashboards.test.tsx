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
  "role-specific-action-queues",
] as const;


export const detailedDashboardContracts = {
  student: [
    "Weekly hours & log sign-off quality",
    "View weekly log breakdown",
    "Report quality & academic growth",
    "Five-pillar quality scorecard",
  ],
  faculty: [
    "Detailed faculty cohort performance",
    "Weekly cohort progress",
    "Mentee performance & quality matrix",
    "Inspect profile",
  ],
  evidenceRules: [
    "work-log hours derive from hours_worked",
    "weekly targets remain unavailable when no target is persisted",
    "cohort benchmarks require tenant-scoped observations",
    "students are scoped to active faculty mentorship assignments",
  ],
  rubrics: [
    "My Evaluation Rubrics & Grading Criteria",
    "Mentee Rubrics Overview & Criterion Matrix",
    "/student/rubrics/me",
    "/faculty/rubrics/mentees",
    "Version comparison",
    "pending_evaluation",
    "Blind reviewer identity is never serialized",
  ],
} as const;
