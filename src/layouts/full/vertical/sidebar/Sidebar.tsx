import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, BookOpen, Bookmark, BrainCircuit, BriefcaseBusiness, ChevronDown,
  ClipboardList, FileText, GraduationCap, House, LayoutDashboard, LogOut,
  Menu, NotebookTabs, PanelLeftClose, PanelLeftOpen, Settings, Settings2,
  ShieldCheck, Sparkles, Ticket, UserRound, Users, X, type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/context/auth/AuthContext";
import { useSidebar } from "@/components/ui/sidebar";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import sidebarItems, { type ChildItem, type KairosRole, type MenuItem } from "./sidebaritems";

const EASE = [0.16, 1, 0.3, 1] as const;
const DESKTOP_COLLAPSED = 64;
const DESKTOP_EXPANDED = 280;

function filterItem(item: ChildItem, roles: Set<string>): ChildItem | null {
  if (item.roles && !item.roles.some((role) => roles.has(role))) return null;
  if (!item.items) return item;
  const items = item.items.map((child) => filterItem(child, roles)).filter((child): child is ChildItem => child !== null);
  return items.length ? { ...item, items } : null;
}

function filterMenu(menu: MenuItem[], roleNames: string[]): MenuItem[] {
  const roles = new Set(roleNames.map((role) => role.toUpperCase()));
  return menu.map((section) => ({
    ...section,
    items: section.items.map((item) => filterItem(item, roles)).filter((item): item is ChildItem => childIsItem(item)),
  })).filter((section) => section.items.length > 0);
}

function childIsItem(item: ChildItem | null): item is ChildItem {
  return item !== null;
}

function routeMatches(pathname: string, url?: string): boolean {
  if (!url) return false;
  if (pathname === url) return true;
  return pathname.startsWith(url.endsWith("/") ? url : url + "/");
}

function hasActiveDescendant(item: ChildItem, pathname: string): boolean {
  return routeMatches(pathname, item.url) || Boolean(item.items?.some((child) => hasActiveDescendant(child, pathname)));
}

function initials(name: string): string {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "K";
}

interface SidebarLinkProps {
  item: ChildItem;
  collapsed: boolean;
  onNavigate: () => void;
  depth?: number;
}

