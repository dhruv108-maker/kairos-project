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
  "student-blocked-from-faculty-and-blind-qa-routes",
  "student-route-denial-before-child-effects",
  "three-plane-liquid-glass",
  "external-applications-and-reminders",
] as const;
