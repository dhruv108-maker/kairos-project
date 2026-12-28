import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ChevronDown, LogOut, PanelLeft, Sparkles, type LucideIcon } from "lucide-react";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { useAuth } from "@/context/auth/AuthContext";
import { cn } from "@/lib/utils";
import sidebarItems, { type ChildItem, type KairosRole, type MenuItem } from "./sidebaritems";

function filterItem(item: ChildItem, roles: Set<string>): ChildItem | null {
  if (item.roles && !item.roles.some((role) => roles.has(role))) return null;
  if (!item.items) return item;
  const children = item.items.map((child) => filterItem(child, roles)).filter((child): child is ChildItem => child !== null);
  return children.length ? { ...item, items: children } : null;
}

function filterMenu(menu: MenuItem[], roleNames: string[]): MenuItem[] {
  const roles = new Set(roleNames.map((role) => role.toUpperCase()));
  return menu.map((section) => ({
    ...section,
    items: section.items.map((item) => filterItem(item, roles)).filter((item): item is ChildItem => item !== null),
  })).filter((section) => section.items.length > 0);
}

function routeMatches(pathname: string, url?: string): boolean {
  if (!url) return false;
  if (pathname === url) return true;
  if (url === "/jobs") {
    const rest = pathname.slice("/jobs".length);
    return rest.length > 0 && !rest.slice(1).includes("/") && !["/applications", "/saved", "/campus", "/recruiter"].includes(rest);
  }
  return pathname.startsWith(url.endsWith("/") ? url : \`\${url}/\`);
}

function hasActiveDescendant(item: ChildItem, pathname: string): boolean {
  return routeMatches(pathname, item.url) || Boolean(item.items?.some((child) => hasActiveDescendant(child, pathname)));
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "K";
}

interface NavEntryProps {
  item: ChildItem;
  pathname: string;
  collapsed: boolean;
  onNavigate: () => void;
  depth?: number;
}

function NavEntry({ item, pathname, collapsed, onNavigate, depth = 0 }: NavEntryProps) {
  const active = hasActiveDescendant(item, pathname);
  const [open, setOpen] = useState(active);
  const Icon = item.icon as LucideIcon | undefined;
  const hasChildren = Boolean(item.items?.length);
  const isGriffin = item.id.startsWith("griffin");

  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  if (hasChildren) {
    return (
      <li className="relative">
        <button
          type="button"
          aria-expanded={open}
          aria-label={collapsed ? item.name : undefined}
          title={collapsed ? item.name : undefined}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            "group flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-left text-sm font-normal text-white/80 transition-all duration-300 hover:bg-white/10 hover:text-white",
            active && "border border-white/10 bg-white/10 font-medium text-white backdrop-blur-[12px]",
            collapsed && "justify-center px-0",
            depth > 0 && "text-[13px]",
          )}
        >
          {Icon && <Icon aria-hidden="true" className={cn("size-[18px] shrink-0 text-white/65 transition-colors", active && "text-[#34D399]", isGriffin && "text-[#34D399]")} />}
          {!collapsed && <span className="min-w-0 flex-1 truncate">{item.name}</span>}
          {isGriffin && !collapsed && <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-[#34D399]" />}
          {!collapsed && <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-white/45 transition-transform duration-300", open && "rotate-180")} />}
        </button>
        {open && !collapsed && (
          <ul className="ml-5 mt-1 space-y-1 border-l border-white/10 pl-3">
            {item.items?.map((child) => (
              <NavEntry key={child.id} item={child} pathname={pathname} collapsed={false} onNavigate={onNavigate} depth={depth + 1} />
            ))}
          </ul>
        )}
      </li>
    );
  }

  if (!item.url) return null;
  const current = routeMatches(pathname, item.url);

  return (
    <li className="relative">
      <Link
        to={item.url}
        onClick={onNavigate}
        aria-current={current ? "page" : undefined}
        aria-disabled={item.disabled || undefined}
        tabIndex={item.disabled ? -1 : undefined}
        title={collapsed ? item.name : undefined}
        className={cn(
          "group flex min-h-10 w-full items-center gap-3 rounded-full px-4 py-2.5 text-sm font-normal text-white/80 transition-all duration-300 hover:bg-white/10 hover:text-white",
          current && "border border-white/10 bg-white/10 font-medium text-white backdrop-blur-[12px]",
          item.disabled && "pointer-events-none opacity-40",
          collapsed && "justify-center px-0",
          depth > 0 && "text-[13px]",
        )}
      >
        {Icon && <Icon aria-hidden="true" className={cn("size-[18px] shrink-0 text-white/65 transition-colors", current && "text-[#34D399]", isGriffin && "text-[#34D399]")} />}
        {!collapsed && <span className="min-w-0 flex-1 truncate">{item.name}</span>}
        {isGriffin && !collapsed && <span aria-label="AI feature" className="size-1.5 shrink-0 rounded-full bg-[#34D399] shadow-[0_0_10px_rgba(52,211,153,.75)]" />}
        {item.id === "aadhaar-verification" && !collapsed && (
          <span className="shrink-0 rounded-full border border-amber-300/20 bg-amber-300/10 px-2 py-0.5 text-[9px] font-semibold tracking-wide text-amber-200">CHECK</span>
        )}
        {current && <span aria-hidden="true" className="absolute left-1.5 size-1.5 rounded-full bg-[#34D399] shadow-[0_0_12px_rgba(52,211,153,.85)]" />}
      </Link>
    </li>
  );
}

const SidebarLayout = ({ className, ...props }: React.ComponentProps<typeof Sidebar>) => {
  const { account, logout } = useAuth();
  const { state, isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();
  const collapsed = state === "collapsed" && !isMobile;
  const menu = filterMenu(sidebarItems, (account?.roles ?? []) as KairosRole[]);
  const displayName = account?.full_name?.trim() || account?.email || "Kairos account";
  const email = account?.email || "";
  const initials = getInitials(displayName);

  const onNavigate = () => { if (isMobile) setOpenMobile(false); };
  const handleLogout = () => {
    logout();
    if (isMobile) setOpenMobile(false);
    navigate("/auth/auth2/login", { replace: true });
  };

  return (
    <Sidebar
      variant="inset"
      collapsible="icon"
      side="left"
      className={cn("kairos-sidebar", className)}
      style={{ "--sidebar-width": "260px", "--sidebar-width-icon": "80px" } as React.CSSProperties}
      {...props}
    >
      <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[2.5rem] border border-white/10 bg-gradient-to-b from-black via-zinc-950 to-[#18181B] text-white shadow-[0_24px_70px_rgba(0,0,0,.22)]">
        <svg aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-0 z-0 h-full w-full rounded-[2.5rem]" viewBox="0 0 180 180" preserveAspectRatio="none">
          <filter id="kairos-sidebar-noise">
            <feTurbulence type="fractalNoise" baseFrequency="0.92" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#kairos-sidebar-noise)" opacity="0.55" />
          <rect width="100%" height="100%" fill="#FFFFFF" opacity="0.15" />
        </svg>

        <div className="relative z-10 flex min-h-0 flex-1 flex-col">
          <SidebarHeader className={cn("flex min-h-[88px] flex-row items-center justify-between border-b border-white/10 p-6", collapsed && "justify-center px-3")}>
            <Link to="/" onClick={onNavigate} aria-label="Kairos Overview" className={cn("flex min-w-0 items-center gap-3", collapsed && "justify-center")}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white text-xl font-bold tracking-[-0.05em] text-zinc-900 shadow-sm">K</span>
              {!collapsed && (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-sans text-xl font-semibold tracking-[-0.05em] text-white">Kairos</span>
                  <span aria-label="Version 2" className="size-1.5 shrink-0 rounded-full bg-[#34D399] shadow-[0_0_10px_rgba(52,211,153,.8)]" />
                </span>
              )}
            </Link>
            {!collapsed ? (
              <button type="button" onClick={toggleSidebar} aria-label="Collapse sidebar" title="Collapse sidebar" className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition-all duration-300 hover:border-white/20 hover:bg-white/10 hover:text-white">
                <PanelLeft aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <button type="button" onClick={toggleSidebar} aria-label="Expand sidebar" title="Expand sidebar" className="absolute bottom-2 right-2 flex size-6 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/65 transition-colors hover:bg-white/10 hover:text-white">
                <PanelLeft aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </SidebarHeader>

          <SidebarContent className={cn("kairos-sidebar-scroll relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3", collapsed && "px-2")}>
            <nav aria-label="Kairos workspace navigation">
              <div className="space-y-1">
                {menu.map((section) => (
                  <section key={section.heading} className="mb-3">
                    {!collapsed && <h2 className="mb-2 mt-5 px-4 text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">{section.heading}</h2>}
                    {collapsed && <div aria-hidden="true" className="mx-auto mb-2 mt-4 h-px w-7 bg-white/15" />}
                    <ul className="space-y-1">
                      {section.items.map((item) => (
                        <NavEntry key={item.id} item={item} pathname={location.pathname} collapsed={collapsed} onNavigate={onNavigate} />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </nav>
          </SidebarContent>

          <SidebarFooter className="relative z-10 mt-auto border-t border-white/10 p-3">
            {account && (
              <div className={cn("rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-[12px]", collapsed && "flex flex-col items-center gap-2 p-2")}>
                <Link to="/pages/user-profile" onClick={onNavigate} title={collapsed ? \`\${displayName} · \${email}\` : email} className={cn("flex min-w-0 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950", collapsed && "justify-center")}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-zinc-800 text-xs font-semibold tracking-wide text-white">{initials}</span>
                  {!collapsed && (
                    <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
                      <span className="truncate text-sm font-medium text-white">{displayName}</span>
                      <span title={email} className="mt-1 block max-w-full truncate text-xs text-zinc-400">{email}</span>
                    </span>
                  )}
                </Link>
                <button type="button" onClick={handleLogout} title="Sign out" className={cn("mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-white/10 py-2 text-xs font-medium text-white/70 transition-all duration-300 hover:bg-white/10 hover:text-white", collapsed && "mt-0 size-9 w-9 p-0")}>
                  <LogOut aria-hidden="true" className="size-3.5 shrink-0" />
                  {!collapsed && "Sign out"}
                </button>
              </div>
            )}
          </SidebarFooter>
        </div>
      </div>
    </Sidebar>
  );
};

export default SidebarLayout;
