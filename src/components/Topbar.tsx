import { useState, type CSSProperties } from "react";
import { Bell, Search } from "lucide-react";
import { Link, useLocation } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";
import ProfileAvatar from "@/components/ProfileAvatar";

const routeTitles: Record<string, [string, string]> = {
  "/student/profile": ["Account", "Student Profile"],
  "/overview": ["Workspace", "Overview"],
  "/": ["Workspace", "Overview"],
  "/griffin/core": ["Intelligence", "Griffin AI"],
  "/jobs": ["Workspace", "Jobs Hub"],
  "/settings": ["Account", "Settings"],
  "/internships/during": ["Workspace", "Internship Workspace"],
};

export default function Topbar() {
  const location = useLocation();
  const { account } = useAuth();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const segments = routeTitles[location.pathname] ?? ["Workspace", "Kairos"];

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-3 px-1 sm:px-2 animate-fade-up" style={{ "--stagger": 0 } as CSSProperties}>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[13px] text-slate-700">
        <span>{segments[0]}</span>
        <span aria-hidden="true" className="text-slate-400">/</span>
        <span className="truncate font-semibold text-slate-950">{segments[1]}</span>
      </nav>
      <div className="flex shrink-0 items-center gap-2">
        <label className="hidden h-9 w-56 items-center gap-2 rounded-full border border-white/70 bg-white/55 px-3 text-slate-700 shadow-sm backdrop-blur-xl md:flex">
          <Search className="size-3.5 shrink-0" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} aria-label="Search workspace" placeholder="Search workspace" className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-600" />
          <kbd className="rounded-md border border-white/70 bg-white/60 px-1.5 py-0.5 text-[10px] text-slate-600">{focused ? "⌘K" : "⌘K"}</kbd>
        </label>
        <div className="relative">
          <button type="button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen(value => !value)} className="flex size-9 items-center justify-center rounded-full border border-white/70 bg-white/55 text-slate-800 shadow-sm backdrop-blur-xl transition hover:bg-white/80">
            <Bell className="size-4" />
          </button>
          {notificationsOpen && <div role="status" className="absolute right-0 top-11 z-50 w-56 rounded-2xl border border-white/80 bg-white/90 p-3 text-xs text-slate-700 shadow-xl backdrop-blur-2xl">You're all caught up.</div>}
        </div>
        <Link to="/student/profile" aria-label="Open account profile" className="block size-9 overflow-hidden rounded-full border border-white/70 shadow-sm">
          <ProfileAvatar name={account?.full_name} className="size-9" textClassName="text-[11px]" />
        </Link>
      </div>
    </header>
  );
}
