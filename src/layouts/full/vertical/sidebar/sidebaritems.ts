import {
  Activity, BookOpen, Bookmark, BrainCircuit, BriefcaseBusiness, ClipboardList, FileText, House,
  LayoutDashboard, NotebookTabs, Settings, Settings2, ShieldCheck, Ticket, UserRound, Users, GraduationCap,
  type LucideIcon,
} from "lucide-react";

export type KairosRole =
  | "STUDENT" | "FACULTY" | "FACULTY_MENTOR" | "INDUSTRY_MENTOR" | "EMPLOYER"
  | "RECRUITER" | "EMPLOYER_ADMIN" | "INSTITUTION_ADMIN" | "INSTITUTE_ADMIN" | "ADMIN"
  | "PLATFORM_ADMIN";

export interface ChildItem {
  id: string;
  name: string;
  icon?: LucideIcon;
  items?: ChildItem[];
  url?: string;
  roles: KairosRole[];
  disabled?: boolean;
  external?: boolean;
  color?: string;
  badge?: boolean;
  badgeType?: "filled" | "outlined";
  badgeContent?: string;
  isPro?: boolean;
}

export interface MenuItem {
  heading: string;
  items: ChildItem[];
}

const studentRoles: KairosRole[] = ["STUDENT"];
const nonStudentRoles: KairosRole[] = ["FACULTY", "FACULTY_MENTOR", "INDUSTRY_MENTOR", "INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN", "EMPLOYER", "RECRUITER", "EMPLOYER_ADMIN"];
const facultyRoles: KairosRole[] = ["FACULTY", "FACULTY_MENTOR"];
const adminRoles: KairosRole[] = ["INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"];
const internshipRoles: KairosRole[] = [...studentRoles, ...facultyRoles, "INDUSTRY_MENTOR", ...adminRoles];
const recruiterRoles: KairosRole[] = ["EMPLOYER", "RECRUITER", "EMPLOYER_ADMIN", "ADMIN", "PLATFORM_ADMIN"];
const everyoneRoles: KairosRole[] = [...studentRoles, ...facultyRoles, "INDUSTRY_MENTOR", ...adminRoles, "EMPLOYER", "RECRUITER", "EMPLOYER_ADMIN"];

const sidebarItems: MenuItem[] = [
  { heading: "Workspace", items: [
    { id: "overview", name: "Overview", icon: House, url: "/", roles: everyoneRoles },
  ] },
  { heading: "Intelligence", items: [
    { id: "griffin-core", name: "Reports & Griffin", icon: BrainCircuit, roles: [...studentRoles, ...facultyRoles, ...adminRoles], url: "/griffin/core" },
    { id: "griffin-workspace", name: "Griffin Chat (Admin)", icon: BrainCircuit, roles: adminRoles, url: "/griffin" },
  ] },
  { heading: "Institution", items: [
    { id: "institution-dashboard", name: "Institution Dashboard", icon: GraduationCap, roles: adminRoles, url: "/institution/dashboard" },
  ] },
  { heading: "Faculty", items: [
    { id: "faculty-dashboard", name: "Faculty Overview", icon: Users, roles: facultyRoles, url: "/faculty/dashboard" },
    { id: "faculty-progress", name: "Assigned Mentees", icon: Users, roles: facultyRoles, url: "/faculty/progress" },
    { id: "faculty-mentorship", name: "Faculty Mentorship", icon: GraduationCap, roles: facultyRoles, url: "/faculty/mentorship" },
    { id: "faculty-applications", name: "Student Applications", icon: FileText, roles: facultyRoles, url: "/faculty/applications" },
    { id: "faculty-blind-qa", name: "Blind QA", icon: ShieldCheck, roles: adminRoles, url: "/faculty/blind-assessments" },
  ] },
  { heading: "Internships", items: [
    { id: "internship-hub", name: "Internship Hub", icon: BriefcaseBusiness, roles: studentRoles, url: "/internships/hub" },
    { id: "internship-workspace", name: "My Participation & Logs", icon: Activity, roles: internshipRoles, url: "/internships/during" },
    { id: "internship-feedback", name: "Weekly Feedback", icon: ClipboardList, roles: [...studentRoles, ...facultyRoles, "INDUSTRY_MENTOR"], url: "/internships/feedback" },
  ] },
  { heading: "Recruitment", items: [
    { id: "jobs-hub", name: "Jobs Hub", icon: BriefcaseBusiness, roles: studentRoles, items: [
      { id: "job-discovery", name: "Discover Jobs", icon: BriefcaseBusiness, url: "/jobs", roles: studentRoles },
      { id: "my-applications", name: "My Applications", icon: FileText, url: "/student/applications", roles: studentRoles },
      { id: "saved-jobs", name: "Saved Jobs", icon: Bookmark, url: "/jobs/saved", roles: studentRoles },
      { id: "campus-recruitment", name: "Campus Recruitment", icon: Users, url: "/jobs/campus", roles: studentRoles },
    ] },
    { id: "recruiter-management", name: "Recruitment Management", icon: ClipboardList, roles: recruiterRoles, items: [
      { id: "recruiter-listings", name: "My Listings", icon: BriefcaseBusiness, url: "/jobs/recruiter", roles: recruiterRoles },
      { id: "recruiter-create", name: "Create Listing", icon: FileText, url: "/jobs/recruiter/create", roles: recruiterRoles },
      { id: "recruiter-applications", name: "Applications Pipeline", icon: Users, url: "/jobs/recruiter/applications", roles: recruiterRoles },
    ] },
  ] },
  { heading: "Account", items: [
    { id: "account-profile", name: "Profile & Resume", icon: UserRound, url: "/student/profile", roles: studentRoles },
    { id: "account-general-profile", name: "My Profile", icon: UserRound, url: "/pages/user-profile", roles: [...facultyRoles, ...adminRoles, "INDUSTRY_MENTOR", "EMPLOYER", "RECRUITER", "EMPLOYER_ADMIN"] },
    { id: "settings", name: "Settings", icon: Settings, url: "/settings", roles: everyoneRoles },
    
  ] },
  { heading: "Workspace Tools", items: [
    { id: "notes", name: "Notes", icon: BookOpen, url: "/apps/notes", roles: nonStudentRoles },
    { id: "support-tickets", name: "Support Tickets", icon: Ticket, url: "/apps/tickets", roles: nonStudentRoles },
    { id: "blog", name: "Blog", icon: FileText, roles: [...studentRoles, ...facultyRoles, ...adminRoles], items: [
      { id: "blog-posts", name: "Browse Posts", icon: BookOpen, url: "/apps/blog/post", roles: everyoneRoles },
      { id: "blog-manage", name: "Manage Posts", icon: Settings2, url: "/apps/blog/manage-blog", roles: [...facultyRoles, ...adminRoles] },
    ] },
    { id: "academic-data", name: "Academic Data", icon: LayoutDashboard, roles: adminRoles, items: [
      { id: "data-tables", name: "Data Tables", icon: ClipboardList, url: "/pages/tables", roles: adminRoles },
      { id: "forms", name: "Forms", icon: FileText, url: "/pages/form", roles: adminRoles },
    ] },
    { id: "audit-trail", name: "Audit Trail", icon: ClipboardList, url: "/institution/audit", roles: adminRoles },
  ] },
];

export default sidebarItems;
