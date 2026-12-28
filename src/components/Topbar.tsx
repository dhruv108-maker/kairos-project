import { useMemo, useState } from "react";
import { Bell, Search, ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router";
import { useAuth } from "@/context/auth/AuthContext";

const routeTitles:Record<string,string[]>={"/student/profile":["Account","Student Profile"],"/overview":["Workspace","Overview"],"/":["Workspace","Overview"],"/griffin/core":["Intelligence","Griffin AI"],"/jobs":["Workspace","Jobs Hub"],"/settings":["Account","Settings"],"/internships/during":["Workspace","Internship Workspace"]};

export default function Topbar(){
  const location=useLocation();const{account}=useAuth();const[query,setQuery]=useState("");
  const segments=routeTitles[location.pathname]??["Workspace","Kairos"];
  const initials=useMemo(()=>(account?.full_name||"Student").trim().split(/\s+/).slice(0,2).map(p=>p[0]?.toUpperCase()).join("")||"ST",[account?.full_name]);
  return <header className="sticky top-3 z-30 mx-1 flex h-14 items-center justify-between gap-4 rounded-2xl border border-white/70 bg-white/80 px-4 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.12)] backdrop-blur-[20px] animate-fade-in-up delay-75 sm:mx-0 sm:px-5">
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600"><Link to="/overview" className="shrink-0 hover:text-slate-900">Kairos</Link><ChevronRight className="size-3 shrink-0 text-slate-400"/><span className="shrink-0">{segments[0]}</span><ChevronRight className="size-3 shrink-0 text-slate-400"/><span className="truncate font-semibold text-slate-900">{segments[1]}</span></nav>
    <div className="flex shrink-0 items-center gap-2">
      <label className="hidden h-8 w-64 items-center gap-2 rounded-lg border border-slate-200/80 bg-white/70 px-3 text-slate-600 md:flex"><Search className="size-3.5 shrink-0"/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search Kairos" placeholder="Search workspace" className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-500"/><kbd className="rounded border border-slate-200 bg-white/80 px-1.5 py-0.5 text-[10px] text-slate-600">⌘K</kbd></label>
      <button type="button" aria-label="Notifications" className="flex size-8 items-center justify-center rounded-lg border border-slate-200/80 bg-white/70 text-slate-700 hover:bg-white"><Bell className="size-4"/></button>
      <Link to="/pages/user-profile" aria-label="Open account profile" className="flex size-8 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-semibold text-white">{initials}</Link>
    </div>
  </header>;
}
