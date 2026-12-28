import { FC } from "react";
import { Navigate, Outlet } from "react-router";
import Topbar from "@/components/Topbar";
import { KairosSidebarLayout } from "@/components/Sidebar";
import { cn } from "src/lib/utils";
import Footer from "./shared/footer/Footer";
import { useAuth } from "@/context/auth/AuthContext";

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
      <div className="relative isolate m-0 min-w-0 overflow-visible rounded-[24px] border border-[#E2E8F5] bg-white p-3 shadow-[0_10px_30px_-10px_rgba(99,56,248,0.06)] sm:p-4 md:p-5">
        <div className="relative z-10">
          <Topbar />
          <div className="flex flex-1 flex-col gap-4 px-1 pb-3 pt-1 sm:px-2">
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
