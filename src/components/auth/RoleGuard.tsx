import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";

export function RoleGuard({ children, allowed }: { children: ReactNode; allowed: string[] }) {
  const { account, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <div role="status" className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">Checking access…</div>;
  if (!account) return <Navigate to="/auth/auth2/login" replace />;
  const roles = new Set(account.roles.map((role) => role.toUpperCase()));
  const studentOnly = roles.has("STUDENT") && !["FACULTY", "FACULTY_MENTOR", "INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"].some((role) => roles.has(role));
  const restrictedPath = /^\\/(faculty|institution|blind-assessments|assessment-rubrics|audit-events)(\\/|$)/.test(location.pathname);
  if (studentOnly && restrictedPath) return <Navigate to="/student/profile" replace />;
  if (!allowed.some((role) => roles.has(role.toUpperCase()))) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}
