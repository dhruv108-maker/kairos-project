import { Bell, ChevronRight } from "lucide-react";
import { useLocation } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";

const routeTitles: Record<string, string> = {
  "/": "Overview",
  "/dashboards/modern": "Overview",
  "/overview": "Overview",
  "/griffin": "Griffin",
  "/jobs": "Jobs Hub",
  "/internships/during": "Internship Workspace",
  "/settings": "Settings",
  "/student/profile": "Student Profile",
  "/pages/user-profile": "My Profile",
  "/apps/notes": "Notes",
  "/apps/tickets": "Support Tickets",
  "/apps/blog/post": "Blog",
};

export default function Topbar() {
  const location = useLocation();
  const { account } = useAuth();
  const title = routeTitles[location.pathname] ?? (
    location.pathname.startsWith("/jobs/") ? "Jobs Hub" :
    location.pathname.startsWith("/apps/blog/") ? "Blog" :
    location.pathname.startsWith("/apps/tickets/") ? "Support Tickets" :
    "Kairos workspace"
  );
  const initials = (account?.full_name || "Dhruv Verma")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "DV";

  return (
    <header className="sticky top-0 z-20 mb-6 px-1 pt-1">
      <nav aria-label="Workspace header" className="mx-auto flex min-h-14 items-center justify-between gap-4 rounded-full border border-white/10 bg-white/[0.05] px-5 py-2.5 text-white shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-[20px]">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="shrink-0 text-white/45">Kairos</span>
          <ChevronRight className="size-3.5 shrink-0 text-white/30" aria-hidden="true" />
          <span aria-current="page" className="truncate font-medium text-white">{title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <button type="button" aria-label="Notifications" className="relative flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 transition hover:bg-white/10 hover:text-white">
            <Bell className="size-4" />
            <span aria-hidden="true" className="absolute right-2 top-2 size-1.5 rounded-full bg-[#34D399] shadow-[0_0_10px_rgba(52,211,153,.9)]" />
          </button>
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] py-1 pl-1 pr-3">
            <span className="flex size-8 items-center justify-center rounded-full border border-white/10 bg-white/10 text-[11px] font-semibold text-white">{initials}</span>
            <span className="hidden max-w-32 truncate text-xs font-medium text-white/80 sm:block">{account?.full_name || "Dhruv Verma"}</span>
          </div>
        </div>
      </nav>
    </header>
  );
}
