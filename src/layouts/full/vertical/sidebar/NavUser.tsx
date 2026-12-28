import { LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAuth } from "@/context/auth/AuthContext";

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "K";
}

export function NavUser() {
  const { account, logout } = useAuth();
  const navigate = useNavigate();
  if (!account) return null;

  const name = account.full_name || account.email || "Kairos account";
  const handleLogout = () => {
    logout();
    navigate("/auth/auth2/login", { replace: true });
  };

  return (
    <SidebarGroup className="kairos-nav-user p-0">
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="Account profile"
              render={<Link to="/pages/user-profile" />}
              className="h-auto min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-white/5 py-3 text-white transition-colors hover:bg-white/10 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
            >
              <Avatar className="size-9 rounded-full border border-white/15">
                <AvatarFallback className="rounded-full bg-white/10 text-xs text-emerald-300">{initials(name)}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-sm font-semibold text-white">{name}</span>
                <span className="truncate text-xs text-white/50">{account.email}</span>
              </span>
              
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={handleLogout} tooltip="Sign out" className="mt-1 rounded-full text-white/65 hover:bg-white/10 hover:text-white">
              <LogOut />
              <span className="group-data-[collapsible=icon]:hidden">Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