export function SidebarLink({ item, collapsed, onNavigate, depth = 0 }: SidebarLinkProps) {
  const location = useLocation();
  const [open, setOpen] = useState(hasActiveDescendant(item, location.pathname));
  const Icon = item.icon as LucideIcon | undefined;
  const active = hasActiveDescendant(item, location.pathname);
  const hasChildren = Boolean(item.items?.length);

  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  if (hasChildren) {
    return (
      <li>
        <button
          type="button"
          aria-expanded={open}
          aria-label={collapsed ? item.name : undefined}
          title={collapsed ? item.name : undefined}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            "group/sidebar flex min-h-10 w-full items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 text-left text-sm text-zinc-700 transition-all duration-200 hover:border-zinc-200/90 hover:bg-white hover:text-zinc-950",
            active && "border-zinc-200 bg-white font-medium text-zinc-950 shadow-xs",
            collapsed && "justify-center px-0",
            depth > 0 && "text-[13px]",
          )}
        >
          {Icon && <Icon className={cn("size-[18px] shrink-0 text-zinc-500", item.id.startsWith("griffin") && "text-emerald-600")} />}
          <motion.span animate={{ opacity: collapsed ? 0 : 1, width: collapsed ? 0 : "auto", x: collapsed ? -5 : 0 }} transition={{ duration: 0.18, ease: EASE }} className="min-w-0 flex-1 overflow-hidden whitespace-nowrap group-hover/sidebar:translate-x-1">
            {item.name}
          </motion.span>
          {!collapsed && (item.id.startsWith("griffin") ? <Sparkles className="size-3.5 shrink-0 text-emerald-600" /> : <ChevronDown className={cn("size-4 shrink-0 text-zinc-400 transition-transform", open && "rotate-180")} />)}
        </button>
        <AnimatePresence initial={false}>
          {open && !collapsed && (
            <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: EASE }} className="ml-5 mt-1 space-y-1 overflow-hidden border-l border-zinc-200 pl-3">
              {item.items?.map((child) => <SidebarLink key={child.id} item={child} collapsed={false} onNavigate={onNavigate} depth={depth + 1} />)}
            </motion.ul>
          )}
        </AnimatePresence>
      </li>
    );
  }

  if (!item.url) return null;
  const current = routeMatches(location.pathname, item.url);
  return (
    <li>
      <NavLink
        to={item.url}
        onClick={onNavigate}
        end={item.url === "/"}
        aria-current={current ? "page" : undefined}
        aria-disabled={item.disabled || undefined}
        tabIndex={item.disabled ? -1 : undefined}
        title={collapsed ? item.name : undefined}
        className={({ isActive }) => cn(
          "group/sidebar relative flex min-h-10 w-full items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 text-sm text-zinc-700 transition-all duration-200 hover:border-zinc-200/90 hover:bg-white hover:text-zinc-950",
          isActive && "border-zinc-200 bg-white font-medium text-zinc-950 shadow-xs",
          item.disabled && "pointer-events-none opacity-40",
          collapsed && "justify-center px-0",
          depth > 0 && "text-[13px]",
        )}
      >
        {current && <span aria-hidden="true" className="absolute -left-1.5 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-[#34D399]" />}
        {Icon && <Icon className={cn("size-[18px] shrink-0 text-zinc-500 transition-colors", current && "text-emerald-700", item.id.startsWith("griffin") && "text-emerald-700")} />}
        <motion.span animate={{ opacity: collapsed ? 0 : 1, width: collapsed ? 0 : "auto", x: collapsed ? -5 : 0 }} transition={{ duration: 0.18, ease: EASE }} className="min-w-0 flex-1 overflow-hidden whitespace-nowrap group-hover/sidebar:translate-x-1">
          {item.name}
        </motion.span>
        {item.id.startsWith("griffin") && !collapsed && <span className="size-1.5 shrink-0 rounded-full bg-[#34D399]" />}
        {item.id === "aadhaar-verification" && !collapsed && (
          <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">CHECK</span>
        )}
      </NavLink>
    </li>
  );
}

interface SidebarBodyProps {
  collapsed: boolean;
  onNavigate: () => void;
  onToggleCollapse?: () => void;
  mobile?: boolean;
}

