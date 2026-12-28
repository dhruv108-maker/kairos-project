import { useMemo, useState } from "react";
import { Bell, Search, ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/context/auth/AuthContext";
const routeTitles:Record<string,string[]>={"/student/profile":["Account","Student Profile"],"/overview":["Workspace","Overview"],"/":["Workspace","Overview"],"/griffin/core":["Intelligence","Griffin AI"],"/jobs":["Workspace","Jobs Hub"],"/settings":["Account","Settings"],"/internships/during":["Workspace","Internship Workspace"]};
export default function Topbar(){
 const location=useLocation();const{account}=useAuth();const[query,setQuery]=useState("");
 const segments=routeTitles[location.pathname]??["Workspace","Kairos"];
 const initials=useMemo(()=>(account?.full_name||"Student").trim().split(/\s+/).slice(0,2).map(p=>p[0]?.toUpperCase()).join("")||"ST",[account?.full_name]);
 return <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
 <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500"><Link to="/overview" className="shrink-0 hover:text-slate-900">Kairos</Link><ChevronRight className="size-3 shrink-0 text-slate-300"/><span className="shrink-0">{segments[0]}</span><ChevronRight className="size-3 shrink-0 text-slate-300"/><span className="truncate font-medium text-slate-900">{segments[1]}</span></nav>
 <div className="flex shrink-0 items-center gap-2"><label className="hidden h-8 w-64 items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 text-slate-500 md:flex"><Search className="size-3.5 shrink-0"/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search Kairos" placeholder="Search workspace" className="min-w-0 flex-1 bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-500"/><kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500">⌘K</kbd></label><button type="button" aria-label="Notifications" className="flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Bell className="size-4"/></button><Link to="/pages/user-profile" aria-label="Open account profile" className="flex size-8 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-semibold text-white">{initials}</Link></div>
 </header>;
}
