import { useMemo, useState } from "react";
import { Bell, Search, Sparkles, Sun, Moon } from "lucide-react";
import { Link, useLocation } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";

const routeTitles: Record<string, string> = {
  "/": "Overview", "/dashboards/modern": "Overview", "/overview": "Overview",
  "/griffin": "Griffin AI Hub", "/griffin/core": "Griffin AI Hub", "/jobs": "Jobs Hub",
  "/internships/during": "Internship Workspace", "/settings": "Settings",
  "/student/profile": "Student Profile", "/aadhaar-verification": "Aadhaar Verification",
  "/pages/user-profile": "My Profile", "/apps/notes": "Notes", "/apps/tickets": "Support Tickets", "/apps/blog/post": "Blog"
};

export default function Topbar() {
  const location = useLocation();
  const { account } = useAuth();
  const [search, setSearch] = useState("");
  const title = routeTitles[location.pathname] ?? (location.pathname.startsWith("/jobs/") ? "Jobs Hub" : "Kairos workspace");
  const initials = useMemo(() => (account?.full_name || "Dhruv Verma").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "DV", [account?.full_name]);
  return (
    <header className="kairos-topbar-wrap sticky top-0 z-20 mb-5 px-0 pb-2 pt-0">
      <nav aria-label="Workspace header" className="kairos-topbar mx-auto flex min-h-14 items-center gap-3 rounded-full border border-[#E2E8F5] bg-white px-3 py-1.5 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.2)]">
        <label className="flex h-11 min-w-0 flex-1 max-w-xl items-center gap-2.5 rounded-full border border-[#E2E8F5] bg-white px-4 text-slate-400">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <input value={search} onChange={event => setSearch(event.target.value)} aria-label="Search internships, applications, or reports" placeholder="Search internships, applications, or reports..." className="h-full w-full min-w-0 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-slate-400" />
        </label>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <div className="flex h-11 items-center gap-1 rounded-full border border-[#E2E8F5] bg-white p-1" aria-label="Light theme active">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#F4F6FC] text-[#6338F8]"><Sun className="size-4" /></span>
            <span className="flex size-8 items-center justify-center rounded-full text-slate-300"><Moon className="size-4" /></span>
          </div>
          <button type="button" aria-label="Notifications" className="relative flex size-11 items-center justify-center rounded-full border border-[#E2E8F5] bg-white text-slate-500 transition hover:bg-[#F4F6FC] hover:text-zinc-900">
            <Bell className="size-[18px]" /><span aria-hidden="true" className="absolute right-[11px] top-[10px] size-1.5 rounded-full bg-rose-500" />
          </button>
          <Link to="/griffin/core" aria-label="Open Griffin AI Hub" className="flex size-11 items-center justify-center rounded-full bg-[#6338F8] text-white shadow-[0_6px_16px_rgba(99,56,248,0.24)] transition hover:bg-[#5227E5]"><Sparkles className="size-[18px]" /></Link>
          <Link to="/pages/user-profile" className="flex size-11 items-center justify-center rounded-full border border-[#E2E8F5] bg-white text-xs font-semibold text-zinc-700" aria-label={account?.full_name || "User profile"}>{initials}</Link>
        </div>
      </nav>
      <div className="sr-only" aria-live="polite">{title}</div>
    </header>
  );
}
