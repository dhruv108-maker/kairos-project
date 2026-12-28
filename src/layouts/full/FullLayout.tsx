import { FC } from "react";
import { Navigate, Outlet } from "react-router";
import Topbar from "@/components/Topbar";
import { KairosSidebarLayout } from "@/components/Sidebar";
import { cn } from "src/lib/utils";
import Footer from "./shared/footer/Footer";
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

  return (
    <KairosSidebarLayout className="kairos-app-frame mx-auto min-h-screen w-full max-w-[1600px] bg-transparent p-3 sm:p-4 md:p-6">
      <div className="relative isolate m-0 min-w-0 overflow-visible rounded-[2.5rem] border border-white/90 bg-white/75 p-4 shadow-[0_24px_60px_-15px_rgba(24,24,27,0.08)] backdrop-blur-[20px] sm:p-5 md:p-8">
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[2.5rem]" aria-hidden="true">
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
          <Topbar />
          <div className="flex flex-1 flex-col gap-4 px-2 pb-3 pt-2 sm:px-4">
            <div className={cn("kairos-workspace-content mx-auto w-full max-w-[1320px]")}>
              <div className="min-h-[calc(100vh-140px)]"><Outlet /></div>
              <div className="pt-6"><Footer /></div>
            </div>
          </div>
        </div>
      </div>
    </KairosSidebarLayout>
  );
};

export default FullLayout;
