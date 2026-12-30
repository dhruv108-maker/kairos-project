import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";

export function RoleGuard({ children, allowed }: { children: ReactNode; allowed: string[] }) {
  const { account, isLoading } = useAuth();
  if (isLoading) return <div role="status" className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">Checking access…</div>;
  if (!account) return <Navigate to="/auth/auth2/login" replace />;
  const roles = new Set(account.roles.map((role) => role.toUpperCase()));
  if (!allowed.some((role) => roles.has(role.toUpperCase()))) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}
