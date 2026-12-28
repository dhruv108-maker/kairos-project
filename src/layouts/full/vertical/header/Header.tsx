import { useLocation } from "react-router";
import { useSidebar } from "src/components/ui/sidebar";
import { Button } from "src/components/ui/button";
import { PanelLeft, ChevronRight } from "lucide-react";
import { Separator } from "src/components/ui/separator";
import { cn } from "src/lib/utils";
import FullLogo from "../../shared/logo/FullLogo";
import Profile from "./Profile";
import Notifications from "./Notifications";
import LightDark from "./Light-Dark";

const routeTitles: Record<string, string> = {
  "/": "Overview",
  "/dashboards/modern": "Overview",
  "/pages/user-profile": "My profile",
  "/pages/tables": "Data tables",
  "/pages/form": "Forms",
  "/faculty/progress": "Student progress",
  "/institution/dashboard": "Institution dashboard",
  "/internships/during": "Internship workspace",
  "/jobs": "Jobs hub",
  "/jobs/applications": "My applications",
  "/jobs/campus": "Campus recruitment",
  "/jobs/recruiter": "Recruitment management",
  "/settings": "Settings",
  "/student/profile": "Student profile",
  "/apps/notes": "Notes",
  "/apps/tickets": "Support tickets",
  "/apps/blog/post": "Blog",
  "/apps/blog/create": "Create post",
  "/apps/blog/manage-blog": "Manage posts",
};

const Header = () => {
  const { toggleSidebar } = useSidebar();
  const location = useLocation();
  const title = routeTitles[location.pathname] ?? (
    location.pathname.startsWith("/jobs/recruiter/") ? "Recruitment management" :
    location.pathname.startsWith("/jobs/") ? "Job details" :
    location.pathname.startsWith("/apps/blog/") ? "Blog" :
    location.pathname.startsWith("/apps/tickets/") ? "Support tickets" :
    "Kairos workspace"
  );

  return (
    <header className={cn("kairos-topbar-wrap sticky top-0 z-20 w-full px-2 pt-2 sm:px-4 sm:pt-4")}>
      <nav aria-label="Workspace header" className="kairos-topbar mx-auto flex min-h-14 items-center justify-between gap-3 rounded-full border border-white/70 bg-white/75 px-3 py-1.5 shadow-[0_12px_40px_rgba(24,24,27,0.07)] backdrop-blur-[20px] sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="block lg:hidden"><FullLogo /></div>
          <Button variant="ghost" size="icon" className="shrink-0 rounded-lg" onClick={toggleSidebar} aria-label="Toggle navigation sidebar">
            <PanelLeft size={20} aria-hidden="true" />
          </Button>
          <Separator orientation="vertical" className="hidden h-5 sm:block" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-zinc-500"><span>Kairos</span><ChevronRight className="h-3 w-3" aria-hidden="true" /><span aria-current="page" className="truncate">{title}</span></div>
            <p className="truncate text-sm font-semibold tracking-tight text-zinc-900">{title}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Notifications />
          <LightDark />
          <Profile />
        </div>
      </nav>
    </header>
  );
};

export default Header;
