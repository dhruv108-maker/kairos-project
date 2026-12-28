import { useEffect, useState } from "react";
import { Bell, ChevronRight, Moon, Sun } from "lucide-react";
import { useLocation } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";

const routeTitles: Record<string, string> = {
  "/": "Overview", "/dashboards/modern": "Overview", "/overview": "Overview",
  "/griffin": "Griffin", "/griffin/core": "Griffin", "/jobs": "Jobs Hub",
  "/internships/during": "Internship Workspace", "/settings": "Settings",
  "/student/profile": "Student Profile", "/pages/user-profile": "My Profile",
  "/apps/notes": "Notes", "/apps/tickets": "Support Tickets", "/apps/blog/post": "Blog",
};

export default function Topbar() {
  const location = useLocation();
  const { account } = useAuth();
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  const title = routeTitles[location.pathname] ?? (location.pathname.startsWith("/jobs/") ? "Jobs Hub" : "Kairos workspace");
  const initials = (account?.full_name || "Dhruv Verma").trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "DV";

  return (
    <header className="sticky top-0 z-20 mb-6 border-b border-zinc-200/60 px-1 pb-4 pt-1">
      <nav aria-label="Workspace header" className="kairos-topbar mx-auto flex min-h-14 items-center justify-between gap-4 rounded-full border border-white/90 bg-white/75 px-5 py-2.5 text-zinc-800 shadow-xs backdrop-blur-[20px]">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="shrink-0 text-zinc-400">Kairos</span>
          <ChevronRight className="size-3.5 shrink-0 text-zinc-300" aria-hidden="true" />
          <span aria-current="page" className="truncate font-semibold text-zinc-900">{title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button type="button" onClick={() => setDark(value => !value)} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} className="flex size-9 items-center justify-center rounded-full border border-zinc-200/70 bg-white/70 text-zinc-500 transition hover:bg-white hover:text-zinc-900">
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button type="button" aria-label="Notifications" className="relative flex size-9 items-center justify-center rounded-full border border-zinc-200/70 bg-white/70 text-zinc-600 transition hover:bg-white hover:text-zinc-900">
            <Bell className="size-4" />
            <span aria-hidden="true" className="absolute right-2 top-2 size-1.5 rounded-full bg-[#34D399]" />
          </button>
          <div className="flex items-center gap-2 rounded-full border border-zinc-200/70 bg-white/80 py-1 pl-1 pr-3">
            <span className="flex size-8 items-center justify-center rounded-full border border-zinc-200 bg-zinc-900 text-[11px] font-semibold text-white">{initials}</span>
            <span className="hidden max-w-32 truncate text-xs font-medium text-zinc-700 sm:block">{account?.full_name || "Dhruv Verma"}</span>
          </div>
        </div>
      </nav>
    </header>
  );
}
