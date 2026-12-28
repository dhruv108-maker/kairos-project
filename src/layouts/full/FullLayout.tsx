import { FC } from "react";
import { Navigate, Outlet } from "react-router";
import Topbar from "@/components/Topbar";
import { KairosSidebarLayout } from "@/components/Sidebar";
import Footer from "./shared/footer/Footer";
import { useAuth } from "@/context/auth/AuthContext";

type FullLayoutProps = { allowAnonymous?: boolean };

const FullLayout: FC<FullLayoutProps> = ({ allowAnonymous = false }) => {
  const { account, isLoading } = useAuth();
  if (isLoading) return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading your Kairos workspace…</div>;
  if (!account && !allowAnonymous) return <Navigate to="/auth/auth2/login" replace />;

  return (
    <KairosSidebarLayout>
      <div className="min-h-screen min-w-0 bg-slate-50">
        <Topbar />
        <div className="mx-auto w-full max-w-[1600px] px-2 pb-6 sm:px-4">
          <div className="min-h-[calc(100vh-112px)]">
            <Outlet />
          </div>
          <div className="mt-6 border-t border-slate-200 pt-4">
            <Footer />
          </div>
        </div>
      </div>
    </KairosSidebarLayout>
  );
};

export default FullLayout;
