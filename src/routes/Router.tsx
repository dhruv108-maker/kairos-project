// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { lazy, type ReactNode } from 'react';
import { Navigate, createBrowserRouter } from 'react-router';
import Loadable from '../layouts/full/shared/loadable/Loadable';
import RequireAuth from '@/components/auth/RequireAuth';
import { RoleGuard } from "@/components/auth/RoleGuard";
import { useAuth } from "@/context/auth/AuthContext";

/* ***Layouts**** */
const FullLayout = Loadable(lazy(() => import('../layouts/full/FullLayout')));
const BlankLayout = Loadable(lazy(() => import('../layouts/blank/BlankLayout')));

function RequireGriffinRole({ children, allowed }: { children: ReactNode; allowed: string[] }) {
  const { account, isLoading } = useAuth();
  if (isLoading) return <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">Checking access…</div>;
  if (!account) return <Navigate to="/auth/auth2/login" replace />;
  if (!account.roles.some((role) => allowed.includes(role.toUpperCase()))) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function RoleGuardBoundary({ children, allowed }: { children: ReactNode; allowed: string[] }) {
  return <RoleGuard allowed={allowed}>{children}</RoleGuard>;
}

// Job discovery stays public, but it uses the same sidebar shell for every visitor.
const JobsLayoutSwitch = () => <FullLayout allowAnonymous />;

// dashboards
const ModernDashboard = Loadable(lazy(() => import('../pages/Overview')));
const FacultyProgressPage = Loadable(lazy(() => import('../views/faculty/FacultyProgressPage')));
const FacultyDashboardPage = Loadable(lazy(() => import('../views/faculty/FacultyDashboardPage')));
const FacultyMenteeWorkspacePage = Loadable(lazy(() => import('../views/faculty/FacultyMenteeWorkspacePage')));
const FacultyMenteesListPage = Loadable(lazy(() => import('../views/faculty/FacultyMenteesListPage')));
const FacultyReviewsPage = Loadable(lazy(() => import('../views/faculty/FacultyReviewsPage')));
const ExternalApplicationsPage = Loadable(lazy(() => import('../views/student/ExternalApplicationsPage')));
const BlindAssessmentPage = Loadable(lazy(() => import('../views/faculty/BlindAssessmentPage')));
const InstitutionDashboard = Loadable(lazy(() => import('../views/institution/InstitutionDashboard')));
const PerformanceOverviewPage = Loadable(lazy(() => import('../views/institution/PerformanceOverviewPage')));
const Error = Loadable(lazy(() => import('../views/auth/error')));

// apps
const Blog = Loadable(lazy(() => import('../views/apps/blog/post')));
const BlogDetail = Loadable(lazy(() => import('../views/apps/blog/detail')));
const BlogAdd = Loadable(lazy(() => import('../views/apps/blog/create')));
const BlogEdit = Loadable(lazy(() => import('../views/apps/blog/edit')));
const BlogTable = Loadable(lazy(() => import('../views/apps/blog/manage-blog')));
const Notes = Loadable(lazy(() => import('../views/apps/notes')));
const JobsHub = Loadable(lazy(() => import('../views/jobs/JobsHubPage')));
const ApplicationTrackerPage = Loadable(lazy(() => import('../views/applications/ApplicationTrackerPage')));
const JobDetail = Loadable(lazy(() => import('../views/jobs/JobsHubPage').then((module) => ({ default: module.JobDetailRoute }))));
const RecruiterJobs = Loadable(lazy(() => import('../views/jobs/RecruiterJobsPage')));
const Tickets = Loadable(lazy(() => import('../views/apps/tickets')));
const TicketCreate = Loadable(lazy(() => import('../views/apps/tickets/create')));

// pages
const TablesPage = Loadable(lazy(() => import('../views/pages/tables')));
const FormPage = Loadable(lazy(() => import('../views/pages/form')));
const UserProfilePage = Loadable(lazy(() => import('../views/pages/user-profile')));
const StudentProfilePage = Loadable(lazy(() => import('../views/pages/student-profile')));
const StudentPerformancePage = Loadable(lazy(() => import('../views/pages/StudentPerformancePage')));
const DuringInternshipPage = Loadable(lazy(() => import('../views/internships/DuringInternshipPage')));
const FacultyMentorshipPage = Loadable(lazy(() => import('../views/faculty/FacultyMentorshipPage')));
const InternshipHubPage = Loadable(lazy(() => import('../views/internships/InternshipHubPage')));
const ParticipationFeedbackWorkspace = Loadable(lazy(() => import('../views/internships/ParticipationFeedbackWorkspace')));
const SettingsPage = Loadable(lazy(() => import('../views/settings/SettingsPage')));
const GriffinWorkspace = Loadable(lazy(() => import('../views/griffin/GriffinWorkspace')));
const GriffinCoreWorkspace = Loadable(lazy(() => import("../views/griffin/GriffinCoreWorkspace")));


// icons
const SolarIcon = Loadable(lazy(() => import('../views/icons/iconify')));

// authentication
const Login2 = Loadable(lazy(() => import('../views/auth/auth2/login')));
const Register2 = Loadable(lazy(() => import('../views/auth/auth2/register')));
const Onboarding = Loadable(lazy(() => import('../views/auth/onboarding')));
const ForgotPassword2 = Loadable(lazy(() => import('../views/auth/auth2/forgot-password')));
const VerifyEmail = Loadable(lazy(() => import('../views/auth/verify-email')));
const ResetPassword = Loadable(lazy(() => import('../views/auth/reset-password')));
const TwoSteps2 = Loadable(lazy(() => import('../views/auth/auth2/two-steps')));
const Maintainance = Loadable(lazy(() => import('../views/auth/maintenance')));

const Router = [
  {
    path: '/',
    element: <RequireAuth><FullLayout /></RequireAuth>,
    children: [
      { path: '/', element: <ModernDashboard /> },
      { path: '/dashboard', element: <ModernDashboard /> },
      { path: '/overview', element: <ModernDashboard /> },
      { path: '/dashboards/modern', element: <ModernDashboard /> },
      { path: '/faculty/progress', element: <Navigate to="/faculty/mentees" replace /> },
      { path: '/faculty', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><FacultyDashboardPage /></RoleGuardBoundary> },
      { path: '/faculty/mentees', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><FacultyMenteesListPage /></RoleGuardBoundary> },
      { path: '/faculty/reviews', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><FacultyReviewsPage /></RoleGuardBoundary> },
      { path: '/faculty/dashboard', element: <Navigate to="/faculty" replace /> },
      { path: '/faculty/mentees/:studentId', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><FacultyMenteeWorkspacePage /></RoleGuardBoundary> },
      { path: '/faculty/mentorship', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><FacultyMentorshipPage /></RoleGuardBoundary> },
      { path: '/internships/hub', element: <RoleGuardBoundary allowed={["STUDENT"]}><InternshipHubPage /></RoleGuardBoundary> },
      { path: '/internships/feedback', element: <RoleGuardBoundary allowed={["STUDENT", "FACULTY", "FACULTY_MENTOR", "INDUSTRY_MENTOR"]}><ParticipationFeedbackWorkspace /></RoleGuardBoundary> },
      { path: '/faculty/blind-assessments', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><BlindAssessmentPage /></RoleGuardBoundary> },
      { path: '/institution/dashboard', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><PerformanceOverviewPage /></RoleGuardBoundary> },
      { path: '/institution/operations', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><InstitutionDashboard /></RoleGuardBoundary> },
      { path: '/apps/blog/post', element: <Blog /> },
      { path: '/apps/blog/detail/:id', element: <BlogDetail /> },
      { path: '/apps/blog/create', element: <BlogAdd /> },
      { path: '/apps/blog/edit', element: <BlogEdit /> },
      { path: '/apps/blog/manage-blog', element: <BlogTable /> },
      { path: '/apps/notes', element: <Notes /> },
      { path: '/apps/tickets', element: <Tickets /> },
      { path: '/apps/tickets/create', element: <TicketCreate /> },
      { path: '/pages/tables', element: <TablesPage /> },
      { path: '/pages/form', element: <FormPage /> },
      { path: '/pages/user-profile', element: <UserProfilePage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/griffin', element: <RequireGriffinRole allowed={["ADMIN", "PLATFORM_ADMIN"]}><GriffinWorkspace /></RequireGriffinRole> },
      { path: '/griffin/core', element: <RequireGriffinRole allowed={["STUDENT", "FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><GriffinCoreWorkspace /></RequireGriffinRole> },
      { path: '/student/external-applications', element: <RoleGuardBoundary allowed={["STUDENT"]}><ExternalApplicationsPage /></RoleGuardBoundary> },
      { path: '/student/profile', element: <RoleGuardBoundary allowed={["STUDENT"]}><StudentProfilePage /></RoleGuardBoundary> },
      { path: '/aadhaar-verification', element: <Navigate to="/student/profile#identity" replace /> },
      { path: '/academic-data', element: <Navigate to="/pages/tables" replace /> },
      { path: '/notes', element: <Navigate to="/apps/notes" replace /> },
      { path: '/support', element: <Navigate to="/apps/tickets" replace /> },
      { path: '/blog', element: <Navigate to="/apps/blog/post" replace /> },
      { path: '/internships', element: <Navigate to="/internships/during" replace /> },
      { path: '/student/applications', element: <RoleGuardBoundary allowed={["STUDENT"]}><ApplicationTrackerPage /></RoleGuardBoundary> },
      { path: '/faculty/applications', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><ApplicationTrackerPage /></RoleGuardBoundary> },
      { path: '/student/performance', element: <RoleGuardBoundary allowed={["STUDENT"]}><StudentPerformancePage /></RoleGuardBoundary> },
      { path: '/internships/during', element: <RoleGuardBoundary allowed={["STUDENT", "FACULTY", "FACULTY_MENTOR", "INDUSTRY_MENTOR"]}><DuringInternshipPage /></RoleGuardBoundary> },
      { path: '/institution/audit', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><Navigate to="/institution/operations" replace /></RoleGuardBoundary> },
      { path: '/faculty/*', element: <RoleGuardBoundary allowed={["FACULTY", "FACULTY_MENTOR"]}><Navigate to="/faculty/dashboard" replace /></RoleGuardBoundary> },
      { path: '/admin/*', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><Navigate to="/institution/dashboard" replace /></RoleGuardBoundary> },
      { path: '/blind-qa/*', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><Navigate to="/faculty/blind-assessments" replace /></RoleGuardBoundary> },
      { path: '/audit/*', element: <RoleGuardBoundary allowed={["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"]}><Navigate to="/institution/operations" replace /></RoleGuardBoundary> },
      { path: '/icons/iconify', element: <SolarIcon /> },
      { path: '*', element: <Navigate to="/auth/404" /> },
    ],
  },
  {
    path: '/',
    element: <JobsLayoutSwitch />,
    children: [
      { path: '/jobs', element: <JobsHub /> },
      { path: '/jobs/applications', element: <JobsHub /> },
      { path: '/jobs/saved', element: <JobsHub /> },
      { path: '/jobs/campus', element: <JobsHub /> },
      { path: '/jobs/:jobId', element: <JobDetail /> },
      { path: '/jobs/recruiter', element: <RecruiterJobs /> },
      { path: '/jobs/recruiter/create', element: <RecruiterJobs /> },
      { path: '/jobs/recruiter/:jobId/edit', element: <RecruiterJobs /> },
      { path: '/jobs/recruiter/applications', element: <RecruiterJobs /> },
      { path: '/jobs/recruiter/applications/:applicationId', element: <RecruiterJobs /> },
    ],
  },
  {
    path: '/',
    element: <BlankLayout />,
    children: [
      { path: '/auth/auth2/login', element: <Login2 /> },
      { path: '/onboarding', element: <Onboarding /> },
      { path: '/auth/auth2/register', element: <Register2 /> },
      { path: '/signup', element: <Register2 /> },
      { path: '/register', element: <Register2 /> },
      { path: '/auth/auth2/forgot-password', element: <ForgotPassword2 /> },
      { path: '/verify-email', element: <VerifyEmail /> },
      { path: '/reset-password', element: <ResetPassword /> },
      { path: '/auth/auth2/two-steps', element: <TwoSteps2 /> },
      { path: '/auth/maintenance', element: <Maintainance /> },
      { path: '404', element: <Error /> },
      { path: '/auth/404', element: <Error /> },
      { path: '*', element: <Navigate to="/auth/404" /> },
    ],
  },
];

const router = createBrowserRouter(Router);
export default router;
