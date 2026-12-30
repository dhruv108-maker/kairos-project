import { FC } from "react";
import { Navigate, Outlet } from "react-router";
import Topbar from "@/components/Topbar";
import { KairosSidebarLayout } from "@/components/Sidebar";
import Footer from "./shared/footer/Footer";
import { useAuth } from "@/context/auth/AuthContext";
import AadhaarVerificationBanner from "@/components/user-profile/AadhaarVerificationBanner";

type AppLayoutProps = { allowAnonymous?: boolean };

const AppLayout: FC<AppLayoutProps> = ({ allowAnonymous = false }) => {
  const { account, isLoading } = useAuth();
  if (isLoading) return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading your Kairos workspace…</div>;
  if (!account && !allowAnonymous) return <Navigate to="/auth/auth2/login" replace />;

  return (
    <KairosSidebarLayout>
      <div className="min-h-screen min-w-0 bg-transparent">
        <div className="mx-auto w-full max-w-[1600px] px-1 pb-6 sm:px-2">
          <Topbar />
          {account && !allowAnonymous && account.roles.some((role) => role.toUpperCase() === "STUDENT") && (
            <div className="mb-4 px-1">
              <AadhaarVerificationBanner />
            </div>
          )}
          <div className="min-h-[calc(100vh-96px)]">
            <Outlet />
          </div>
          <div className="ios-liquid-glass mt-6 rounded-[20px] px-4 py-3 pt-4 text-slate-700">
            <Footer />
          </div>
        </div>
      </div>
    </KairosSidebarLayout>
  );
};

export default AppLayout;
