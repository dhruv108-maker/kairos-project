import { useState, type CSSProperties, type PropsWithChildren } from "react";
import { NavLink, Link, useNavigate } from "react-router";
import { Activity, BookOpen, BriefcaseBusiness, FileText, House, LayoutDashboard, LogOut, Menu, Settings, ShieldCheck, Sparkles, Ticket, UserRound, Users, X } from "lucide-react";
import { useAuth } from "@/context/auth/AuthContext";
import ProfileAvatar from "@/components/ProfileAvatar";

type NavItem = { label: string; to: string; icon: typeof House; badge?: string };
const groups = [
  { heading: "WORKSPACE", items: [{label:"Overview",to:"/overview",icon:House},{label:"Jobs Hub",to:"/jobs",icon:BriefcaseBusiness},{label:"Internship Hub",to:"/internships/hub",icon:Activity},{label:"Internship Feedback",to:"/internships/feedback",icon:FileText},{label:"Internship Workspace",to:"/internships/during",icon:Activity}] },
  { heading: "INSTITUTION", items: [{label:"Faculty Dashboard",to:"/faculty/dashboard",icon:Users},{label:"Faculty Mentees",to:"/faculty/mentees",icon:Users},{label:"Faculty Mentorship",to:"/faculty/mentorship",icon:Users}] },
  { heading: "INTELLIGENCE", items: [{label:"Griffin AI",to:"/griffin/core",icon:Sparkles}] },
  { heading: "ACCOUNT", items: [{label:"Student Profile",to:"/student/profile",icon:UserRound},{label:"Aadhaar KYC",to:"/student/profile#identity",icon:ShieldCheck,badge:"Pending"},{label:"Settings",to:"/settings",icon:Settings}] },
  { heading: "RESOURCES", items: [{label:"Academic Data",to:"/pages/tables",icon:LayoutDashboard},{label:"Notes",to:"/apps/notes",icon:BookOpen},{label:"Support Tickets",to:"/apps/tickets",icon:Ticket},{label:"Blog",to:"/apps/blog/post",icon:FileText}] }
];

export function SidebarLink({item,onNavigate}:{item:NavItem;onNavigate?:()=>void}) {
  const Icon=item.icon;
  return <NavLink to={item.to} onClick={onNavigate} end={item.to==="/student/profile"} className={({isActive})=>"flex min-h-11 min-w-0 items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-[14px] font-medium transition-all duration-200 ease-out "+(isActive?"border-white/80 bg-white/75 font-semibold text-slate-950 shadow-2xs rounded-xl":"border-transparent text-slate-700 hover:bg-white/40 hover:text-slate-950")}>
    {({isActive})=><><Icon aria-hidden="true" className={"size-4 shrink-0 "+(isActive?"text-[#007AFF]":"text-slate-600")}/><span className="min-w-0 flex-1 truncate">{item.label}</span>{item.badge&&<span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{item.badge}</span>}</>}
  </NavLink>;
}

export function SidebarBody({onNavigate,mobile=false}:{onNavigate?:()=>void;mobile?:boolean}) {
  const {account,logout}=useAuth(); const navigate=useNavigate();
  const name=account?.full_name?.trim()||"Student account"; const email=account?.email||"";
  const signOut=()=>{logout();onNavigate?.();navigate("/auth/auth2/login",{replace:true});};
  return <aside className="apple-glass liquid-glass-shell flex h-full w-64 shrink-0 flex-col liquid-glass liquid-glass-sidebar rounded-[24px] text-slate-950">
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/30 px-4">
      <Link to="/overview" onClick={onNavigate} aria-label="Kairos workspace home" className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">K</span>
        <span className="text-sm font-semibold text-slate-900">Kairos</span>
        <span className="rounded border border-white/35 bg-white/20 px-2 py-0.5 text-[11px] font-medium text-slate-700">Student</span>
      </Link>
      {mobile&&<button type="button" onClick={onNavigate} aria-label="Close navigation" className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white/62 text-slate-800"><X className="size-4"/></button>}
    </header>
    <nav aria-label="Primary navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((group, groupIndex)=><section key={group.heading} className="animate-fade-up" style={{"--stagger": groupIndex + 1} as CSSProperties}><h2 className="mb-2 px-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-slate-700/80">{group.heading}</h2><ul className="space-y-1">{group.items.map((item, itemIndex)=><li key={item.label} className="animate-fade-up" style={{"--stagger": groupIndex + itemIndex + 2} as CSSProperties}><SidebarLink item={item} onNavigate={onNavigate}/></li>)}</ul></section>)}
    </nav>
    <footer className="m-2 flex shrink-0 items-center gap-2.5 rounded-xl border border-white/30 bg-transparent p-3">
      <ProfileAvatar name={name} className="size-8" textClassName="text-xs"/>
      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-900">{name}</span><span className="block truncate text-[11px] text-slate-700">{email}</span></span>
      <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/50 bg-white/30 text-slate-900 hover:bg-white/50"><LogOut className="size-4"/></button>
    </footer>
  </aside>;
}

export function DesktopSidebar(){return <div className="hidden h-[calc(100vh-2.5rem)] shrink-0 animate-fade-up md:sticky md:top-5 md:block" style={{"--stagger": 0} as CSSProperties}><SidebarBody/></div>;}
export function MobileSidebar(){const[open,setOpen]=useState(false);return <><button type="button" onClick={()=>setOpen(true)} aria-label="Open navigation" className="fixed left-3 top-3 z-40 flex size-9 items-center justify-center rounded-lg border border-white/50 bg-white/30 text-slate-900 shadow-sm backdrop-blur-2xl md:hidden"><Menu className="size-4"/></button>{open&&<div className="fixed inset-0 z-50 md:hidden"><button type="button" aria-label="Close navigation overlay" onClick={()=>setOpen(false)} className="absolute inset-0 bg-slate-950/45"/><div className="absolute inset-y-3 left-3"><SidebarBody mobile onNavigate={()=>setOpen(false)}/></div></div>}</>;}

export function KairosSidebarLayout({children,className=""}:PropsWithChildren<{className?:string}>){
  return <div className={"relative isolate min-h-screen w-full text-slate-900 "+className}>
    <div aria-hidden="true" className="kairos-landscape-image fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat" style={{backgroundImage:"url('https://pbs.twimg.com/media/HFy3XpzaEAA7YkK.jpg')"}}/>
    <div aria-hidden="true" className="fixed inset-0 -z-10 kairos-landscape-scrim"/>
    <div className="flex min-h-screen gap-4 p-3 md:p-5">
      <DesktopSidebar/>
      <MobileSidebar/>
      <div className="min-w-0 flex-1 ">{children}</div>
    </div>
  </div>;
}
export default KairosSidebarLayout;