export function SidebarBody({ collapsed, onNavigate, onToggleCollapse, mobile = false }: SidebarBodyProps) {
  const { account, logout } = useAuth();
  const menu = useMemo(() => filterMenu(sidebarItems, (account?.roles ?? []) as KairosRole[]), [account?.roles]);
  const name = account?.full_name?.trim() || account?.email || "Kairos account";
  const email = account?.email || "";
  const navigate = useNavigate();

  const signOut = () => {
    logout();
    onNavigate();
    navigate("/auth/auth2/login", { replace: true });
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden border-r border-zinc-200/90 bg-[#F4F4F5] text-zinc-950">
      <header className={cn("flex min-h-[76px] shrink-0 items-center justify-between border-b border-zinc-200/80 px-4 pb-4 pt-4", collapsed && "justify-center px-2")}>
        <NavLink to="/" onClick={onNavigate} aria-label="Kairos Overview" className={cn("flex min-w-0 items-center gap-3", collapsed && "justify-center")}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-lg font-bold tracking-[-0.05em] text-white">K</span>
          <motion.span animate={{ opacity: collapsed ? 0 : 1, width: collapsed ? 0 : "auto" }} className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
            <span className="font-sans text-xl font-semibold tracking-[-0.05em] text-zinc-900">Kairos</span>
            <span aria-label="Version 2" className="size-1.5 shrink-0 rounded-full bg-[#34D399]" />
          </motion.span>
        </NavLink>
        {!mobile && (
          <button type="button" onClick={onToggleCollapse} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-100", collapsed && "absolute bottom-2 right-2")}>
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        )}
        {mobile && <button type="button" onClick={onNavigate} aria-label="Close navigation" className="flex size-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700"><X className="size-4" /></button>}
      </header>

      <nav aria-label="Kairos workspace navigation" className={cn("kairos-sidebar-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4", collapsed && "px-2")}>
        <div className="space-y-4">
          {menu.map((section, index) => (
            <section key={section.heading} className={cn(index > 0 && "border-t border-zinc-200/60 pt-3")}>
              <h2 className={cn("mb-2 px-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400", collapsed && "sr-only")}>{section.heading}</h2>
              <ul className="space-y-1">
                {section.items.map((item) => <SidebarLink key={item.id} item={item} collapsed={collapsed} onNavigate={onNavigate} />)}
              </ul>
            </section>
          ))}
        </div>
      </nav>

      <footer className={cn("shrink-0 border-t border-zinc-200/80 p-3 pt-4", collapsed && "px-2")}>
        {account && (
          <div className={cn("rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xs", collapsed && "flex flex-col items-center gap-2 p-2")}>
            <NavLink to="/pages/user-profile" onClick={onNavigate} title={email} className={cn("flex min-w-0 items-center gap-2.5 rounded-xl", collapsed && "justify-center")}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[11px] font-semibold text-white">{initials(name)}</span>
              <motion.span animate={{ opacity: collapsed ? 0 : 1, width: collapsed ? 0 : "auto" }} className="flex min-w-0 flex-1 flex-col overflow-hidden whitespace-nowrap">
                <span className="truncate text-xs font-semibold text-zinc-900">{name}</span>
                <span className="mt-0.5 truncate text-[11px] text-zinc-500">{email}</span>
              </motion.span>
            </NavLink>
            <button type="button" onClick={signOut} title="Sign out" className={cn("mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100", collapsed && "mt-0 size-8 w-8 p-0")}>
              <LogOut className="size-3.5 shrink-0" />{!collapsed && "Sign out"}
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}

export function DesktopSidebar() {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const collapsed = !hovered && !pinned;

  return (
    <div className="group peer hidden shrink-0 md:block" data-variant="inset" data-state={collapsed ? "collapsed" : "expanded"}>
      <motion.div aria-hidden="true" animate={{ width: collapsed ? DESKTOP_COLLAPSED : DESKTOP_EXPANDED }} transition={{ duration: 0.42, ease: EASE }} className="h-svh" />
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? DESKTOP_COLLAPSED : DESKTOP_EXPANDED }}
        transition={{ duration: 0.42, ease: EASE }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="fixed inset-y-0 left-0 z-40 h-svh overflow-hidden py-2 pl-2"
      >
        <div className="h-full overflow-hidden rounded-[1.75rem] border border-zinc-200/90 bg-[#F4F4F5] shadow-[0_8px_30px_rgba(24,24,27,0.06)]">
          <SidebarBody collapsed={collapsed} onNavigate={() => undefined} onToggleCollapse={() => setPinned((value) => !value)} />
        </div>
      </motion.aside>
    </div>
  );
}

export function MobileSidebar() {
  const { openMobile, setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);

  return (
    <>
      <button type="button" onClick={() => setOpenMobile(true)} aria-label="Open navigation" className="fixed left-4 top-4 z-40 flex size-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-800 shadow-sm md:hidden">
        <Menu className="size-5" />
      </button>
      <AnimatePresence>
        {openMobile && (
          <>
            <motion.button aria-label="Close navigation overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} className="fixed inset-0 z-50 bg-zinc-950/35 backdrop-blur-[2px] md:hidden" />
            <motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ duration: 0.32, ease: EASE }} className="fixed inset-y-0 left-0 z-[51] h-svh w-[min(88vw,320px)] p-2 md:hidden">
              <div className="h-full overflow-hidden rounded-[1.75rem] border border-zinc-200 bg-[#F4F4F5] shadow-2xl">
                <SidebarBody collapsed={false} onNavigate={close} mobile />
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

export default function Sidebar() {
  const isMobile = useIsMobile();
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    if (!isMobile) setOpenMobile(false);
  }, [isMobile, setOpenMobile]);

  return (
    <>
      <DesktopSidebar />
      <MobileSidebar />
    </>
  );
}
