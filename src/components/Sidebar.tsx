import { useMemo, useState, type CSSProperties, type PropsWithChildren } from "react";
import { NavLink, Link, useNavigate } from "react-router";
import { Activity, BookOpen, BriefcaseBusiness, FileText, House, LayoutDashboard, LogOut, Menu, Settings, ShieldCheck, Sparkles, Ticket, UserRound, Users, X, GraduationCap, ClipboardList, CalendarDays } from "lucide-react";
import { useAuth } from "@/context/auth/AuthContext";
import ProfileAvatar from "@/components/ProfileAvatar";

type Role = "STUDENT" | "FACULTY" | "FACULTY_MENTOR" | "INSTITUTION_ADMIN" | "INSTITUTE_ADMIN" | "ADMIN" | "PLATFORM_ADMIN" | "INDUSTRY_MENTOR" | "EMPLOYER" | "RECRUITER" | "EMPLOYER_ADMIN";
type NavItem = { label: string; to: string; icon: typeof House; allowedRoles: Role[]; badge?: string };
type NavGroup = { heading: string; items: NavItem[] };
const student: Role[] = ["STUDENT"];
const faculty: Role[] = ["FACULTY", "FACULTY_MENTOR"];
const admins: Role[] = ["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"];
const allMembers: Role[] = [...student, ...faculty, ...admins, "INDUSTRY_MENTOR", "EMPLOYER", "RECRUITER", "EMPLOYER_ADMIN"];
const groups: NavGroup[] = [
  { heading: "WORKSPACE", items: [{label:"Overview",to:"/overview",icon:House,allowedRoles:allMembers}] },
  { heading: "STUDENT", items: [
    {label:"Internship Hub",to:"/internships/hub",icon:BriefcaseBusiness,allowedRoles:student},
    {label:"My Participation & Logs",to:"/internships/during",icon:Activity,allowedRoles:student},
    {label:"External Applications",to:"/student/external-applications",icon:CalendarDays,allowedRoles:student},
    {label:"Reports & Griffin",to:"/griffin/core",icon:Sparkles,allowedRoles:student},
    {label:"Profile & Resume",to:"/student/profile",icon:UserRound,allowedRoles:student},
  ]},
  { heading: "FACULTY", items: [
    {label:"Faculty Overview",to:"/faculty",icon:Users,allowedRoles:faculty},
    {label:"Assigned Mentees",to:"/faculty/mentees",icon:Users,allowedRoles:faculty},
    {label:"Pending Reviews",to:"/faculty/reviews",icon:ClipboardList,allowedRoles:faculty},
    {label:"Mentee Reports & Griffin",to:"/faculty/mentees",icon:Sparkles,allowedRoles:faculty},
    {label:"Faculty Mentorship",to:"/faculty/mentorship",icon:GraduationCap,allowedRoles:faculty},
    {label:"Student Applications",to:"/faculty/applications",icon:FileText,allowedRoles:faculty},
  ]},
  { heading: "INSTITUTE ADMINISTRATION", items: [
    {label:"Institution Dashboard",to:"/institution/dashboard",icon:LayoutDashboard,allowedRoles:admins},
    {label:"Blind QA",to:"/faculty/blind-assessments",icon:ShieldCheck,allowedRoles:admins},
    {label:"Audit Trail",to:"/institution/audit",icon:ClipboardList,allowedRoles:admins},
  ]},
  { heading: "RECRUITMENT", items: [
    {label:"Jobs Hub",to:"/jobs",icon:BriefcaseBusiness,allowedRoles:["STUDENT","EMPLOYER","RECRUITER","EMPLOYER_ADMIN","ADMIN","PLATFORM_ADMIN"]},
    {label:"Recruitment Management",to:"/jobs/recruiter",icon:ClipboardList,allowedRoles:["EMPLOYER","RECRUITER","EMPLOYER_ADMIN","ADMIN","PLATFORM_ADMIN"]},
  ]},
  { heading: "ACCOUNT", items: [
    {label:"My Profile",to:"/pages/user-profile",icon:UserRound,allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Settings",to:"/settings",icon:Settings,allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Notes",to:"/apps/notes",icon:BookOpen,allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Support Tickets",to:"/apps/tickets",icon:Ticket,allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Blog",to:"/apps/blog/post",icon:FileText,allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
  ]},
];

function filterGroups(items: NavGroup[], accountRoles: string[]): NavGroup[] {
  const roles = new Set(accountRoles.map((role) => role.toUpperCase()));
  return items.map((group) => ({...group, items: group.items.filter((item) => item.allowedRoles.some((role) => roles.has(role)))})).filter((group) => group.items.length > 0);
}

export function SidebarLink({item,onNavigate}:{item:NavItem;onNavigate?:()=>void}) {
  const Icon=item.icon;
  return <NavLink to={item.to} onClick={onNavigate} end={item.to==="/student/profile"} className={({isActive})=>"flex min-h-11 min-w-0 items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-[14px] font-medium transition-all duration-200 ease-out "+(isActive?"border-white/80 bg-white/75 font-semibold text-slate-950 shadow-2xs rounded-xl":"border-transparent text-slate-700 hover:bg-white/40 hover:text-slate-950")}>
    {({isActive})=><><Icon aria-hidden="true" className={"size-4 shrink-0 "+(isActive?"text-[#007AFF]":"text-slate-600")}/><span className="min-w-0 flex-1 truncate">{item.label}</span>{item.badge&&<span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{item.badge}</span>}</>}
  </NavLink>;
}

export function SidebarBody({onNavigate,mobile=false}:{onNavigate?:()=>void;mobile?:boolean}) {
  const {account,logout}=useAuth(); const navigate=useNavigate();
  const name=account?.full_name?.trim()||"Kairos account"; const email=account?.email||"";
  const visibleGroups=useMemo(()=>filterGroups(groups,account?.roles??[]),[account?.roles]);
  const signOut=()=>{logout();onNavigate?.();navigate("/auth/auth2/login",{replace:true});};
  return <aside className="apple-glass liquid-glass-shell flex h-full w-64 shrink-0 flex-col liquid-glass liquid-glass-sidebar rounded-[24px] text-slate-950">
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/30 px-4">
      <Link to="/overview" onClick={onNavigate} aria-label="Kairos workspace home" className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">K</span>
        <span className="text-sm font-semibold text-slate-900">Kairos</span>
        <span className="rounded border border-white/35 bg-white/20 px-2 py-0.5 text-[11px] font-medium text-slate-700">{account?.roles.some((role)=>faculty.includes(role.toUpperCase() as Role))?"Faculty":account?.roles.some((role)=>admins.includes(role.toUpperCase() as Role))?"Administration":"Student"}</span>
      </Link>
      {mobile&&<button type="button" onClick={onNavigate} aria-label="Close navigation" className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white/62 text-slate-800"><X className="size-4"/></button>}
    </header>
    <nav aria-label="Primary navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {visibleGroups.map((group,groupIndex)=><section key={group.heading} className="animate-fade-up" style={{"--stagger":groupIndex+1} as CSSProperties}><h2 className="mb-2 px-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-slate-700/80">{group.heading}</h2><ul className="space-y-1">{group.items.map((item,itemIndex)=><li key={item.label} className="animate-fade-up" style={{"--stagger":groupIndex+itemIndex+2} as CSSProperties}><SidebarLink item={item} onNavigate={onNavigate}/></li>)}</ul></section>)}
    </nav>
    <footer className="m-2 flex shrink-0 items-center gap-2.5 rounded-xl border border-white/30 bg-transparent p-3">
      <ProfileAvatar name={name} className="size-8" textClassName="text-xs"/>
      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-900">{name}</span><span className="block truncate text-[11px] text-slate-700">{email}</span></span>
      <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/50 bg-white/30 text-slate-900 hover:bg-white/50"><LogOut className="size-4"/></button>
    </footer>
  </aside>;
}

export function DesktopSidebar(){return <div className="kairos-desktop-sidebar h-[calc(100vh-2.5rem)] w-64 shrink-0" style={{"--stagger":0} as CSSProperties}><SidebarBody/></div>;}
export function MobileSidebar(){const[open,setOpen]=useState(false);return <><button type="button" onClick={()=>setOpen(true)} aria-label="Open navigation" className="fixed left-3 top-3 z-40 flex size-9 items-center justify-center rounded-lg border border-white/50 bg-white/30 text-slate-900 shadow-sm backdrop-blur-2xl md:hidden"><Menu className="size-4"/></button>{open&&<div className="fixed inset-0 z-50 md:hidden"><button type="button" aria-label="Close navigation overlay" onClick={()=>setOpen(false)} className="absolute inset-0 bg-slate-950/45"/><div className="absolute inset-y-3 left-3"><SidebarBody mobile onNavigate={()=>setOpen(false)}/></div></div>}</>;}

export function KairosSidebarLayout({children,className=""}:PropsWithChildren<{className?:string}>){
  return <div className={"kairos-sidebar-layout relative isolate min-h-screen w-full text-slate-900 "+className}>
    <img aria-hidden="true" alt="" draggable={false} src="https://pbs.twimg.com/media/HFy3XpzaEAA7YkK.jpg" className="kairos-landscape-image pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-center"/>
    <div aria-hidden="true" className="kairos-landscape-scrim pointer-events-none fixed inset-0 z-0"/>
    <div className="relative z-10 flex min-h-screen items-start gap-4 p-3 md:gap-5 md:p-5">
      <DesktopSidebar/>
      <MobileSidebar/>
      <main className="kairos-main-scroll min-h-screen min-w-0 flex-1">{children}</main>
    </div>
  </div>;
}
export default KairosSidebarLayout;
