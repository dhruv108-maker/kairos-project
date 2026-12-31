import { useMemo, useState, type CSSProperties, type PropsWithChildren } from "react";
import { NavLink, Link, useNavigate } from "react-router";
import { LogOut } from "lucide-react";
import { useAuth } from "@/context/auth/AuthContext";
import ProfileAvatar from "@/components/ProfileAvatar";
import { useWorkspaceAppearance } from "@/context/WorkspaceAppearanceContext";

type Role = "STUDENT" | "FACULTY" | "FACULTY_MENTOR" | "INSTITUTION_ADMIN" | "INSTITUTE_ADMIN" | "ADMIN" | "PLATFORM_ADMIN" | "INDUSTRY_MENTOR" | "EMPLOYER" | "RECRUITER" | "EMPLOYER_ADMIN";
type NavItem = { label: string; to: string; allowedRoles: Role[]; badge?: string };
type NavGroup = { heading: string; items: NavItem[] };
const student: Role[] = ["STUDENT"];
const faculty: Role[] = ["FACULTY", "FACULTY_MENTOR"];
const admins: Role[] = ["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"];
const allMembers: Role[] = [...student, ...faculty, ...admins, "INDUSTRY_MENTOR", "EMPLOYER", "RECRUITER", "EMPLOYER_ADMIN"];
const groups: NavGroup[] = [
  { heading: "WORKSPACE", items: [{label:"Overview",to:"/overview",allowedRoles:allMembers}] },
  { heading: "STUDENT", items: [
    {label:"Internship Hub",to:"/internships/hub",allowedRoles:student},
    {label:"My Participation & Logs",to:"/internships/during",allowedRoles:student},
    {label:"External Applications",to:"/student/external-applications",allowedRoles:student},
    {label:"Reports & Griffin",to:"/griffin/core",allowedRoles:student},
    {label:"Profile & Resume",to:"/student/profile",allowedRoles:student},
  ]},
  { heading: "FACULTY", items: [
    {label:"Faculty Overview",to:"/faculty",allowedRoles:faculty},
    {label:"Assigned Mentees",to:"/faculty/mentees",allowedRoles:faculty},
    {label:"Pending Reviews",to:"/faculty/reviews",allowedRoles:faculty},
    {label:"Mentee Reports & Griffin",to:"/faculty/mentees",allowedRoles:faculty},
    {label:"Faculty Mentorship",to:"/faculty/mentorship",allowedRoles:faculty},
    {label:"Student Applications",to:"/faculty/applications",allowedRoles:faculty},
  ]},
  { heading: "INSTITUTE ADMINISTRATION", items: [
    {label:"Institution Dashboard",to:"/institution/dashboard",allowedRoles:admins},
    {label:"Blind QA",to:"/faculty/blind-assessments",allowedRoles:admins},
    {label:"Audit Trail",to:"/institution/audit",allowedRoles:admins},
  ]},
  { heading: "RECRUITMENT", items: [
    {label:"Jobs Hub",to:"/jobs",allowedRoles:["STUDENT","EMPLOYER","RECRUITER","EMPLOYER_ADMIN","ADMIN","PLATFORM_ADMIN"]},
    {label:"Recruitment Management",to:"/jobs/recruiter",allowedRoles:["EMPLOYER","RECRUITER","EMPLOYER_ADMIN","ADMIN","PLATFORM_ADMIN"]},
  ]},
  { heading: "ACCOUNT", items: [
    {label:"My Profile",to:"/pages/user-profile",allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Settings",to:"/settings",allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Notes",to:"/apps/notes",allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Support Tickets",to:"/apps/tickets",allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
    {label:"Blog",to:"/apps/blog/post",allowedRoles:[...faculty,...admins,"INDUSTRY_MENTOR","EMPLOYER","RECRUITER","EMPLOYER_ADMIN"]},
  ]},
];

function filterGroups(items: NavGroup[], accountRoles: string[]): NavGroup[] {
  const roles = new Set(accountRoles.map((role) => role.toUpperCase()));
  return items.map((group) => ({...group, items: group.items.filter((item) => item.allowedRoles.some((role) => roles.has(role)))})).filter((group) => group.items.length > 0);
}

export function SidebarLink({item,onNavigate}:{item:NavItem;onNavigate?:()=>void}) {
  return <NavLink to={item.to} onClick={onNavigate} end={item.to==="/student/profile"} className={({isActive})=>"flex min-h-11 min-w-0 items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-[14px] font-medium transition-all duration-200 ease-out "+(isActive?"border-white/80 bg-white/75 font-semibold text-slate-950 shadow-2xs rounded-xl":"border-transparent text-[var(--text-secondary)] hover:bg-white/20 hover:text-[var(--text-primary)]")}>
    <><span className="min-w-0 flex-1 truncate">{item.label}</span>{item.badge&&<span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{item.badge}</span>}</>
  </NavLink>;
}

export function SidebarBody({onNavigate,mobile=false}:{onNavigate?:()=>void;mobile?:boolean}) {
  const {account,logout}=useAuth(); const navigate=useNavigate();
  const name=account?.full_name?.trim()||"Kairos account"; const email=account?.email||"";
  const visibleGroups=useMemo(()=>filterGroups(groups,account?.roles??[]),[account?.roles]);
  const signOut=()=>{logout();onNavigate?.();navigate("/auth/auth2/login",{replace:true});};
  return <aside className="apple-glass liquid-glass-shell flex h-full w-64 shrink-0 flex-col liquid-glass liquid-glass-sidebar rounded-[24px] text-[var(--text-primary)]">
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/30 px-4">
      <Link to="/overview" onClick={onNavigate} aria-label="Kairos workspace home" className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">K</span>
        <span className="text-sm font-semibold text-slate-900">Kairos</span>
        <span className="rounded border border-white/35 bg-white/20 px-2 py-0.5 text-[11px] font-medium text-slate-700">{account?.roles.some((role)=>faculty.includes(role.toUpperCase() as Role))?"Faculty":account?.roles.some((role)=>admins.includes(role.toUpperCase() as Role))?"Administration":"Student"}</span>
      </Link>
      {mobile&&<button type="button" onClick={onNavigate} aria-label="Close navigation" className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white/62 text-slate-800">Close</button>}
    </header>
    <nav aria-label="Primary navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {visibleGroups.map((group,groupIndex)=><section key={group.heading} className="animate-fade-up" style={{"--stagger":groupIndex+1} as CSSProperties}><h2 className="mb-2 px-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-slate-700/80">{group.heading}</h2><ul className="space-y-1">{group.items.map((item,itemIndex)=><li key={item.label} className="animate-fade-up" style={{"--stagger":groupIndex+itemIndex+2} as CSSProperties}><SidebarLink item={item} onNavigate={onNavigate}/></li>)}</ul></section>)}
    </nav>
    <footer className="m-2 flex shrink-0 items-center gap-2.5 rounded-xl border border-white/30 bg-transparent p-3">
      <ProfileAvatar name={name} className="size-8" textClassName="text-xs"/>
      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-900">{name}</span><span className="block truncate text-[11px] text-slate-700">{email}</span></span>
      <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="kairos-keep-icon flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/50 bg-white/30 text-slate-900 hover:bg-white/50"><LogOut className="size-4"/></button>
    </footer>
  </aside>;
}

export function DesktopSidebar(){return <div className="kairos-desktop-sidebar h-[calc(100vh-2.5rem)] w-64 shrink-0" style={{"--stagger":0} as CSSProperties}><SidebarBody/></div>;}
export function MobileSidebar(){const[open,setOpen]=useState(false);return <><button type="button" onClick={()=>setOpen(true)} aria-label="Open navigation" className="fixed left-3 top-3 z-40 flex size-9 items-center justify-center rounded-lg border border-white/50 bg-white/30 text-slate-900 shadow-sm backdrop-blur-2xl md:hidden"><span className="text-xs font-semibold">Menu</span></button>{open&&<div className="fixed inset-0 z-50 md:hidden"><button type="button" aria-label="Close navigation overlay" onClick={()=>setOpen(false)} className="absolute inset-0 bg-slate-950/45"/><div className="absolute inset-y-3 left-3"><SidebarBody mobile onNavigate={()=>setOpen(false)}/></div></div>}</>;}

export function KairosSidebarLayout({children,className=""}:PropsWithChildren<{className?:string}>){
  const { appearance } = useWorkspaceAppearance();
  const isDark = appearance.theme === "dark" || (appearance.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const darkWallpapers: Record<string, string> = {
    "botanical-mist": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2400&q=85",
    "alpine-dawn-dusk": "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=2400&q=85",
    "minimal-studio-mesh": "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=2400&q=85",
    "misty-pine-ridge": "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2400&q=85",
    "nocturnal-alpine-lake": "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=2400&q=85",
    "twilight-valley": "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=2400&q=85",
  };
  const wallpaperSrc = isDark
    ? darkWallpapers[appearance.wallpaper] ?? darkWallpapers["botanical-mist"]
    : "https://pbs.twimg.com/media/HFy3XpzaEAA7YkK.jpg";
  return <div className={"kairos-sidebar-layout relative isolate min-h-screen w-full text-[var(--text-primary)] "+className}>
    <img aria-hidden="true" alt="" draggable={false} src={wallpaperSrc} className="kairos-landscape-image pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-center"/>
    <div aria-hidden="true" className="kairos-landscape-scrim pointer-events-none fixed inset-0 z-0"/>
    <div className="relative z-10 flex min-h-screen items-start gap-4 p-2 md:gap-5 md:p-4">
      <DesktopSidebar/>
      <MobileSidebar/>
      <main className="kairos-main-scroll min-h-screen min-w-0 flex-1">{children}</main>
    </div>
  </div>;
}
export default KairosSidebarLayout;
