import { FC } from "react";
import { Navigate, Outlet } from "react-router";
import Sidebar from "./vertical/sidebar/Sidebar";
import Header from "./vertical/header/Header";
import { SidebarInset, SidebarProvider } from "src/components/ui/sidebar";
import { cn } from "src/lib/utils";
import Footer from "./shared/footer/Footer";
import AadhaarVerificationBanner from "@/components/user-profile/AadhaarVerificationBanner";
import { useAuth } from "@/context/auth/AuthContext";
import Aurora from "@/components/Aurora";

type FullLayoutProps = {
  allowAnonymous?: boolean;
};

const FullLayout: FC<FullLayoutProps> = ({ allowAnonymous = false }) => {
  const { account, isLoading } = useAuth();

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading your Kairos workspace…</div>;
  }
  if (!account && !allowAnonymous) return <Navigate to="/auth/auth2/login" replace />;

  const showAadhaarBanner = Boolean(
    account && !allowAnonymous && account.roles.some((role) => role.toUpperCase() === "STUDENT"),
  );

  return (
    <SidebarProvider defaultOpen={true} style={{ "--sidebar-width-icon": "52px" } as React.CSSProperties}>
      <Sidebar />
      <SidebarInset className="relative isolate m-2 overflow-hidden rounded-2xl! border border-border/80 bg-card/75 shadow-sm backdrop-blur-xl">
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
          <Aurora
            colorStops={["#0F766E", "#34A78A", "#A7DCC6"]}
            amplitude={0.9}
            blend={0.82}
            height={0.72}
            speed={0.24}
            scale={0.78}
            glow={0.5}
            brightness={0.58}
            layers={3}
            direction="top"
            mouseInteraction
            intro
            opacity={0.18}
            lightMode
          />
        </div>
        <div className="relative z-10">
          <Header />
          <div className="flex flex-1 flex-col gap-4 p-4">
            <div className={cn("w-full mx-auto", "container")}>
              {showAadhaarBanner && (
                <div className="mb-4">
                  <AadhaarVerificationBanner />
                </div>
              )}
              <div className="min-h-[calc(100vh-140px)]"><Outlet /></div>
              <div className="pt-6"><Footer /></div>
            </div>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
};

export default FullLayout;
