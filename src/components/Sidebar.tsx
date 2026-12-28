import { useState, type PropsWithChildren } from "react";
import { NavLink, Link, useNavigate } from "react-router";
import { Activity, BookOpen, BriefcaseBusiness, FileText, GraduationCap, House, LayoutDashboard, LogOut, Menu, Settings, ShieldCheck, Sparkles, Ticket, UserRound, X } from "lucide-react";
import { useAuth } from "@/context/auth/AuthContext";

type NavItem = { label: string; to: string; icon: typeof House; badge?: string };
const groups = [
  { heading: "WORKSPACE", items: [{label:"Overview",to:"/overview",icon:House},{label:"Jobs Hub",to:"/jobs",icon:BriefcaseBusiness},{label:"Internship Workspace",to:"/internships/during",icon:Activity}] },
  { heading: "INTELLIGENCE", items: [{label:"Griffin AI",to:"/griffin/core",icon:Sparkles}] },
  { heading: "ACCOUNT", items: [{label:"Student Profile",to:"/student/profile",icon:UserRound},{label:"Aadhaar KYC",to:"/student/profile#identity",icon:ShieldCheck,badge:"Pending"},{label:"Settings",to:"/settings",icon:Settings}] },
  { heading: "RESOURCES", items: [{label:"Academic Data",to:"/pages/tables",icon:LayoutDashboard},{label:"Notes",to:"/apps/notes",icon:BookOpen},{label:"Support Tickets",to:"/apps/tickets",icon:Ticket},{label:"Blog",to:"/apps/blog/post",icon:FileText}] }
];

export function SidebarLink({item,onNavigate}:{item:NavItem;onNavigate?:()=>void}) {
  const Icon=item.icon;
  return <NavLink to={item.to} onClick={onNavigate} end={item.to==="/student/profile"} className={({isActive})=>"flex min-h-9 min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-[13px] font-medium transition-colors "+(isActive?"border-blue-500/20 bg-blue-600/10 font-semibold text-blue-700":"border-transparent text-slate-700 hover:bg-slate-100/80 hover:text-slate-900")}>
    {({isActive})=><><Icon aria-hidden="true" className={"size-4 shrink-0 "+(isActive?"text-blue-700":"text-slate-600")}/><span className="min-w-0 flex-1 truncate">{item.label}</span>{item.badge&&<span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{item.badge}</span>}</>}
  </NavLink>;
}

export function SidebarBody({onNavigate,mobile=false}:{onNavigate?:()=>void;mobile?:boolean}) {
  const {account,logout}=useAuth(); const navigate=useNavigate();
  const name=account?.full_name?.trim()||"Student account"; const email=account?.email||"";
  const initials=name.split(/\s+/).slice(0,2).map(p=>p[0]?.toUpperCase()).join("")||"ST";
  const signOut=()=>{logout();onNavigate?.();navigate("/auth/auth2/login",{replace:true});};
  return <aside className="flex h-full w-64 shrink-0 flex-col rounded-2xl border border-white/70 bg-white/82 text-slate-900 shadow-[0_16px_40px_-10px_rgba(15,23,42,0.2)] backdrop-blur-[20px]">
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/80 px-4">
      <Link to="/overview" onClick={onNavigate} aria-label="Kairos workspace home" className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">K</span>
        <span className="text-sm font-semibold text-slate-900">Kairos</span>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">Student</span>
      </Link>
      {mobile&&<button type="button" onClick={onNavigate} aria-label="Close navigation" className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white/70 text-slate-700"><X className="size-4"/></button>}
    </header>
    <nav aria-label="Primary navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map(group=><section key={group.heading}><h2 className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group.heading}</h2><ul className="space-y-1">{group.items.map(item=><li key={item.label}><SidebarLink item={item} onNavigate={onNavigate}/></li>)}</ul></section>)}
    </nav>
    <footer className="m-2 flex shrink-0 items-center gap-2.5 rounded-xl border border-white/80 bg-white/70 p-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-semibold text-white">{initials}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-900">{name}</span><span className="block truncate text-[11px] text-slate-600">{email}</span></span>
      <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white/80 text-slate-700 hover:bg-white"><LogOut className="size-4"/></button>
    </footer>
  </aside>;
}

export function DesktopSidebar(){return <div className="hidden h-[calc(100vh-2.5rem)] shrink-0 animate-fade-in-up md:sticky md:top-5 md:block"><SidebarBody/></div>;}
export function MobileSidebar(){const[open,setOpen]=useState(false);return <><button type="button" onClick={()=>setOpen(true)} aria-label="Open navigation" className="fixed left-3 top-3 z-40 flex size-9 items-center justify-center rounded-lg border border-white/70 bg-white/85 text-slate-700 shadow-sm backdrop-blur md:hidden"><Menu className="size-4"/></button>{open&&<div className="fixed inset-0 z-50 md:hidden"><button type="button" aria-label="Close navigation overlay" onClick={()=>setOpen(false)} className="absolute inset-0 bg-slate-950/45"/><div className="absolute inset-y-3 left-3"><SidebarBody mobile onNavigate={()=>setOpen(false)}/></div></div>}</>;}

export function KairosSidebarLayout({children,className=""}:PropsWithChildren<{className?:string}>){
  return <div className={"relative isolate min-h-screen w-full text-slate-900 "+className}>
    <div aria-hidden="true" className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat" style={{backgroundImage:"url('https://images.unsplash.com/photo-1766811474703-6e86727d7f95?auto=format&fit=crop&fm=jpg&ixid=NHwxMjA3fDA%3D&ixlib=rb-4.1.0&q=60&w=3000')"}}/>
    <div aria-hidden="true" className="fixed inset-0 -z-10 bg-gradient-to-b from-slate-900/20 via-slate-900/15 to-slate-950/35"/>
    <div className="flex min-h-screen gap-4 p-3 md:p-5">
      <DesktopSidebar/>
      <MobileSidebar/>
      <div className="min-w-0 flex-1 animate-fade-in-up delay-75">{children}</div>
    </div>
  </div>;
}
export default KairosSidebarLayout;
